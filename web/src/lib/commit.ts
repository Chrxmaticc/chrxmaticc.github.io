// Commit helpers: detect commit asks and turn pasted code into a real repo_write_file commit.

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

function lastPath(s: string): string {
  const m = [...String(s || "").matchAll(new RegExp(PATH_RE.source, "gi"))];
  return m.length ? m[m.length - 1][1] : "";
}

/** File path named near the code block, in the reply, in the user's message, or from the last file read. */
export function commitPathFrom(reply: string, userText: string, lastRead?: string): string {
  const blk = pickCodeBlock(reply);
  const prose = String(reply || "").replace(/```[\s\S]*?```/g, " ");
  return lastPath(blk?.before || "") || lastPath(prose) || lastPath(userText) || lastRead || "";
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

const EDIT_VERB_RE = /\b(?:edit|change|update|fix|write|rewrite|create|add|delete|remove|rename|patch|replace|modify|make|put|save|apply)\b/i;
const REPO_PLACE_RE = /\b(?:repo|repository|github|branch|main|master|origin)\b/i;
const FILE_PATH_RE = /[\w./-]+\.(?:tsx?|jsx?|mjs|cjs|css|scss|html|json|md|markdown|py|rb|go|rs|txt|ya?ml|toml|sh|java|kt|php|vue|svelte|xml|cpp|hpp|c|h)\b/i;

/** True when the user asks to commit, push or change files in a repo. Short asks like "commit it" count. */
export function looksLikeCommitAsk(text: string): boolean {
  const t = String(text || "").trim();
  if (!t || t.length > 1200) return false;
  const verbs = t.match(/\b(?:commit|push|committing|pushing)\b/gi) || [];
  const edit = EDIT_VERB_RE.test(t);
  // An edit ask that names a file or a repo is an order too, not only a question about old commits.
  const editOrder = edit && (REPO_PLACE_RE.test(t) || FILE_PATH_RE.test(t));
  const toRepo = /\b(?:write|save|put|apply|ship|upload|send|add|move|copy|commit|push)\b[\s\S]{0,60}\b(?:to|in|into|on)\b[\s\S]{0,30}\b(?:repo|repository|github|branch|main|master|origin)\b/i.test(t);
  if (verbs.length) {
    // "show the last commit", "what did you commit": a question about commits, not an order.
    const about = /\b(?:show|list|see|view|read|what(?:'s| is| are| was| did| does)|which|who|when|how many|latest|last|recent|explain|history|log|diff|status|compare|find)\b/i.test(t);
    const order = /\b(?:please|can you|could you|go ahead|retry|commit it|commit this|commit that|commit the|commit my|commit these|commit all|push it|push this|push to|push my|push the|make a commit)\b/i.test(t);
    if (!about || order || editOrder || toRepo) return true;
    return false;
  }
  return toRepo || editOrder;
}

/** One clear commit-failed line; the error text from the GitHub helper already says "commit failed". */
function errorLine(msg: string): string {
  const t = String(msg || "unknown error").trim().slice(0, 1200);
  return /^(?:commit failed|commit couldn|github \d+:)/i.test(t) && /^commit failed/i.test(t) ? t : `commit failed — ${t}`;
}

/** Short reply built from a repo_write_file tool result (pending approval, committed, or failed). */
export function writeResultReply(result: string): string {
  const s = String(result || "");
  try {
    const d = JSON.parse(s);
    if (d?.status === "pending_approval") {
      if (d?.review) return "this change removes a lot of the file, so it is waiting for your OK in the Approvals list with the diff — check the diff there before it commits.";
      return "the commit is waiting for your OK in the Approvals list — approve it and it goes through. (turn on repo auto-approve in Settings to skip this step.)";
    }
    if (d?.error) return errorLine(String(d.error));
    if (d?.commit || d?.url) return `committed${d.path ? ` ${d.path}` : ""}${d.url ? `: ${d.url}` : d.commit ? ` (${d.commit})` : ""}`;
  } catch {}
  if (/pending_approval/.test(s)) return "the commit is waiting for your OK in the Approvals list — approve it and it goes through. (turn on repo auto-approve in Settings to skip this step.)";
  const err = s.match(/"error"\s*:\s*"((?:[^"\\]|\\.)*)/);
  if (err) return errorLine(err[1].replace(/\\"/g, '"'));
  const url = s.match(/"url"\s*:\s*"(https?:[^"]+)"/);
  if (url) return `committed: ${url[1]}`;
  return "";
}

/** Normalized code lines long enough to compare two files. */
function codeLines(s: string): string[] {
  return String(s || "")
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/\s+/g, " "))
    .filter((l) => l.length >= 4);
}

