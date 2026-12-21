// Catch replies that only promise an action ("let me edit the file", "i'll update it")
// or claim it is done when no tool ran, so the agent loop can push the model back
// into tool calling instead of ending the turn with words only.

const ACTION_VERBS =
  "edit|editing|write|writing|update|updating|create|creating|fix|fixing|run|running|check|checking|look|looking|read|reading|open|opening|pull|pulling|fetch|fetching|search|searching|commit|committing|push|pushing|apply|applying|change|changing|remove|removing|delete|deleting|add|adding|rename|renaming|build|building|install|installing|test|testing|make|making|do|doing|start|starting|grab|grabbing|load|loading|inspect|inspecting|scan|scanning|save|saving|patch|patching|set|setting|put|putting|drop|dropping|ship|shipping|try|trying|handle|handling|rewrite|rewriting|replace|replacing|move|moving|copy|copying|clone|cloning";

const PROMISE_RE = new RegExp(
  `\\b(?:i'?ll|i will|i'?m going to|i am going to|i'?m gonna|i am gonna|gonna|let me|i'?m about to|about to|now i'?ll|next,?\\s*i'?ll|let'?s|i'?m going)\\s+(?:just\\s+|quickly\\s+|go ahead and\\s+|first\\s+|try to\\s+)?(?:${ACTION_VERBS})\\b|\\b(?:i'?m on it|working on it|on it now|give me a (?:sec|second|moment)|one sec)\\b`,
  "i"
);

/** The user asked for a file/code change. */
const EDIT_ASK_RE =
  /\b(?:edit|change|update|fix|write|rewrite|create|add|delete|remove|rename|patch|replace|modify|commit|push|make|put)\b[\s\S]{0,80}\b(?:file|files|readme|code|repo|repository|page|site|css|html|js|jsx|ts|tsx|json|config|script|component|style|styles|function|route|bug|feature|folder)\b|\b(?:file|files|readme|repo|repository|code|bug|feature)\b[\s\S]{0,50}\b(?:edit|change|update|fix|write|rewrite|create|add|delete|remove|rename|patch|replace|modify|broke|broken|wrong)\b/i;

