// GitHub sync: fine-grained personal access tokens (PAT) only.
// Classic tokens (ghp_...) and OAuth tokens are not accepted.
// A fine-grained token starts with "github_pat_".

import { getSetting, setSetting } from "./store";

const API = "https://api.github.com";
const UA = "chromed-web";

export function isFineGrainedPat(tok: string | undefined | null): boolean {
  return /^github_pat_[A-Za-z0-9_]+$/.test(String(tok || "").trim());
}

export interface GhToken {
  accessToken: string;
  login: string;
  avatar?: string;
  kind: "pat";
}

export async function getToken(userId: string): Promise<GhToken | null> {
  const t = await getSetting<GhToken | null>(userId, "github", null);
  if (t?.accessToken && t.kind === "pat" && isFineGrainedPat(t.accessToken)) return t;
  const envTok = (process.env.GITHUB_TOKEN || "").trim();
  if (envTok && isFineGrainedPat(envTok)) {
    let login = "env";
    try {
      const user = await gh<any>("/user", envTok);
      if (user?.login) login = user.login;
    } catch {
      // Still usable if /user is blocked; repo calls will report the real error.
    }
    return { accessToken: envTok, login, kind: "pat" };
  }
  return null;
}

export async function setToken(userId: string, t: GhToken | null) {
  await setSetting(userId, "github", t);
}

function rejectTokenMessage(tok: string) {
  if (/^(ghp_|gho_|ghu_|ghs_|ghr_)/.test(tok)) {
    return "classic tokens are not accepted. make a fine-grained personal access token (it starts with github_pat_).";
  }
  return "use a fine-grained personal access token. it starts with github_pat_.";
}

/** Check a token and save it. Throws a clear error when it is not a fine-grained PAT. */
export async function savePat(userId: string, raw: string): Promise<GhToken> {
  const tok = String(raw || "").trim();
  if (!tok) throw new Error("paste a fine-grained personal access token");
  if (!isFineGrainedPat(tok)) throw new Error(rejectTokenMessage(tok));
  let user: any;
  try {
    user = await gh<any>("/user", tok);
  } catch (e: any) {
    throw new Error(`github rejected the token: ${e.message}`);
  }
  const t: GhToken = { accessToken: tok, login: user.login, avatar: user.avatar_url, kind: "pat" };
  await setToken(userId, t);
  return t;
}

export async function gh<T = any>(pathname: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(API + pathname, {
    ...init,
    headers: {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": UA,
      authorization: `Bearer ${token}`,
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(20000),
  });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text.slice(0, 200) };
  }
  if (!res.ok) throw new GhError(res.status, `github ${res.status}: ${data?.message || text.slice(0, 160)}`);
  return data as T;
}

export class GhError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function tokenSource(token: string) {
  return token === (process.env.GITHUB_TOKEN || "").trim()
    ? "GITHUB_TOKEN on Vercel"
    : "the token saved in the GitHub panel";
}

/** Turn a GitHub write 403 into a message that says what to fix. */
async function explainWriteError(owner: string, name: string, pathname: string, branch: string, token: string, e: any): Promise<string> {
  const raw = String(e?.message || e || "forbidden").replace(/^github \d+: /, "");
  const src = tokenSource(token);
  let login = "";
  let push: boolean | undefined;
  try {
    const u = await gh<any>("/user", token);
    if (u?.login) login = u.login;
  } catch {}
  try {
    const r = await gh<any>(`/repos/${owner}/${name}`, token);
    if (typeof r?.permissions?.push === "boolean") push = r.permissions.push;
  } catch {}
  const who = login ? `@${login}` : "the token";
  if (/workflow/i.test(raw) && /^\.github\/workflows\//i.test(pathname)) {
    return `github 403: ${who} (${src}) cannot change workflow files in ${owner}/${name}. Add "Workflows: Read and write" to the fine-grained token, then retry. raw: ${raw}`;
  }
  if (push === false) {
    return `github 403: ${who} (${src}) can read ${owner}/${name} but has no write access. Fix the fine-grained token: Repository access = All repositories (or add ${owner}/${name}); Repository permissions = Contents: Read and write. Then retry the commit. raw: ${raw}`;
  }
  return `github 403: ${owner}/${name} refused the write from ${who} (${src}). Check that the fine-grained token has Contents: Read and write and that branch protection${branch ? ` on ${branch}` : ""} allows commits. raw: ${raw}`;
}

export interface Repo {
  full_name: string;
  private: boolean;
  description: string | null;
  default_branch: string;
  language: string | null;
  updated_at: string;
  stargazers_count: number;
  pushed_at?: string;
}