/** True when a fenced block's language can live in this file path (empty language = any file). */
function langMatchesFile(lang: string, path: string): boolean {
  const l = String(lang || "").toLowerCase();
  if (!l) return true;
  if (/^(?:css|scss|sass|less|postcss)$/.test(l)) return /\.(?:css|scss|sass|less)$/i.test(path);
  if (/^(?:ts|tsx|typescript)$/.test(l)) return /\.(?:tsx?|jsx?)$/i.test(path);
  if (/^(?:js|jsx|javascript|mjs|cjs)$/.test(l)) return /\.(?:[cm]?jsx?|tsx?)$/i.test(path);
  if (/^(?:html?|xml)$/.test(l)) return /\.(?:html?|xml|tsx?|jsx?|vue|svelte)$/i.test(path);
  if (/^(?:json|jsonc)$/.test(l)) return /\.(?:json|jsonc)$/i.test(path);
  if (/^(?:md|markdown)$/.test(l)) return /\.(?:md|markdown)$/i.test(path);
  if (/^(?:py|python)$/.test(l)) return /\.py$/i.test(path);
  if (/^(?:ya?ml)$/.test(l)) return /\.ya?ml$/i.test(path);
  if (/^(?:sh|bash|shell|zsh)$/.test(l)) return /\.(?:sh|bash|zsh)$/i.test(path);
  return true;
}

/** Share (0..1) of pasted code lines that already exist in a read file. */
export function codeFit(code: string, lang: string, file: { path: string; content: string }): number {
  if (!langMatchesFile(lang, file.path)) return 0;
  const have = new Set(codeLines(file.content));
  const lines = codeLines(code);
  if (!lines.length || !have.size) return 0;
  let hit = 0;
  for (const l of lines) if (have.has(l)) hit += 1;
  return hit / lines.length;
}

/** Minimum line overlap before pasted code counts as belonging to a read file. */
const READ_MATCH_MIN = 0.15;

/** The read file whose content best matches the pasted code (newest read wins a tie). */
function matchReadFile(code: string, lang: string, reads: { path: string; content: string }[]): { path: string; fit: number } | null {
  let best: { path: string; fit: number } | null = null;
  for (const f of reads) {
    if (!f.path || !f.content) continue;
    const fit = codeFit(code, lang, f);
    if (fit > 0 && (!best || fit >= best.fit)) best = { path: f.path, fit };
  }
  return best;
}

/** System note for a model that pasted code instead of calling repo_write_file. */
export function commitNudge(path: string, repo?: string): string {
  return (
    "system note (not a new request): you pasted file code in your reply, but the user asked for that change in the repo, and no commit was made. " +
    "Do NOT paste the file, a diff or any code block in your reply. Never print the whole file. " +
    "Call repo_write_file now in this same turn" +
    (repo ? ` on repo "${repo}"` : " on the repo from the user's message or the active repo") +
    (path ? ` with path "${path}"` : " with the right repo path") +
    ", the full new file content (the code you just wrote in your last message) in content, and a short commit message. " +
    "After the tool result: reply in 1-2 short sentences in character (committed with link, waiting in Approvals, or the exact GitHub error and fix). " +
    "If the tool returns pending_approval, say it is waiting in the Approvals list. " +
    "If it returns an error, copy the exact GitHub error and the fix from the tool result. Never say it is committed unless the tool result shows a commit."
  );
}

