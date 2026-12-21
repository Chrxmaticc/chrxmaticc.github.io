// GitHub lookup layer for find_site_repo.
// Uses the GitHub API when it has quota. When the API is rate-limited or unreachable
// (shared server IPs hit the 60/hour limit fast), it falls back to reading public
// github.com profile pages, repository lists and repo pages (for the homepage link),
// plus public web search clues. A short shared backoff stops repeat API calls once
// the unauthenticated limit is hit.

import { webSearch } from "./search";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const GH_SITE = "https://github.com";
const FALLBACK_WARN = "github API rate-limited; used github.com pages instead (add a GitHub token for more)";

// Shared server: once the unauthenticated API is limited, skip it for a while and read github.com pages.
let unauthApiLimitedUntil = 0;
// github.com/search rate-limits much harder than profile/repo pages; back off on 429.
let htmlSearchBlockedUntil = 0;

interface GhRes {
  status: number;
  data: any;
  limited?: boolean;
  resetAt?: number;
}

async function ghGet(path: string, token?: string, timeoutMs = 9000): Promise<GhRes> {
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "user-agent": "chromed-web",
    "x-github-api-version": "2022-11-28",
  };
  if (token) headers.authorization = `Bearer ${token}`;
  try {
    const res = await fetch("https://api.github.com" + path, { headers, signal: AbortSignal.timeout(timeoutMs) });
    let data: any = null;
    try {
      data = await res.json();
    } catch {}
    const msg = String(data?.message || "");
    const remaining = res.headers.get("x-ratelimit-remaining");
    const limited = res.status === 429 || (res.status === 403 && (/rate limit|abuse/i.test(msg) || remaining === "0"));
    const resetH = Number(res.headers.get("x-ratelimit-reset") || 0);
    return { status: res.status, data, limited, resetAt: resetH ? resetH * 1000 : 0 };
  } catch {
    // Network failure or timeout: treat it as unavailable so the github.com page fallback can run.
    return { status: 0, data: null, limited: true, resetAt: 0 };
  }
}

async function ghGetAuth(path: string, token?: string): Promise<GhRes> {
  const r = await ghGet(path, token);
  if (token && (r.status === 401 || (r.status === 403 && !r.limited))) {
    return ghGet(path, undefined);
  }
  return r;
}

async function ghPage(path: string, timeoutMs = 9000): Promise<{ status: number; html: string }> {
  try {
    const res = await fetch(GH_SITE + path, {
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "follow",
    });
    if (!res.ok) return { status: res.status, html: "" };
    return { status: res.status, html: (await res.text()).slice(0, 900000) };
  } catch {
    return { status: 0, html: "" };
  }
}

