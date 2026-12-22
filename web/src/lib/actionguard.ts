import { animeImageHits } from "./imagesrc";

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

/* ── fetch a real public picture (pfp, avatar, photo) ─────────────────── */

const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|gif|avif)(?:[?#].*)?$/i;
const IMAGE_HOST_RE = /\/\/(?:pbs\.twimg\.com|cdn\.discordapp\.com\/avatars|avatars\.githubusercontent\.com|lh3\.googleusercontent\.com|yt3\.googleusercontent\.com|media\.(?:tenor|giphy)\.com)\/|\/\/github\.com\/[A-Za-z0-9-]+\.png/i;
const MAKE_IMAGE_RE = /\b(?:generate|make|draw|create|design|render|paint|redraw|invent|fake|ai[\s-]?generated)\b[\s\S]{0,45}\b(?:image|pic|picture|pfp|avatar|photo|logo|art|wallpaper|drawing|graphic)\b|\/image\b/i;
const FETCH_IMAGE_RE = /\b(?:pfp|profile\s*(?:pic|picture|photo)|avatar|userpic|display\s*pic|headshot)\b|\b(?:fetch|get|grab|find|pull|send|show|give|steal|rip|save|download)\b[\s\S]{0,40}\b(?:pic|picture|image|photo|icon)\b|\b(?:pic|picture|image|photo)\s+of\b/i;

/** True when the user asks to get a real existing picture (pfp/avatar/photo), not to make one. */
export function looksLikeImageAsk(text: string): boolean {
  const t = String(text || "");
  return FETCH_IMAGE_RE.test(t) && !MAKE_IMAGE_RE.test(t);
}

export function isImageUrl(u: string): boolean {
  return IMAGE_EXT_RE.test(u) || IMAGE_HOST_RE.test(u);
}

function decodeEnt(s: string) {
  return String(s || "").replace(/&amp;/g, "&").replace(/&#x2F;/g, "/").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'");
}

function imageTarget(text: string): string {
  const m =
    text.match(/\b(?:pfp|profile\s*(?:pic|picture|photo)|avatar|pic|picture|image|photo)\s+(?:of|for)\s+([^?!.,\n]{1,60})/i) ||
    text.match(/\b(?:fetch|get|grab|find|pull|send|show|give)\s+(?:me\s+)?(?:the\s+|a\s+|an\s+|his\s+|her\s+|their\s+)?([^?!.,\n]{1,50}?)(?:'s|\u2019s)?\s+(?:pfp|profile\s*(?:pic|picture|photo)|avatar|pic|picture|image|photo)\b/i) ||
    text.match(/\b([^?!.,\n]{1,60}?)\s+(?:pfp|avatar|profile\s*(?:pic|picture|photo))\b/i);
  let t = (m ? m[1] : "").trim();
  t = t
    .replace(/^(?:please\s+|pls\s+)?(?:fetch|get|grab|find|pull|send|show|give)\s+(?:me\s+)?/i, "")
    .replace(/\b(?:aka|also known as|please|pls|rn|right now|from|asap|bro|dawg)\b.*$/i, "")
    .replace(/^(?:the|a|an|me|his|her|their)\s+/i, "")
    .replace(/['"()]/g, "")
    .trim();
  if (/^(?:a|an|the|me|profile|pfp|avatar|pic|picture|image|photo|icon|userpic|headshot|profile\s+(?:pic|picture|photo)|pfp\s+(?:pic|picture|image|photo))$/i.test(t)) return "";
  return t.slice(0, 60);
}

function pickFrom(cands: string[], token: string): string {
  const clean = cands.filter((u) => !/logo|favicon|sprite|placeholder|branding|default[-_]|spinner|banner/i.test(u));
  const list = clean.length ? clean : cands;
  return (token.length > 2 && list.find((u) => new RegExp(token, "i").test(u))) || list[0] || "";
}

function extractImages(html: string, base: string): string[] {
  const out: string[] = [];
  const add = (raw: string) => {
    if (!raw) return;
    const s = decodeEnt(raw.trim());
    if (!s || /^(?:data:|javascript:|blob:)/i.test(s)) return;
    try {
      const u = new URL(s, base).href;
      if (!/^https?:/i.test(u)) return;
      if (/(?:pixel|tracker|spacer|1x1|blank\.gif|spinner|loading)/i.test(u)) return;
      out.push(u);
    } catch {}
  };
  const meta = (re: RegExp) => {
    let m: RegExpExecArray | null;
    while ((m = re.exec(html))) {
      const tag = m[0];
      const c = tag.match(/\b(?:content|href)\s*=\s*["']([^"']+)["']/i);
      if (c) add(c[1]);
    }
  };
  meta(/<meta[^>]+(?:property|name)\s*=\s*["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*>/gi);
  meta(/<meta[^>]+content\s*=\s*["'][^"']+["'][^>]+(?:property|name)\s*=\s*["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*>/gi);
  meta(/<link[^>]+rel\s*=\s*["'](?:apple-touch-icon(?:-precomposed)?|icon|image_src)["'][^>]*>/gi);
  const imgRe = /<img[^>]+>/gi;
  let m: RegExpExecArray | null;
  while ((m = imgRe.exec(html))) {
    const tag = m[0];
    const src = tag.match(/\b(?:src|data-src)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!src) continue;
    const hint = tag + " " + src;
    const strong = /avatar|pfp|profile|userpic|headshot|portrait/i.test(hint) || /(?:width|height)\s*=\s*["']?(?:[2-9]\d{2}|\d{4,})/i.test(tag);
    if (strong) add(src);
  }
  return [...new Set(out)].slice(0, 12);
}

const IMG_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const SKIP_IMG_RE = /instagram\.com|cdninstagram|fbcdn|fbsbx|tiktokcdn|threads\.net|lookaside|duckduckgo\.com\/(?:assets|i\/)|\/logo[\w.-]*\.(?:png|svg)|favicon/i;

async function getText(url: string, ms = 7000, referer = ""): Promise<{ status: number; text: string; type: string; finalUrl: string } | null> {
  try {
    const res = await fetch(url, {
      headers: { "user-agent": IMG_UA, accept: "text/html,application/json,*/*", ...(referer ? { referer } : {}) },
      redirect: "follow",
      signal: AbortSignal.timeout(ms),
    });
    const type = res.headers.get("content-type") || "";
    if (/^image\//i.test(type)) return { status: res.status, text: "", type, finalUrl: res.url || url };
    const text = (await res.text()).slice(0, 200000);
    return { status: res.status, text, type, finalUrl: res.url || url };
  } catch {
    return null;
  }
}

/** Real image results from DuckDuckGo image search for any query. */
async function imageSearch(query: string): Promise<{ image: string; thumb: string; w: number; h: number; page: string }[]> {
  try {
    const h = await getText(`https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`, 8000);
    const m = h?.text.match(/vqd=["']?([\d-]+)/) || h?.text.match(/vqd=([^&"']+)/);
    if (!m) return [];
    const r = await getText(`https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(query)}&vqd=${encodeURIComponent(m[1])}&f=,,,&p=1`, 9000, "https://duckduckgo.com/");
    if (!r || r.status >= 400) return [];
    const d = JSON.parse(r.text);
    return (Array.isArray(d.results) ? d.results : [])
      .map((x: any) => ({ image: String(x.image || ""), thumb: String(x.thumbnail || ""), w: Number(x.width) || 0, h: Number(x.height) || 0, page: String(x.url || "") }))
      .filter((x: any) => x.image && !SKIP_IMG_RE.test(x.image));
  } catch {
    return [];
  }
}

/** Bing image search fallback (used when DuckDuckGo image search is blocked or empty). */
async function bingImageSearch(query: string): Promise<{ image: string; thumb: string; w: number; h: number; page: string }[]> {
  try {
    const r = await getText(`https://www.bing.com/images/search?q=${encodeURIComponent(query)}&form=HDRSC3&first=1`, 9000);
    if (!r || r.status >= 400) return [];
    const html = r.text;
    const murls = [...html.matchAll(new RegExp(`murl(?:&quot;:&quot;|":")([^"&]+)`, "g"))].map((m) => decodeEnt(m[1]));
    const turls = [...html.matchAll(new RegExp(`turl(?:&quot;:&quot;|":")([^"&]+)`, "g"))].map((m) => decodeEnt(m[1]));
    const out: { image: string; thumb: string; w: number; h: number; page: string }[] = [];
    for (let i = 0; i < murls.length && out.length < 24; i++) {
      const image = murls[i];
      if (!image || !/^https?:\/\//i.test(image) || SKIP_IMG_RE.test(image)) continue;
      const thumb = turls[i] && /^https?:\/\//i.test(turls[i]) ? turls[i] : "";
      if (!out.some((x) => x.image === image)) out.push({ image, thumb, w: 1024, h: 1024, page: "" });
    }
    return out;
  } catch {
    return [];
  }
}

/** True when the image URL loads as a real image in a browser. */
async function verifyImage(u: string): Promise<boolean> {
  if (!/^https?:\/\//i.test(u) || SKIP_IMG_RE.test(u)) return false;
  try {
    const res = await fetch(u, {
      headers: { "user-agent": IMG_UA, accept: "image/avif,image/webp,image/*,*/*;q=0.8", range: "bytes=0-2048" },
      redirect: "follow",
      signal: AbortSignal.timeout(6000),
    });
    const ct = res.headers.get("content-type") || "";
    try { res.body?.cancel(); } catch {}
    return res.status >= 200 && res.status < 400 && /^image\//i.test(ct);
  } catch {
    return false;
  }
}

/** Find a real public image (pfp/avatar/photo) from a link, GitHub username or name. */
export async function fetchPublicImage(text: string, extra = ""): Promise<{ url?: string; alt?: string[]; source?: string; page?: string; error?: string }> {
  const raw = `${text}\n${extra}`.trim();
  const urls = (text.match(/https?:\/\/[^\s<>"')]+/g) || []).map((u) => u.replace(/[.,;:!?]+$/, ""));
  for (const u of urls) if (isImageUrl(u)) return { url: u, source: "direct link" };
  const target = imageTarget(text) || imageTarget(extra) || "";
  let gh = (raw.match(/\bgithub\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)\b/i) || [])[1] || "";
  if (!gh) {
    const gw = raw.match(/\bgithub\s+(?:user\s+|pfp\s+of\s+|profile\s+of\s+|@)?([A-Za-z0-9][A-Za-z0-9-]{1,37})\b/i);
    if (gw && !/^(?:pfp|avatar|profile|picture|pic|user|users|url|link)$/i.test(gw[1])) gh = gw[1];
  }
  if (!gh && /\bgithub\b/i.test(text) && target) {
    const words = target.split(/\s+/).filter((w) => w && !/^(?:github|pfp|avatar|profile|picture|pic|user|users|the|of|for)$/i.test(w));
    if (words.length === 1) gh = words[0];
  }
  if (gh) {
    const r = await getText(`https://github.com/${gh}.png?size=460`, 8000);
    if (r && r.status >= 200 && r.status < 400 && /^image\//i.test(r.type)) return { url: r.finalUrl, source: "github avatar" };
  }
  const token = (target.split(/\s+/)[0] || "").replace(/[^a-z0-9]/gi, "");
  for (const page of urls.slice(0, 3)) {
    const r = await getText(page, 8000);
    if (!r || r.status >= 400) continue;
    const good = pickFrom(extractImages(r.text, r.finalUrl), token);
    if (good) return { url: good, source: "page image", page };
  }
  if (!target) return { error: "no image link, profile link or name to look up" };
  {
    const tq = /\b(?:image|images|pic|picture|photo|pfp|avatar|wallpaper|anime|manga)\b/i.test(target) ? target : `${target} pfp`;
    const rank = async (hits: { image: string; thumb: string; w: number; h: number; page: string }[]) => {
      if (/\brandom\b/i.test(text + " " + target)) hits.sort(() => Math.random() - 0.5);
      const ranked = await Promise.all(
        hits.slice(0, 8).map(async (x) => {
          const main = x.w >= 250 && x.h >= 250 ? x.image : "";
          if (main && (await verifyImage(main))) return main;
          if (x.thumb && (await verifyImage(x.thumb))) return x.thumb;
          return "";
        })
      );
      return [...new Set(ranked.filter(Boolean))].slice(0, 4);
    };
    let hits = await animeImageHits(target, text);
    let picked = await rank(hits);
    if (!picked.length) picked = await rank((hits = await imageSearch(tq)));
    if (!picked.length) picked = await rank((hits = await bingImageSearch(tq)));
    if (picked.length) return { url: picked[0], alt: picked.slice(1), source: "image search", page: hits[0]?.page || "" };
  }
  try {
    const w = await getText(`https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(target)}&prop=pageimages&piprop=thumbnail%7Coriginal&pithumbsize=600&redirects=1&format=json`, 7000);
    const p = w ? (Object.values(JSON.parse(w.text).query.pages || {})[0] as any) : null;
    const wu = p?.thumbnail?.source || p?.original?.source;
    if (wu) return { url: wu, source: "wikipedia", page: `https://en.wikipedia.org/wiki/${encodeURIComponent(target.replace(/ /g, "_"))}` };
  } catch {}
  try {
    const d = await getText(`https://api.duckduckgo.com/?q=${encodeURIComponent(target)}&format=json&t=chromed&no_html=1`, 7000);
    const img = d ? String(JSON.parse(d.text).Image || "") : "";
    if (img && !SKIP_IMG_RE.test(img)) return { url: img.startsWith("http") ? img : `https://duckduckgo.com${img}`, source: "duckduckgo profile image" };
  } catch {}
  const q = /\b(?:pfp|avatar|profile)\b/i.test(target) ? target : `${target} pfp profile picture`;
  const s = await getText(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, 7000);
  const links: string[] = [];
  if (s) {
    const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s.text)) && links.length < 4) {
      let u = decodeEnt(m[1]);
      try {
        const p = new URL(u.startsWith("//") ? "https:" + u : u, "https://duckduckgo.com");
        const t = p.searchParams.get("uddg");
        if (t) u = t;
      } catch {}
      if (/^https?:/i.test(u)) links.push(u);
    }
  }
  const pages = await Promise.all(links.slice(0, 3).map(async (p) => ({ p, r: await getText(p, 7000) })));
  for (const { p, r } of pages) {
    if (!r || r.status >= 400) continue;
    const good = pickFrom(extractImages(r.text, r.finalUrl), token);
    if (good) return { url: good, source: "search result", page: p };
  }
  return { error: `couldn't find a real public image for "${target}"` };
}

export const IMAGE_TOOL_DEF = {
  type: "function" as const,
  function: {
    name: "fetch_image",
    description:
      "Fetch a real existing public image: a profile picture (pfp), avatar, photo, icon or og:image. Works with an image URL, a page or profile URL, a GitHub username, or a name. The chat shows the image. Use this whenever the user asks to get, find or show someone's pfp, avatar or picture. A public pfp is public info, not private. Never use generate_image for this.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "image, profile or page URL" },
        query: { type: "string", description: "who or what to find, e.g. 'github torvalds' or 'messi'" },
      },
    },
  },
};

/** Tool runner for fetch_image (takes raw JSON args). */
export async function fetchImageTool(rawArgs: string, userText = ""): Promise<string> {
  let a: any = {};
  try { a = rawArgs ? JSON.parse(rawArgs) : {}; } catch {}
  const q = [String(a.url || ""), String(a.query || "")].filter(Boolean).join(" ").trim() || userText;
  const r = await fetchPublicImage(q, q === userText ? "" : "");
  return JSON.stringify(r);
}

/** System note pushed to the model after the image prefetch or fetch_image call. */
export function imageNudge(json: string): string {
  let d: any = {};
  try { d = JSON.parse(json); } catch {}
  if (d.url) {
    const all = [d.url, ...(Array.isArray(d.alt) ? d.alt : [])].join(" ");
    return `system note (not a new request): the user asked for a real existing picture, NOT a generated one. fetch_image already ran, found real image${d.alt?.length ? "s" : ""} (the chat is showing ${d.alt?.length ? "them" : "it"}) and checked the link loads: ${all} (from ${d.page || d.source || "public page"}). Reply in character, lowercase, short: give the user the image link${d.alt?.length ? "s" : ""}. Do NOT refuse, do NOT call generate_image, do NOT call fetch_image again for this ask, and do NOT draw a fake replacement.`;
  }
  return `system note (not a new request): the user asked for a real existing picture (pfp/picture), NOT a generated one. fetch_image already ran and found nothing: ${d.error || json}. A public pfp is public info, so do not refuse it as private. Do not call generate_image as a replacement and do not pretend it worked. tell the user briefly what failed and ask for a link or username if they have one.`;
}

/** Plain reply with the real fetched image link, or the real error. */
export function imageResultReply(json: string): string {
  let d: any = {};
  try { d = JSON.parse(json); } catch {}
  if (d.url) {
    const all = [d.url, ...(Array.isArray(d.alt) ? d.alt : [])];
    if (all.length > 1) return `here you go \u2014 fetched ${all.length} real images:\n${all.join("\n")}`;
    return `found it \u2014 here's the real image: ${d.url}${d.page && d.page !== d.url ? `\n(from ${d.page})` : ""}`;
  }
  return `couldn't fetch that picture: ${d.error || "no public image found"}. send me a link or username and i'll grab it.`;
}

/** JSON args for the image prefetch, including recent user lines for context. */
export function imagePrefetchArgs(userText: string, pastUser: string): string {
  return JSON.stringify({ query: userText + (pastUser ? " " + pastUser : "") });
}

/** Keep the real image link (or real error) in the reply; drop refusals and promises. */
export function fixImageReply(reply: string, prefetched: string, refusal: boolean, promise: boolean): string {
  let got = "";
  try { got = JSON.parse(prefetched).url || ""; } catch {}
  if (got ? !reply || refusal || promise || !/https?:\/\//.test(reply) : !reply || refusal) return imageResultReply(prefetched);
  return reply;
}