/** When the user asked to commit but the reply is pasted code, commit that code for real. Returns the new reply. */
export async function commitReply(o: {
  reply: string;
  userText: string;
  steps: { tool: string; args: string; result: string }[];
  lastRead?: string;
  /** Files read with repo_read_file this turn (path + content); used to confirm pasted code belongs to a file. */
  reads?: { path: string; content: string }[];
  repo: string;
  msLeft: number;
  call: (name: string, args: string) => Promise<string>;
  /** Earlier text to take code from when this reply has no code block (for example "commit it"). */
  prev?: string;
}): Promise<string> {
  const lw = o.steps.filter((s) => s.tool === "repo_write_file").pop();
  const wr = lw ? writeResultReply(lw.result) : "";
  // A write already ran: show its real result (pending approval, commit link, or the exact error).
  if (lw) return wr || o.reply;
  const src = pickCodeBlock(o.reply) ? o.reply : String(o.prev || "");
  const blks = codeBlocks(src)
    .filter((b) => b.code.includes("\n") && b.code.trim().length > 20 && !NON_FILE_LANG.test(b.lang))
    .sort((a, b) => b.code.length - a.code.length)
    .slice(0, 6);
  if (!blks.length) return o.reply;
  if (o.msLeft < 1500) return "i ran out of time before the commit finished, so the file is unchanged. tap retry and i will try the commit again.";
  const repo = repoFromText(o.userText) || repoFromSteps(o.steps) || o.repo;
  if (!repo) return "which repo should i commit to? give me owner/name and the file path, then say commit.";
  const prose = String(src || "").replace(/```[\s\S]*?```/g, " ");
  // Every file read this turn, with its real content, so a pasted block can be matched to the right file.
  const reads: { path: string; content: string }[] = [];
  for (const f of o.reads || []) {
    if (f?.path && typeof f.content === "string" && f.content) reads.push({ path: f.path, content: f.content });
  }
  if (o.lastRead && !reads.some((f) => f.path === o.lastRead)) reads.push({ path: o.lastRead, content: "" });
  let tree: string[] = [];
  const resolve = async (p: string) => {
    if (!p || p.includes("/") || o.msLeft < 4000) return p;
    if (!tree.length) {
      // A bare file name like "movement.js": find where it lives in the repo tree.
      try {
        const d = JSON.parse(await o.call("repo_tree", JSON.stringify({ repo })));
        tree = (d.files || []).map((f: any) => String(typeof f === "string" ? f : f.path || "")).filter(Boolean);
      } catch {}
    }
    const hit = tree.filter((f) => f === p || f.endsWith(`/${p}`));
    return hit.length === 1 ? hit[0] : p;
  };
  const out: string[] = [];
  const seen = new Set<string>();
  let noPath = 0;
  let samePath = "";
  const checked = new Set<string>();
  for (const blk of blks) {
    // Code that is exactly the current file changes nothing: do not commit it (and never echo it back).
    const sameFile = reads.find((f) => f.content && f.content.trim() === blk.code.trim());
    if (sameFile) {
      samePath = sameFile.path;
      continue;
    }
    const explicit = lastPath(blk.before) || (blks.length === 1 ? lastPath(prose) || lastPath(o.userText) : "");
    let raw = explicit;
    if (!raw) {
      // No file named. Never guess the last read file blindly: use a read file only when the pasted code matches its content.
      for (const f of reads) if (f.path && f.content && langMatchesFile(blk.lang, f.path)) checked.add(f.path);
      const hit = matchReadFile(blk.code, blk.lang, reads);
      if (hit && hit.fit >= READ_MATCH_MIN) raw = hit.path;
    }
    const p = await resolve(raw);
    if (!p || seen.has(p)) {
      noPath += 1;
      continue;
    }
    seen.add(p);
    const r = await o.call("repo_write_file", JSON.stringify({ repo, path: p, content: blk.code, message: `update ${p} via chromed` }));
    const line = writeResultReply(r);
    if (line) out.push(line);
    // Pending approval or an error: stop and show that real result.
    if (/"error"\s*:/.test(r) || /pending_approval/.test(r)) break;
  }
  if (out.length) return [...new Set(out)].join("\n");
  if (samePath) return `that code is identical to the current \`${samePath}\` — nothing changed, so i didn't commit. tell me what to change and i'll edit it.`;
  if (noPath) {
    const names = [...checked];
    return names.length
      ? `the pasted code doesn't match ${names.map((n) => `\`${n}\``).join(", ")}, so i didn't commit it there. which file should i commit? give me the path like src/file.js and say commit.`
      : "which file should i commit? give me the path like src/file.js and say commit.";
  }
  return o.reply;
}
