// find_site_repo tool: find which public GitHub repo is behind a website.
// Reads the full HTML (not visible text) and headers for GitHub links, authors,
// handles and domain clues, then checks GitHub users + repos (fuzzy username
// matches, repo homepage/name/description matches) and returns ranked evidence.

import type { ToolDef } from "./ai";
import { isBlockedHost } from "./search";
import { getToken } from "./github";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export const findRepoToolDef: ToolDef = {
  type: "function",
  function: {
    name: "find_site_repo",
    description:
      "Find the GitHub repo (owner/name) behind a public website. Fetches the site, reads its FULL HTML, headers, meta tags, comments and linked JS, pulls GitHub links, authors, handles and domain clues, then searches GitHub users and repos (including close username matches and repo homepage matches) and returns ranked candidate repos with evidence. Use this whenever the user asks for the GitHub repo, source code, author or owner of a website URL. Never guess usernames from the title.",
    parameters: {
      type: "object",
      properties: {
        url: { type: "string", description: "http(s) URL of the website" },
        hint: { type: "string", description: "optional username or name hint from the user" },
      },
      required: ["url"],
    },
  },
};

const RESERVED_OWNERS = new Set([
  "features", "login", "signup", "join", "pricing", "about", "contact", "enterprise", "marketplace", "sponsors",
  "topics", "orgs", "settings", "explore", "search", "notifications", "new", "apps", "codespaces", "issues", "pulls",
  "trending", "collections", "events", "security", "site", "readme", "customer-stories", "team", "why-github", "users",
  "organizations", "account", "sessions", "dependabot", "copilot", "mobile", "premium-support", "nonprofit",
  "education", "open-source", "resources", "partners", "solutions", "repositories", "stars", "watching", "dashboard",
  "github", "git-lfs", "pricing", "community", "support", "status", "git-guides", "root",
]);

const RESERVED_REPO_SEGMENTS = new Set([
  "issues", "pulls", "tree", "blob", "commits", "actions", "releases", "wiki", "discussions", "settings", "security",
  "network", "graphs", "stargazers", "watchers", "archive", "raw", "blame", "compare", "projects", "packages",
  "deployments", "tags", "branches", "labels", "milestones", "forks", "edit", "new", "delete", "upload", "search",
  "sponsors", "pulse", "insights", "community", "dot-github",
]);

const COMMON_WORDS = new Set([
  "the", "and", "for", "with", "your", "you", "this", "that", "site", "page", "pages", "website", "web", "home",
  "welcome", "official", "github", "repo", "repository", "discord", "server", "free", "best", "links", "link", "bio",
  "profile", "portfolio", "builder", "online", "app", "apps", "html", "css", "javascript", "js", "com", "net", "org",
  "io", "dev", "app", "wtf", "lol", "xyz", "gg", "co", "uk", "us", "me", "im", "get", "my", "www", "cdn", "static",
  "api", "docs", "beta", "about", "contact", "privacy", "terms", "login", "signup", "login", "homepage", "actually",
  "yours", "yourself", "place", "minute", "everything", "your", "one", "new", "all", "more", "just", "now", "from",
]);

const COMMON_HOST_LABELS = new Set([
  "www", "fonts", "font", "gstatic", "googleapis", "google", "cdn", "static", "ajax", "code", "jquery", "unpkg",
  "cdnjs", "cloudflare", "jsdelivr", "bootstrapcdn", "fontawesome", "tailwindcss", "w3", "schema", "images", "img",
  "media", "assets", "storage", "s3", "amazonaws", "cloudfront", "imgur", "gravatar", "githubassets", "githubusercontent",
  "vercel", "netlify", "cloudflareinsights", "posthog", "sentry", "analytics", "segment", "doubleclick", "facebook",
  "instagram", "twitter", "x", "tiktok", "youtube", "pinterest", "linkedin", "spotify", "twitch", "open", "fontshare",
  "soundcloud", "apple", "music", "behance", "dribbble", "patreon", "ko-fi", "buymeacoffee", "steam", "roblox", "telegram",
  "whatsapp", "snapchat", "threads", "mastodon", "reddit", "discord", "discordapp", "t", "go", "linktr",
]);