const CLAIM_DONE_RE =
  /\b(?:i'?ve|i have|i just|i already|already)\s+(?:just\s+)?(?:edited|updated|fixed|written|wrote|created|changed|added|removed|deleted|renamed|patched|replaced|committed|pushed|made|saved|rewritten)\b|\b(?:done|all set|finished)[.!,]/i;

/** True when a short reply announces a future action instead of calling a tool. */
export function looksLikeActionPromise(text: string): boolean {
  const t = String(text || "").trim();
  return t.length > 0 && t.length < 1400 && PROMISE_RE.test(t);
}

/** True when the user asked for a file or code change. */
export function looksLikeEditAsk(text: string): boolean {
  return EDIT_ASK_RE.test(String(text || ""));
}

/** True when a short reply claims the change is already done. */
export function looksLikeClaimDone(text: string): boolean {
  const t = String(text || "").trim();
  return t.length > 0 && t.length < 1400 && CLAIM_DONE_RE.test(t);
}

/** Tools that change something outside the chat. */
export const SIDE_EFFECT_TOOL_RE = /^(repo_write_file|repo_create_issue|send_email|remember)$/;

/** System note pushed back to the model when it narrated an action but made no tool call. */
export function actionNudge(opts: { tools: string[]; editTools: boolean; claimedDone: boolean }): string {
  const list = opts.tools.length ? opts.tools.join(", ") : "none";
  const how = opts.editTools
    ? "To edit files: call repo_read_file for the current file if you need it, then repo_write_file with repo, path, the full new content and a commit message (it waits for the user's approval unless auto-approve is on)."
    : "File writing (repo_write_file) is not enabled for this bot. Tell the user to tick repo_write_file in the bot's tools, then try again.";
  return (
    "system note (not a new request): " +
    (opts.claimedDone
      ? "you said it was done, but no tool changed anything yet."
      : "you said what you were going to do, but you made no tool call and nothing happened yet.") +
    ` Do not narrate or promise. Call the tool now in this same turn. Enabled tools: ${list}. ${how} If you truly need no tool, answer the user directly and do not promise a later action.`
  );
}

// ---- helpers moved from the agent loop, plus helpers that turn pasted code into a real commit ----

/** True when the user is asking to copy/clone/inspect something and gave an http(s) URL. */
const CLONE_INTENT_RE =
  /(clone|copy|replicate|recreate|rebuild|duplicate|scrape|rip|inspect|check out|look at|download|fetch|make (?:the )?code|build (?:me )?(?:a )?(?:site|page|clone)|verify)/i;

export function cloneUrlFrom(text: string): string | null {
  if (!CLONE_INTENT_RE.test(text)) return null;
  const m = text.match(/https?:\/\/[^\s<>"')\]]+/i);
  if (!m) return null;
  const url = m[0].replace(/[.,;:!?]+$/, "");
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    // Discord and Spotify links are not websites to copy.
    if (/(^|\.)(discord\.gg|discord\.com|discordapp\.com|spotify\.com)$/i.test(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** True when the user is asking for the GitHub repo, source or author behind a website. */
const REPO_FIND_RE = /(github|repo|repository|source code|who made|who built|who owns|author|owner|behind (?:this|the) (?:site|website|page|app))/i;
/** True when the user clearly wants the site copied/cloned (not just identified). */
export const CLONE_STRONG_RE = /(clone|copy|replicate|recreate|rebuild|duplicate|scrape|rip|make (?:the )?code|build (?:me )?(?:a )?(?:site|page|clone))/i;

export function siteRepoUrlFrom(text: string): string | null {
  if (!REPO_FIND_RE.test(text)) return null;
  const m = text.match(/https?:\/\/[^\s<>"')\]]+/i);
  if (!m) return null;
  const url = m[0].replace(/[.,;:!?]+$/, "");
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    // A github/discord/spotify link is already a repo or not a website to inspect.
    if (/(^|\.)(discord\.gg|discord\.com|discordapp\.com|spotify\.com|github\.com|gist\.github\.com)$/i.test(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** True when find_site_repo already returned a strong (non-low) match. */
export function siteHasStrongRepo(json: string): boolean {
  try {
    const d = JSON.parse(json);
    return Boolean(d?.best?.repo && d.best.confidence && d.best.confidence !== "low");
  } catch {
    return false;
  }
}

/** Short in-character fallback built from find_site_repo data, used if the model fails or times out. */
export function repoReplyFrom(json: string): string {
  try {
    const d = JSON.parse(json);
    if (d?.best?.repo) {
      const ev = Array.isArray(d.best.evidence) && d.best.evidence[0] ? ` — ${d.best.evidence[0]}` : "";
      return `found it: ${d.best.repo} (${d.best.url}) · ${d.best.confidence} match${ev}`;
    }
    if (Array.isArray(d?.candidates) && d.candidates.length) {
      const top = d.candidates.slice(0, 3).map((c: any) => `${c.repo} (${c.confidence})`).join(", ");
      return `best guesses: ${top} — not 100% sure, want me to dig deeper?`;
    }
  } catch {}
  return "";
}

/** True when the user asks to commit, push or save code to a repo. Short asks like "commit it" count. */
export function looksLikeCommitAsk(text: string): boolean {
  const t = String(text || "").trim();
  if (!t || t.length > 800) return false;
  const verbs = t.match(/\b(?:commit|push|committing|pushing)\b/gi) || [];
  if (verbs.length) {
    // "show the last commit", "what did you commit": a question about commits, not an order.
    const about = /\b(?:show|list|see|view|read|what(?:'s| is| are| was| did| does)|which|who|when|how many|latest|last|recent|explain|history|log|diff|status|compare|find)\b/i.test(t);
    if (about && !/\b(?:please|can you|could you|go ahead|retry|commit it|commit this|commit that|commit the|commit my|commit these|push it|push this|push to|push my|push the|make a commit)\b/i.test(t)) return false;
    return true;
  }
  return /\b(?:write|save|put|apply|ship|upload)\b[\s\S]{0,50}\b(?:to|in|into|on)\b[\s\S]{0,25}\b(?:repo|repository|github|main|master|branch)\b/i.test(t);
}

/** Fenced code blocks in a model reply. */
export function codeBlocks(text: string): { lang: string; code: string; before: string }[] {
  const out: { lang: string; code: string; before: string }[] = [];
  const re = /```([\w+#.-]*)[^\n]*\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(text || "")))) {
    out.push({ lang: (m[1] || "").toLowerCase(), code: m[2].replace(/\n+$/, ""), before: String(text).slice(Math.max(0, m.index - 220), m.index) });
  }
  return out;
}

const NON_FILE_LANG = /^(?:bash|sh|shell|zsh|console|diff|text|txt|powershell|cmd|output|terminal)$/;

/** The biggest fenced block that looks like real file code (not shell output or a diff). */
export function pickCodeBlock(reply: string): { lang: string; code: string; before: string } | null {
  const all = codeBlocks(reply).filter((b) => b.code.includes("\n") && b.code.trim().length > 20);
  return all.filter((b) => !NON_FILE_LANG.test(b.lang)).sort((a, b) => b.code.length - a.code.length)[0] || null;
}

const PATH_RE =
  /(?:^|[^a-z0-9_./-])((?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.(?:tsx?|jsx?|mjs|cjs|css|scss|html|json|md|py|rb|go|rs|java|kt|php|sh|ya?ml|toml|txt|sql|vue|svelte|xml|cpp|hpp|c|h))(?=$|[^a-z0-9_./-])/i;

/** File path named near the code block, in the reply, in the user's message, or from the last file read. */
export function commitPathFrom(reply: string, userText: string, lastRead?: string): string {
  const last = (s: string) => {
    const m = [...String(s || "").matchAll(new RegExp(PATH_RE.source, "gi"))];
    return m.length ? m[m.length - 1][1] : "";
  };
  const blk = pickCodeBlock(reply);
  const prose = String(reply || "").replace(/```[\s\S]*?```/g, " ");
  return last(blk?.before || "") || last(prose) || last(userText) || lastRead || "";
}

/** Repo from a github.com link in the message, else empty. */
export function repoFromText(text: string): string {
  const m = String(text || "").match(/github\.com\/([\w.-]+)\/([\w.-]+)/i);
  return m ? `${m[1]}/${m[2].replace(/\.git$/i, "")}` : "";
}

/** Repo (owner/name) from earlier repo_* tool args in this turn, newest first. */
export function repoFromSteps(steps: { args: string }[]): string {
  for (let i = steps.length - 1; i >= 0; i--) {
    try {
      const a = JSON.parse(steps[i].args);
      if (a && typeof a.repo === "string" && a.repo.includes("/")) return a.repo;
    } catch {}
  }
  return "";
}

/** Short reply built from a repo_write_file tool result (pending approval, committed, or failed). */
export function writeResultReply(result: string): string {
  const s = String(result || "");
  try {
    const d = JSON.parse(s);
    if (d?.status === "pending_approval") return "the commit is waiting for your OK in the Approvals list — approve it and it goes through.";
    if (d?.error) return `couldn't commit: ${String(d.error).slice(0, 500)}`;
    if (d?.commit || d?.url) return `committed${d.path ? ` ${d.path}` : ""}${d.url ? `: ${d.url}` : d.commit ? ` (${d.commit})` : ""}`;
  } catch {}
  if (/pending_approval/.test(s)) return "the commit is waiting for your OK in the Approvals list — approve it and it goes through.";
  const err = s.match(/"error"\s*:\s*"((?:[^"\\]|\\.)*)/);
  if (err) return `couldn't commit: ${err[1].slice(0, 500).replace(/\\"/g, '"')}`;
  const url = s.match(/"url"\s*:\s*"(https?:[^"]+)"/);
  if (url) return `committed: ${url[1]}`;
  return "";
}

/** System note for a model that pasted code instead of calling repo_write_file. */
export function commitNudge(path: string): string {
  return (
    "system note (not a new request): you pasted the code in your reply, but the user asked you to commit it, and no commit was made. " +
    "Do NOT paste the code. Call repo_write_file now in this same turn" +
    (path ? ` with path "${path}"` : " with the right repo path") +
    ", the full new file content (the code you just wrote in your last message) and a short commit message. " +
    "Use the repo from the user's message or the active repo. If the tool returns pending_approval, say it is waiting in the Approvals list. " +
    "If it returns an error, tell the user the exact error. Never say it is committed unless the tool result shows a commit."
  );
}

/** Short honest reply when the model made tool calls but wrote no words. */
export function fallbackReply(steps: { tool: string; result: string }[]): string {
  const names = [...new Set(steps.map((s) => s.tool))];
  if (!names.length) return "…i ran out of steps. ask me again, shorter.";
  const w = steps.filter((s) => s.tool === "repo_write_file").pop();
  const wr = w ? writeResultReply(w.result) : "";
  if (wr) return wr;
  return `ran ${names.join(", ")}. i didn't write anything with it, my bad — check the tool calls above.`;
}

/** When the user asked to commit but the reply is pasted code, commit that code for real. Returns the new reply. */
export async function commitReply(o: {
  reply: string;
  userText: string;
  steps: { tool: string; args: string; result: string }[];
  lastRead?: string;
  repo: string;
  msLeft: number;
  call: (name: string, args: string) => Promise<string>;
}): Promise<string> {
  const lw = o.steps.filter((s) => s.tool === "repo_write_file").pop();
  const wr = lw ? writeResultReply(lw.result) : "";
  const blk = pickCodeBlock(o.reply);
  // A failed write always shows the real error, not model guesses or pasted code.
  if (lw && /"error"\s*:/.test(lw.result) && wr) return wr;
  if (!blk) return o.reply || wr;
  if (lw) return wr || o.reply;
  if (o.msLeft < 4000) return o.reply;
  const repo = repoFromText(o.userText) || repoFromSteps(o.steps) || o.repo;
  let p = commitPathFrom(o.reply, o.userText, o.lastRead);
  if (repo && p && !p.includes("/") && o.msLeft > 7000) {
    // A bare file name like "movement.js": find where it lives in the repo tree.
    try {
      const tree = JSON.parse(await o.call("repo_tree", JSON.stringify({ repo })));
      const hit = (tree.files || []).map((f: any) => String(f.path || "")).filter((f: string) => f === p || f.endsWith(`/${p}`));
      if (hit.length === 1) p = hit[0];
    } catch {}
  }
  if (!repo || !p) {
    return repo
      ? "which file should i commit? give me the path like src/file.js and say commit."
      : "which repo should i commit to? give me owner/name and the file path, then say commit.";
  }
  const r = await o.call("repo_write_file", JSON.stringify({ repo, path: p, content: blk.code, message: `update ${p} via chromed` }));
  return writeResultReply(r) || o.reply;
}

/** Names of required tool arguments that are missing or empty (for example after a cut-off tool call). */
export function missingRequired(parameters: unknown, args: any): string {
  const req = (parameters as any)?.required;
  if (!Array.isArray(req)) return "";
  if (!args || typeof args !== "object") return req.join(", ");
  return req.filter((k: string) => args[k] === undefined || args[k] === null || String(args[k]).trim() === "").join(", ");
}