function plain(s: string): string {
  return String(s || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function unescapeAttr(s: string): string {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

/** Read a public GitHub profile page into the same shape as the /users API. */
function parseGhUserHtml(html: string, fallbackLogin: string): any | null {
  if (/<title[^>]*>\s*(?:Page not found|404)/i.test(html)) return null;
  const login =
    html.match(/<meta property="og:url" content="https:\/\/github\.com\/([A-Za-z0-9-]+)\/?"/i)?.[1] ||
    html.match(/<link rel="canonical" href="https:\/\/github\.com\/([A-Za-z0-9-]+)\/?"/i)?.[1] ||
    fallbackLogin;
  const name = plain(html.match(/class="[^"]*vcard-fullname[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1] || "");
  const bio = plain(html.match(/data-bio-text="([^"]*)"/i)?.[1] || "");
  const blogM = html.match(/itemprop="url"[\s\S]{0,500}?href="(https?:\/\/[^"]+)"/i);
  const company = plain(html.match(/itemprop="worksFor"[^>]*>([\s\S]*?)<\/span>/i)?.[1] || "");
  if (!login && !name && !bio) return null;
  return { login, name: name || null, bio: bio || null, blog: blogM ? unescapeAttr(blogM[1]) : null, company: company || null };
}

/** Read a profile's repositories tab into /users/<login>/repos-like objects. */
function parseGhRepoListHtml(html: string, login: string): any[] {
  const out: any[] = [];
  const blocks = html.split(/<li[^>]*itemprop="owns"/i).slice(1);
  for (const b of blocks) {
    const link = b.match(/<a[^>]*href="\/([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+)"[^>]*itemprop="name codeRepository"/i);
    if (!link) continue;
    const owner = link[1];
    const name = link[2];
    if (owner.toLowerCase() !== login.toLowerCase()) continue;
    const descM = b.match(/itemprop="description"[^>]*>([\s\S]*?)<\/p>/i);
    const langM = b.match(/itemprop="programmingLanguage"[^>]*>([^<]+)</i);
    const timeM = b.match(/<relative-time[^>]*datetime="([^"]+)"/i);
    out.push({
      full_name: `${owner}/${name}`,
      name,
      html_url: `https://github.com/${owner}/${name}`,
      description: descM ? plain(descM[1]) || null : null,
      homepage: null,
      language: langM ? plain(langM[1]) || null : null,
      stargazers_count: 0,
      pushed_at: timeM ? timeM[1] : null,
    });
  }
  return out;
}

/** Read a repo page for its description and its homepage link (the website the repo is for). */
function parseGhRepoHtml(html: string, owner: string, name: string): any | null {
  if (/<title[^>]*>\s*(?:Page not found|404)/i.test(html)) return null;
  const og = unescapeAttr(html.match(/<meta (?:property|name)="(?:og:)?description" content="([^"]*)"/i)?.[1] || "");
  let description = plain(og);
  const suffix = ` - ${owner}/${name}`;
  if (suffix.length > 3 && description.toLowerCase().endsWith(suffix.toLowerCase())) {
    description = description.slice(0, -suffix.length).trim();
  }
  if (/^contribute to .* development by creating an account on github/i.test(description) || /^github - /i.test(description)) {
    description = "";
  }
  const wlTitle = html.match(/websiteLink[^>]*\btitle="([^"]+)"/i)?.[1];
  const wlHref = html.match(/websiteLink[^>]*>[\s\S]{0,200}?<a[^>]*href="(https?:\/\/[^"]+)"/i)?.[1];
  const hp = unescapeAttr(wlTitle || wlHref || "");
  const homepage = hp ? (/^https?:\/\//i.test(hp) ? hp : "https://" + hp) : null;
  const lang = plain(html.match(/itemprop="programmingLanguage"[^>]*>([^<]+)</i)?.[1] || "");
  const stars = Number(html.match(/"stargazerCount":(\d+)/i)?.[1] || 0);
  const pushed = html.match(/<relative-time[^>]*datetime="([^"]+)"/i)?.[1] || null;
  const liveDesc = html.match(/"description":"((?:[^"\\]|\\.){0,400})"/)?.[1];
  let desc = description || null;
  if (!desc && liveDesc) {
    try {
      desc = JSON.parse(`"${liveDesc}"`);
    } catch {}
  }
  return {
    full_name: `${owner}/${name}`,
    name,
    html_url: `https://github.com/${owner}/${name}`,
    description: desc || null,
    homepage,
    language: lang || null,
    stargazers_count: stars,
    pushed_at: pushed,
  };
}

/** Parse the JSON payload that github.com/search embeds in the HTML page. */
function embeddedSearchResults(html: string): any[] | null {
  const m = html.match(/<script type="application\/json" data-target="react-app\.embeddedData">([\s\S]*?)<\/script>/i);
  if (!m) return null;
  try {
    const d = JSON.parse(m[1]);
    const route = d?.payload?.blackbirdSearchRoute;
    if (!route) return null;
    return Array.isArray(route.results) ? route.results : [];
  } catch {
    return null;
  }
}

export interface GhLookupOptions {
  token?: string;
  forceHtml?: boolean;
  warnings: string[];
}

export interface RepoHint {
  linked?: Set<string>;
  words?: string[];
}

export interface GhLookup {
  user(login: string): Promise<any | null>;
  reposFor(login: string, hint?: RepoHint, cap?: number): Promise<any[]>;
  userSearch(guess: string): Promise<any[]>;
  repoSearch(q: string): Promise<any[]>;
  repoInfo(repo: any, cap?: number): Promise<any>;
  webClueRepo(q: string): Promise<any | null>;
  limited(): boolean;
}