function stripTags(s: string): string {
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

function normHost(h: string): string {
  return String(h || "").toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
}

function hostOf(u: string): string {
  try {
    return normHost(new URL(u).hostname);
  } catch {
    return "";
  }
}

function cleanHandle(s: string): string {
  return String(s || "").toLowerCase().replace(/[^a-z0-9-]/g, "");
}

/** 0..1 similarity between two usernames. Case and small edits ("chromaticc" vs "chrxmaticc") score high. */
export function nameSim(a: string, b: string): number {
  const x = cleanHandle(a);
  const y = cleanHandle(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const m = x.length;
  const n = y.length;
  if (Math.abs(m - n) > Math.max(4, Math.floor(Math.max(m, n) * 0.5))) return 0;
  const dp = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (x[i - 1] === y[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return Math.max(0, 1 - dp[n] / Math.max(m, n));
}

interface GhScan {
  owners: Map<string, string>;
  repos: Map<string, { owner: string; repo: string }>;
  links: string[];
}

function scanGithub(text: string, out: GhScan) {
  const addOwner = (raw: string) => {
    const o = String(raw || "").replace(/\.git$/i, "").replace(/[^A-Za-z0-9-]/g, "");
    if (o.length < 2 || o.length > 39) return;
    if (RESERVED_OWNERS.has(o.toLowerCase())) return;
    const key = o.toLowerCase();
    if (!out.owners.has(key)) out.owners.set(key, o);
    const link = `https://github.com/${o}`;
    if (!out.links.some((l) => l.toLowerCase() === link.toLowerCase()) && out.links.length < 12) out.links.push(link);
  };
  const addRepo = (rawOwner: string, rawRepo: string) => {
    const owner = String(rawOwner || "").replace(/[^A-Za-z0-9-]/g, "");
    const repo = String(rawRepo || "").replace(/\.git$/i, "").replace(/[^A-Za-z0-9_.-]/g, "");
    if (!owner || !repo || RESERVED_OWNERS.has(owner.toLowerCase())) return;
    if (RESERVED_REPO_SEGMENTS.has(repo.toLowerCase())) return;
    addOwner(owner);
    const key = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
    if (!out.repos.has(key)) out.repos.set(key, { owner, repo });
    const link = `https://github.com/${owner}/${repo}`;
    if (!out.links.includes(link) && out.links.length < 12) out.links.push(link);
  };
  const urlRe = /(?:https?:\/\/)?(?:www\.)?(?:github\.com|raw\.githubusercontent\.com)\/([A-Za-z0-9][A-Za-z0-9-]{0,38})(?:\/([A-Za-z0-9_.-]+))?/gi;
  let m: RegExpExecArray | null;
  while ((m = urlRe.exec(text))) {
    if (m[2]) addRepo(m[1], m[2]);
    else addOwner(m[1]);
  }
  if (out.links.length < 12) {
    const profileRe = /(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,38})(?![/A-Za-z0-9_.-])/gi;
    while ((m = profileRe.exec(text))) addOwner(m[1]);
  }
  const apiRe = /api\.github\.com\/(?:users|repos)\/([A-Za-z0-9-]{2,39})(?:\/([A-Za-z0-9_.-]+))?/gi;
  while ((m = apiRe.exec(text))) {
    if (m[2] && !RESERVED_REPO_SEGMENTS.has(m[2].toLowerCase())) addRepo(m[1], m[2]);
    else addOwner(m[1]);
  }
  const ioRe = /([A-Za-z0-9-]{2,39})\.github\.io/gi;
  while ((m = ioRe.exec(text))) addOwner(m[1]);
}

function addGuess(list: string[], raw: string | null | undefined) {
  const s = String(raw || "").trim();
  if (!s) return;
  for (const part of s.split(/[^A-Za-z0-9_-]+/)) {
    const p = part.replace(/^[-_]+|[-_]+$/g, "");
    if (p.length < 3 || p.length > 30) continue;
    if (!/[a-zA-Z]/.test(p)) continue;
    if (COMMON_WORDS.has(p.toLowerCase())) continue;
    if (list.some((x) => x.toLowerCase() === p.toLowerCase())) continue;
    list.push(p);
  }
}

function brandFromTitle(title: string): string[] {
  const out: string[] = [];
  const first = String(title || "").split(/[|—–·•:]/)[0].trim();
  if (!first) return out;
  out.push(first.replace(/\s+/g, ""));
  out.push(first.replace(/\s+/g, "-"));
  for (const w of first.split(/\s+/)) out.push(w);
  return out;
}

interface Cand {
  repo: string;
  url: string;
  score: number;
  evidence: string[];
  description: string | null;
  homepage: string | null;
  language: string | null;
  stars: number;
  pushed_at: string | null;
}

async function ghGet(path: string, token?: string, timeoutMs = 9000): Promise<{ status: number; data: any }> {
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
    return { status: res.status, data };
  } catch {
    return { status: 0, data: null };
  }
}

async function ghGetAuth(path: string, token?: string): Promise<{ status: number; data: any }> {
  const r = await ghGet(path, token);
  if (token && (r.status === 401 || r.status === 403) && !/rate limit/i.test(String(r.data?.message || ""))) {
    return ghGet(path, undefined);
  }
  return r;
}

export async function runFindSiteRepo(rawArgs: string, ctx: { userId?: string }): Promise<string> {
  let url = "";
  let hint = "";
  try {
    const a = JSON.parse(rawArgs || "{}");
    url = String(a.url || "").trim();
    hint = String(a.hint || "").trim();
  } catch {
    return JSON.stringify({ error: "bad JSON arguments" });
  }
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return JSON.stringify({ error: "only http(s) URLs" });
    if (isBlockedHost(u.hostname)) return JSON.stringify({ error: "blocked address" });

    const res = await fetch(u, {
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,*/*" },
      signal: AbortSignal.timeout(15000),
      redirect: "follow",
    });
    const html = (await res.text()).slice(0, 1500000);
    const base = res.url || String(u);
    const siteUrl = new URL(base);
    const siteHost = normHost(siteUrl.hostname);

    const gh: GhScan = { owners: new Map(), repos: new Map(), links: [] };
    scanGithub(html, gh);

    const title = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").slice(0, 160);
    const meta = (name: string): string => {
      const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re1 = new RegExp(`<meta[^>]+(?:name|property)\\s*=\\s*["']${esc}["'][^>]*content\\s*=\\s*["']([^"']*)["']`, "i");
      const re2 = new RegExp(`<meta[^>]+content\\s*=\\s*["']([^"']*)["'][^>]*(?:name|property)\\s*=\\s*["']${esc}["']`, "i");
      return stripTags(html.match(re1)?.[1] || html.match(re2)?.[1] || "");
    };
    const ogSiteName = meta("og:site_name");
    const author = meta("author") || meta("article:author") || meta("twitter:creator").replace(/^@/, "");
    const description = meta("description") || meta("og:description");

    // Extra hosts (canonical, og:image, ...) often reveal the author's name: chromaticc.creepers.lol -> "chromaticc".
    const extraHosts = new Set<string>();
    for (const m of html.matchAll(/<(?:link|meta|a)\b[^>]*(?:href|content)\s*=\s*["'](https?:\/\/[^"']+)["']/gi)) {
      try {
        const h = normHost(new URL(m[1]).hostname);
        if (h && h !== siteHost && !isBlockedHost(h)) extraHosts.add(h);
      } catch {}
    }

    const discordCodes: string[] = [];
    for (const m of html.matchAll(/discord(?:\.gg|\.com\/invite|app\.com\/invite)\/([A-Za-z0-9_-]{2,40})/gi)) {
      if (!discordCodes.includes(m[1])) discordCodes.push(m[1]);
    }

    // If the HTML has no GitHub clue yet, peek at up to 3 linked same-site JS/JSON bundles.
    if (gh.repos.size === 0 && gh.owners.size === 0) {
      const assets: string[] = [];
      for (const m of html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)\s*=\s*["']([^"']+\.(?:js|json))[^"']*["']/gi)) {
        try {
          const a = new URL(m[1], base);
          if (/^https?:$/.test(a.protocol) && !isBlockedHost(a.hostname) && normHost(a.hostname) === siteHost && !assets.includes(a.toString())) {
            assets.push(a.toString());
          }
        } catch {}
        if (assets.length >= 3) break;
      }
      for (const asset of assets) {
        try {
          const r = await fetch(asset, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(7000), redirect: "follow" });
          if (r.ok) scanGithub((await r.text()).slice(0, 300000), gh);
        } catch {}
      }
    }

    const guesses: string[] = [];
    addGuess(guesses, hint);
    if (author) addGuess(guesses, author);
    if (ogSiteName) addGuess(guesses, ogSiteName);
    for (const b of brandFromTitle(title)) addGuess(guesses, b);
    for (const h of extraHosts) {
      const label = h.split(".")[0];
      if (label && label.length >= 4 && !COMMON_HOST_LABELS.has(label)) addGuess(guesses, label);
      for (const part of h.split(".")) {
        if (part.length >= 4 && !COMMON_HOST_LABELS.has(part) && !/^(com|net|org|wtf|lol|xyz|dev|app|io|site|online|info|club|space|tech|link|live)$/.test(part)) {
          addGuess(guesses, part);
        }
      }
    }
    for (const part of siteHost.split(".")) {
      if (part.length >= 4 && !COMMON_HOST_LABELS.has(part)) addGuess(guesses, part);
    }
    for (const c of discordCodes) addGuess(guesses, c);
    const firstPath = siteUrl.pathname.split("/").filter(Boolean)[0];
    if (firstPath) addGuess(guesses, firstPath);

    let token: string | undefined;
    try {
      token = (await getToken(ctx.userId || ""))?.accessToken || undefined;
    } catch {}
    if (!token && process.env.GITHUB_TOKEN) token = process.env.GITHUB_TOKEN.trim() || undefined;

    const cands = new Map<string, Cand>();
    const warnings: string[] = [];
    const addRepoScore = (repo: any, items: { text: string; points: number }[]) => {
      const full = String(repo?.full_name || "").trim();
      if (!full) return;
      const key = full.toLowerCase();
      const cur: Cand =
        cands.get(key) || {
          repo: full,
          url: String(repo.html_url || `https://github.com/${full}`),
          score: 0,
          evidence: [],
          description: repo.description || null,
          homepage: repo.homepage || null,
          language: repo.language || null,
          stars: Number(repo.stargazers_count) || 0,
          pushed_at: repo.pushed_at || null,
        };
      for (const it of items) {
        cur.score += it.points;
        if (it.text && !cur.evidence.includes(it.text)) cur.evidence.push(it.text);
      }
      cands.set(key, cur);
    };

    const titleLower = title.toLowerCase();
    const titleWords = titleLower.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !COMMON_WORDS.has(w));
    const hostLabels = siteHost.split(".").filter((w) => w.length >= 4 && !COMMON_WORDS.has(w));
    const repoMatchItems = (repo: any): { text: string; points: number }[] => {
      const items: { text: string; points: number }[] = [];
      const hpRaw = String(repo.homepage || "").trim();
      const hp = hpRaw ? hostOf(/^https?:\/\//i.test(hpRaw) ? hpRaw : "https://" + hpRaw) : "";
      if (hp && hp === siteHost) items.push({ text: `repo homepage points to ${siteHost}`, points: 70 });
      else if (hp && (siteHost.endsWith("." + hp) || hp.endsWith("." + siteHost))) {
        items.push({ text: `repo homepage (${hpRaw}) is related to ${siteHost}`, points: 40 });
      }
      const name = String(repo.name || String(repo.full_name || "").split("/")[1] || "").toLowerCase();
      if (name && (titleWords.some((w) => name.includes(w)) || hostLabels.some((w) => name.includes(w)))) {
        items.push({ text: `repo name "${repo.name}" matches the site name`, points: 25 });
      }
      if (repo.description) {
        const desc = String(repo.description).toLowerCase();
        const hits = titleWords.filter((w) => desc.includes(w));
        if (hits.length) items.push({ text: `repo description matches the site ("${hits.slice(0, 2).join(", ")}")`, points: 10 });
      }
      const pushed = repo.pushed_at ? Date.parse(repo.pushed_at) : 0;
      if (pushed && Date.now() - pushed < 1000 * 60 * 60 * 24 * 220) {
        items.push({ text: `pushed recently (${String(repo.pushed_at).slice(0, 10)})`, points: 5 });
      }
      return items;
    };

    const profileItems = (login: string, user: any | null, baseItems: { text: string; points: number }[]) => {
      const items = [...baseItems];
      if (user) {
        const blogRaw = String(user.blog || "").trim();
        const blogHost = blogRaw ? hostOf(/^https?:\/\//i.test(blogRaw) ? blogRaw : "https://" + blogRaw) : "";
        if (blogHost && blogHost === siteHost) {
          items.push({ text: `GitHub profile ${login} links its blog to ${siteHost}`, points: 60 });
        } else if (blogHost && (siteHost.endsWith("." + blogHost) || blogHost.endsWith("." + siteHost))) {
          items.push({ text: `GitHub profile ${login} blog (${blogRaw}) is related to the site`, points: 30 });
        }
        const bio = `${user.name || ""} ${user.bio || ""} ${user.company || ""}`.toLowerCase();
        const hits = titleWords.filter((w) => bio.includes(w));
        if (hits.length) items.push({ text: `GitHub profile ${login} mentions the site ("${hits.slice(0, 2).join(", ")}")`, points: 10 });
      }
      return items;
    };

    const strong = () => [...cands.values()].some((c) => c.score >= 100);
    const checkedUsers = new Set<string>();

    // 1) Owners linked directly from the site HTML / JS (strongest clue).
    const directOwners = [...gh.owners.values()].slice(0, 4);
    for (const login of directOwners) {
      checkedUsers.add(login.toLowerCase());
      const profRes = await ghGetAuth(`/users/${encodeURIComponent(login)}`, token);
      if (profRes.status === 403 || profRes.status === 429) warnings.push("github rate-limited (add a GitHub token for more)");
      if (profRes.status === 0) warnings.push("github unreachable");
      const user = profRes.status === 200 ? profRes.data : null;
      const properLogin = String(user?.login || login);
      const baseItems = [{ text: `site links to github.com/${login}`, points: 45 }];
      const reposRes = await ghGetAuth(`/users/${encodeURIComponent(properLogin)}/repos?per_page=100&sort=pushed`, token);
      const repos: any[] = Array.isArray(reposRes.data) ? reposRes.data : [];
      if (reposRes.status === 403 || reposRes.status === 429) warnings.push("github rate-limited (add a GitHub token for more)");
      for (const repo of repos) {
        const items = [...profileItems(properLogin, user, baseItems), ...repoMatchItems(repo)];
        const linkedKey = `${properLogin.toLowerCase()}/${String(repo.name || "").toLowerCase()}`;
        if (gh.repos.has(linkedKey)) items.push({ text: `site links directly to github.com/${repo.full_name}`, points: 90 });
        addRepoScore(repo, items);
      }
    }

    // 2) Username guesses from the title, author, hosts, discord invite, path. Try direct + fuzzy user search.
    let searches = 0;
    if (!strong() && guesses.length) {
      for (const guess of guesses.slice(0, 4)) {
        if (strong() || searches >= 2) break;
        const g = cleanHandle(guess);
        if (!g || checkedUsers.has(g)) continue;
        const users: any[] = [];
        const direct = await ghGetAuth(`/users/${encodeURIComponent(g)}`, token);
        if (direct.status === 200 && direct.data?.login && nameSim(direct.data.login, guess) >= 0.7) users.push(direct.data);
        if (direct.status === 403 || direct.status === 429) warnings.push("github rate-limited (add a GitHub token for more)");
        if (direct.status !== 0 && direct.status !== 403 && direct.status !== 429) {
          const sr = await ghGetAuth(`/search/users?q=${encodeURIComponent(guess)}&per_page=8`, token);
          searches++;
          if (sr.status === 200 && Array.isArray(sr.data?.items)) users.push(...sr.data.items);
          else if (sr.status === 403 || sr.status === 429) warnings.push("github user search rate-limited");
        }
        const rankedUsers = users
          .filter((x) => x?.login && !checkedUsers.has(String(x.login).toLowerCase()))
          .map((x) => ({ u: x, s: nameSim(x.login, guess) }))
          .filter((x) => x.s >= 0.55)
          .sort((a, b) => b.s - a.s)
          .slice(0, 2);
        const doneInGuess = new Set<string>();
        for (const { u, s } of rankedUsers) {
          const login = String(u.login);
          if (doneInGuess.has(login.toLowerCase())) continue;
          doneInGuess.add(login.toLowerCase());
          checkedUsers.add(login.toLowerCase());
          const profRes = await ghGetAuth(`/users/${encodeURIComponent(login)}`, token);
          const full = profRes.status === 200 ? profRes.data : u;
          const baseItems = [
            {
              text: `GitHub user ${login} is a close match for site clue "${guess}" (${Math.round(s * 100)}% similar)`,
              points: Math.round(12 + s * 15),
            },
          ];
          const reposRes = await ghGetAuth(`/users/${encodeURIComponent(login)}/repos?per_page=100&sort=pushed`, token);
          const repos: any[] = Array.isArray(reposRes.data) ? reposRes.data : [];
          if (reposRes.status === 403 || reposRes.status === 429) warnings.push("github rate-limited (add a GitHub token for more)");
          for (const repo of repos) {
            const items = [...profileItems(login, full, baseItems), ...repoMatchItems(repo)];
            const linkedKey = `${login.toLowerCase()}/${String(repo.name || "").toLowerCase()}`;
            if (gh.repos.has(linkedKey)) items.push({ text: `site links directly to github.com/${repo.full_name}`, points: 90 });
            addRepoScore(repo, items);
          }
        }
      }
    }

    // 3) Repo search by domain / site name if still nothing strong.
    if (!strong() && cands.size < 2) {
      const brand = title.split(/[|—–·•:]/)[0].trim();
      const queries = [...new Set([siteHost, brand].filter((q) => q && q.length >= 3))].slice(0, 2);
      for (const q of queries) {
        if (strong()) break;
        const sr = await ghGetAuth(`/search/repositories?q=${encodeURIComponent(q)}&per_page=8`, token);
        if (sr.status === 200 && Array.isArray(sr.data?.items)) {
          for (const repo of sr.data.items) {
            const hpRaw = String(repo.homepage || "").trim();
            const hp = hpRaw ? hostOf(/^https?:\/\//i.test(hpRaw) ? hpRaw : "https://" + hpRaw) : "";
            const hpMatch = Boolean(hp && (hp === siteHost || siteHost.endsWith("." + hp) || hp.endsWith("." + siteHost)));
            const brandL = cleanHandle(brand);
            const nameL = cleanHandle(String(repo.name || ""));
            // Only trust a search hit when the repo homepage matches the site or the repo name is the brand itself.
            if (!hpMatch && !(brandL.length >= 4 && nameL === brandL)) continue;
            const items = repoMatchItems(repo);
            items.push({ text: `GitHub repo search for "${q}" returned it`, points: 10 });
            addRepoScore(repo, items);
          }
        } else if (sr.status === 403 || sr.status === 429) warnings.push("github repo search rate-limited");
      }
    }

    const ranked = [...cands.values()].sort((a, b) => b.score - a.score).slice(0, 8);
    const conf = (score: number) => (score >= 100 ? "high" : score >= 45 ? "medium" : "low");
    const best = ranked[0];
    const hosting: string[] = [];
    const server = res.headers.get("server") || "";
    if (/vercel/i.test(server) || res.headers.get("x-vercel-id")) hosting.push("Vercel");
    if (/github/i.test(server)) hosting.push("GitHub Pages");
    if (/netlify/i.test(server)) hosting.push("Netlify");
    if (/cloudflare/i.test(server)) hosting.push("Cloudflare");
    const generator = meta("generator");
    if (generator) hosting.push(generator.slice(0, 60));

    const out = {
      url: base,
      site_host: siteHost,
      status: res.status,
      title: title || null,
      description: description || null,
      clues: {
        github_links: gh.links.slice(0, 8),
        github_owners: [...gh.owners.values()].slice(0, 8),
        github_repos_linked: [...gh.repos.values()].slice(0, 8).map((r) => `${r.owner}/${r.repo}`),
        authors: [...new Set([author, ogSiteName].filter(Boolean))].slice(0, 4),
        username_guesses: guesses.slice(0, 8).filter((g) => ![...gh.owners.values()].some((o) => o.toLowerCase() === g.toLowerCase())),
        discord_invites: discordCodes.slice(0, 3),
        hosting,
      },
      best: best
        ? {
            repo: best.repo,
            url: best.url,
            confidence: conf(best.score),
            score: Math.round(best.score),
            evidence: best.evidence.slice(0, 5),
            homepage: best.homepage,
            description: best.description,
            language: best.language,
          }
        : null,
      candidates: ranked.map((c) => ({
        repo: c.repo,
        url: c.url,
        confidence: conf(c.score),
        score: Math.round(c.score),
        evidence: c.evidence.slice(0, 4),
        homepage: c.homepage,
        language: c.language,
        stars: c.stars,
        pushed_at: c.pushed_at ? String(c.pushed_at).slice(0, 10) : null,
      })),
      ...(warnings.length ? { warnings: [...new Set(warnings)].slice(0, 3) } : {}),
      note:
        best && conf(best.score) !== "low"
          ? `Best match: ${best.repo}. Report it with its GitHub link and the evidence.`
          : "No strong match. List the top candidates and say what is uncertain. Do not invent a repo.",
    };
    const s = JSON.stringify(out);
    return s.length > 6000 ? s.slice(0, 6000) + "…(truncated)" : s;
  } catch (e: any) {
    return JSON.stringify({ error: e?.message || "find failed", url });
  }
}