export async function myRepos(token: string): Promise<Repo[]> {
  const own = await gh<Repo[]>("/user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator,organization_member", token);
  const seen = new Set<string>();
  return own.filter((r) => (seen.has(r.full_name) ? false : (seen.add(r.full_name), true)));
}

export function parseRepo(s: string) {
  const m = String(s || "").trim().match(/^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
  if (!m) throw new Error("repo must look like owner/name");
  return { owner: m[1], repo: m[2] };
}

export async function repoTree(repo: string, branch: string, token: string) {
  const { owner, repo: name } = parseRepo(repo);
  const info = await gh<any>(`/repos/${owner}/${name}`, token);
  const ref = branch || info.default_branch;
  const tree = await gh<any>(`/repos/${owner}/${name}/git/trees/${encodeURIComponent(ref)}?recursive=1`, token);
  const files = (tree.tree || [])
    .filter((n: any) => n.type === "blob")
    .slice(0, 400)
    .map((n: any) => ({ path: n.path, size: n.size }));
  return { branch: ref, default_branch: info.default_branch, files, truncated: Boolean(tree.truncated) };
}

export async function readFile(repo: string, pathname: string, branch: string, token: string) {
  const { owner, repo: name } = parseRepo(repo);
  const r = await gh<any>(`/repos/${owner}/${name}/contents/${encodeURIComponent(pathname).replace(/%2F/g, "/")}${branch ? `?ref=${encodeURIComponent(branch)}` : ""}`, token);
  if (Array.isArray(r) || r.type !== "file") throw new Error("not a file");
  const text = Buffer.from(r.content || "", r.encoding === "base64" ? "base64" : "utf8").toString("utf8");
  return { path: r.path, sha: r.sha, size: r.size, content: text.slice(0, 20000), truncated: text.length > 20000 };
}

export async function writeFile(repo: string, pathname: string, content: string, message: string, branch: string, token: string) {
  const { owner, repo: name } = parseRepo(repo);
  const p = `/repos/${owner}/${name}/contents/${encodeURIComponent(pathname).replace(/%2F/g, "/")}`;
  let sha: string | undefined;
  try {
    const cur = await gh<any>(`${p}${branch ? `?ref=${encodeURIComponent(branch)}` : ""}`, token);
    if (cur?.sha) sha = cur.sha;
  } catch {
    // new file
  }
  let r: any;
  try {
    r = await gh<any>(p, token, {
      method: "PUT",
      body: JSON.stringify({
        message: message || `chore: update ${pathname} via chromed`,
        content: Buffer.from(content, "utf8").toString("base64"),
        ...(sha ? { sha } : {}),
        ...(branch ? { branch } : {}),
      }),
    });
  } catch (e: any) {
    if (e?.status === 403) throw new Error(await explainWriteError(owner, name, pathname, branch, token, e));
    throw e;
  }
  return { commit: r.commit?.sha, url: r.commit?.html_url, path: pathname };
}

export async function listCommits(repo: string, branch: string, token: string) {
  const { owner, repo: name } = parseRepo(repo);
  const r = await gh<any[]>(`/repos/${owner}/${name}/commits?per_page=15${branch ? `&sha=${encodeURIComponent(branch)}` : ""}`, token);
  return r.map((c) => ({
    sha: c.sha.slice(0, 7),
    message: String(c.commit?.message || "").split("\n")[0],
    author: c.commit?.author?.name,
    date: c.commit?.author?.date,
    url: c.html_url,
  }));
}

export async function listIssues(repo: string, token: string) {
  const { owner, repo: name } = parseRepo(repo);
  const r = await gh<any[]>(`/repos/${owner}/${name}/issues?state=open&per_page=20`, token);
  return r
    .filter((i) => !i.pull_request)
    .map((i) => ({ number: i.number, title: i.title, body: (i.body || "").slice(0, 600), labels: (i.labels || []).map((l: any) => l.name), url: i.html_url }));
}

export async function createIssue(repo: string, title: string, body: string, token: string) {
  const { owner, repo: name } = parseRepo(repo);
  let r: any;
  try {
    r = await gh<any>(`/repos/${owner}/${name}/issues`, token, {
      method: "POST",
      body: JSON.stringify({ title, body }),
    });
  } catch (e: any) {
    if (e?.status === 403) {
      const raw = String(e.message || "").replace(/^github \d+: /, "");
      throw new Error(`github 403: ${tokenSource(token)} cannot open issues in ${owner}/${name}. Give the fine-grained token Repository permission "Issues: Read and write". raw: ${raw}`);
    }
    throw e;
  }
  return { number: r.number, url: r.html_url };
}