export function createGhLookup(opts: GhLookupOptions): GhLookup {
  const token = opts.token;
  const warnings = opts.warnings;
  const forceHtml = Boolean(opts.forceHtml) || /^(1|true|yes)$/i.test(process.env.FINDREPO_HTML_ONLY || "");
  let apiLimitedHit = false;
  let fallbackWarned = false;
  const repoPageBudget = { n: 0 };

  const warnFallback = () => {
    if (fallbackWarned) return;
    fallbackWarned = true;
    warnings.push(FALLBACK_WARN);
  };
  const markHtml = () => warnFallback();
  const noteLimited = (resetAt?: number) => {
    apiLimitedHit = true;
    warnFallback();
    if (!token) {
      const until = resetAt && resetAt > Date.now() ? resetAt : Date.now() + 60000;
      unauthApiLimitedUntil = Math.max(unauthApiLimitedUntil, until);
    }
  };
  const useApi = () => !forceHtml && (Boolean(token) || (!apiLimitedHit && Date.now() >= unauthApiLimitedUntil));
  const pageFailWarn = (status: number) => {
    if (status === 0 && !warnings.includes("github unreachable")) warnings.push("github unreachable");
  };
  const searchBlockedWarn = (status: number) => {
    if (status !== 429) return false;
    htmlSearchBlockedUntil = Date.now() + 120000;
    if (!warnings.includes("github search rate-limited")) warnings.push("github search rate-limited");
    return true;
  };

  const user = async (login: string): Promise<any | null> => {
    if (useApi()) {
      const r = await ghGetAuth(`/users/${encodeURIComponent(login)}`, token);
      if (r.limited) noteLimited(r.resetAt);
      else if (r.status === 200) return r.data;
      else return null;
    }
    const page = await ghPage(`/${encodeURIComponent(login)}`);
    if (page.status !== 200) {
      pageFailWarn(page.status);
      return null;
    }
    const parsed = parseGhUserHtml(page.html, login);
    if (parsed) markHtml();
    return parsed;
  };

  const fetchUserRepos = async (login: string): Promise<any[]> => {
    if (useApi()) {
      const r = await ghGetAuth(`/users/${encodeURIComponent(login)}/repos?per_page=100&sort=pushed`, token);
      if (r.limited) noteLimited(r.resetAt);
      else if (r.status === 200) return Array.isArray(r.data) ? r.data : [];
      else return [];
    }
    const page = await ghPage(`/${encodeURIComponent(login)}?tab=repositories`);
    if (page.status !== 200) {
      pageFailWarn(page.status);
      return [];
    }
    markHtml();
    return parseGhRepoListHtml(page.html, login);
  };

  const userSearch = async (guess: string): Promise<any[]> => {
    if (useApi()) {
      const r = await ghGetAuth(`/search/users?q=${encodeURIComponent(guess)}&per_page=8`, token);
      if (r.limited) noteLimited(r.resetAt);
      else if (r.status === 200 && Array.isArray(r.data?.items)) return r.data.items;
      else return [];
    }
    if (Date.now() < htmlSearchBlockedUntil) return [];
    const page = await ghPage(`/search?q=${encodeURIComponent(guess)}&type=users`);
    if (searchBlockedWarn(page.status)) return [];
    if (page.status !== 200) return [];
    const results = embeddedSearchResults(page.html);
    if (!results) return [];
    markHtml();
    const users: any[] = [];
    for (const it of results.slice(0, 10)) {
      const login = plain(String(it?.login || it?.display_login || "")).replace(/\s+/g, "");
      if (!login) continue;
      users.push({ login, name: it?.name || null, bio: it?.profile_bio || null, blog: null });
    }
    return users;
  };

  const repoSearch = async (q: string): Promise<any[]> => {
    if (useApi()) {
      const r = await ghGetAuth(`/search/repositories?q=${encodeURIComponent(q)}&per_page=8`, token);
      if (r.limited) noteLimited(r.resetAt);
      else if (r.status === 200 && Array.isArray(r.data?.items)) return r.data.items;
      else return [];
    }
    if (Date.now() < htmlSearchBlockedUntil) return [];
    const page = await ghPage(`/search?q=${encodeURIComponent(q)}&type=repositories`);
    if (searchBlockedWarn(page.status)) return [];
    if (page.status !== 200) return [];
    const results = embeddedSearchResults(page.html);
    if (!results) return [];
    markHtml();
    const repos: any[] = [];
    for (const it of results.slice(0, 8)) {
      const rr = it?.repo?.repository || it?.repository || it || {};
      const owner = String(rr.owner_login || rr.owner?.login || it?.owner_login || "").trim();
      const name = String(rr.name || it?.name || "").trim();
      if (!owner || !name) continue;
      repos.push({
        full_name: `${owner}/${name}`,
        name,
        html_url: `https://github.com/${owner}/${name}`,
        description: rr.description || null,
        homepage: rr.homepage || null,
        language: rr.primary_language || rr.language || null,
        stargazers_count: Number(rr.stars_count ?? rr.stargazers_count) || 0,
        pushed_at: rr.updated_at || rr.pushed_at || null,
      });
    }
    return repos;
  };

  /** Fill in a repo's homepage/description (missing from repo lists) by reading its page or API entry. */
  const repoInfo = async (repo: any, cap = 4): Promise<any> => {
    if (!repo || repo.homepage) return repo;
    if (repoPageBudget.n >= cap) return repo;
    const parts = String(repo.full_name || "").split("/");
    const owner = parts[0] || "";
    const name = String(repo.name || parts[1] || "");
    if (!owner || !name) return repo;
    repoPageBudget.n++;
    if (useApi()) {
      const r = await ghGetAuth(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`, token);
      if (r.limited) noteLimited(r.resetAt);
      else if (r.status === 200 && r.data) return r.data;
      else if (r.status !== 0) return repo;
    }
    const page = await ghPage(`/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`);
    if (page.status !== 200) return repo;
    const parsed = parseGhRepoHtml(page.html, owner, name);
    if (!parsed) return repo;
    markHtml();
    const merged: any = { ...repo };
    for (const [k, v] of Object.entries(parsed)) {
      if (v !== null && v !== undefined && v !== "" && (merged[k] === null || merged[k] === undefined || merged[k] === "" || merged[k] === 0)) merged[k] = v;
    }
    return merged;
  };

  // Order a user's repos so the ones worth reading a full repo page for come first.
  const repoPriority = (repo: any, hint?: RepoHint): number => {
    const full = String(repo.full_name || "").toLowerCase();
    const name = String(repo.name || full.split("/")[1] || "").toLowerCase();
    let p = 0;
    if (hint?.linked?.has(full)) p += 100;
    if (name && hint?.words?.some((w) => name.includes(w))) p += 50;
    if (repo.description) {
      const d = String(repo.description).toLowerCase();
      if (hint?.words?.some((w) => d.includes(w))) p += 10;
    }
    return p;
  };

  // Repo lists from github.com pages have no homepage field. Read a few repo pages to find which one links back to the site.
  const reposFor = async (login: string, hint?: RepoHint, cap = 4): Promise<any[]> => {
    const repos = await fetchUserRepos(login);
    if (!repos.length || repos.some((r) => r.homepage)) return repos;
    const room = Math.max(0, cap - repoPageBudget.n);
    if (!room) return repos;
    const picks = new Set(
      [...repos]
        .sort((a, b) => repoPriority(b, hint) - repoPriority(a, hint))
        .slice(0, room)
        .map((r) => String(r.full_name || "").toLowerCase())
    );
    const out: any[] = [];
    for (const repo of repos) {
      if (picks.has(String(repo.full_name || "").toLowerCase())) out.push(await repoInfo(repo, cap));
      else out.push(repo);
    }
    return out;
  };

  /** Public web search clue: look for github.com/<owner>/<repo> results for a domain or brand. */
  const webClueRepo = async (q: string): Promise<any | null> => {
    try {
      const ws = await webSearch(`site:github.com "${q}"`, 5);
      for (const hit of ws.results || []) {
        const m = `${hit.url} ${hit.snippet}`.match(/github\.com\/([A-Za-z0-9][A-Za-z0-9-]{1,38})\/([A-Za-z0-9_.-]+)/);
        if (!m) continue;
        const owner = m[1];
        const name = m[2].replace(/\.git$/i, "").replace(/[^A-Za-z0-9_.-]/g, "");
        if (!name || /^(issues|pulls|tree|blob|commits|releases|actions|wiki|stars|followers|sponsors)$/i.test(name)) continue;
        const repo: any = {
          full_name: `${owner}/${name}`,
          name,
          html_url: `https://github.com/${owner}/${name}`,
          description: null,
          homepage: null,
          language: null,
          stargazers_count: 0,
          pushed_at: null,
        };
        return await repoInfo(repo, 10);
      }
    } catch {}
    return null;
  };

  return { user, reposFor, userSearch, repoSearch, repoInfo, webClueRepo, limited: () => apiLimitedHit || forceHtml };
}
