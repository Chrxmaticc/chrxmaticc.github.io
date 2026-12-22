// Web search + page fetch, no API key needed.
// Search: Google first (Programmable Search JSON API when GOOGLE_API_KEY + GOOGLE_CSE_ID are set,
// then the plain google.com results page), then DuckDuckGo (HTML, lite), Bing (RSS, HTML),
// SearXNG (searxng.world HTML) and a keyless music lookup (iTunes Search API, then Deezer).
// DuckDuckGo's instant-answer API is NOT used: it only returns Wikipedia abstracts, so the bot
// answered "who is X" from Wikipedia instead of real web results.
// Wikipedia hits are moved to the end of the list so real answers come first.
// Hits that match no query word are dropped (some engines return junk on server IPs).
// Checked from the server: DuckDuckGo, Bing, SearXNG (searxng.world), iTunes and Deezer answer
// without a key; the chain stops at the first engine that gives real results.
// If every engine fails, webSearch returns an error that says the search failed (not that the
// thing does not exist), so the bot does not tell the user a real song or album is fake.
// Fetch: strips HTML to text.

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const PAGE_HEADERS = {
  "user-agent": UA,
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.9",
};

const BLOCK_RE = /captcha|challenge|bots use|anomaly|enablejs|unusual traffic|verifying your browser/i;

function decode(s: string) {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      try {
        return String.fromCodePoint(parseInt(h, 16));
      } catch {
        return "";
      }
    })
    .replace(/&#(\d+);/g, (_, d) => {
      try {
        return String.fromCodePoint(Number(d));
      } catch {
        return "";
      }
    })
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x2F;|&#47;/g, "/")
    .replace(/\s+/g, " ")
    .trim();
}

function htmlToText(html: string) {
  return decode(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<\/(p|div|li|h\d|tr|br)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
  ).replace(/(\n\s*){2,}/g, "\n\n");
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** Turn redirect links (DuckDuckGo /l/?uddg=, Bing /ck/a?u=a1..., Google /url?q=) into the real URL. */
function cleanUrl(url: string) {
  let out = url;
  try {
    let abs = url.startsWith("//") ? "https:" + url : url;
    if (abs.startsWith("/url?q=")) abs = decodeURIComponent(abs.slice(7).split("&")[0]);
    out = abs;
    const u = new URL(abs);
    if (/(^|\.)google\.[a-z.]+$/i.test(u.hostname) && u.pathname === "/url") {
      const q = u.searchParams.get("q");
      if (q && /^https?:\/\//i.test(q)) out = q;
    }
    if (/(^|\.)duckduckgo\.com$/i.test(u.hostname) && u.pathname.startsWith("/l/")) {
      const target = u.searchParams.get("uddg");
      if (target) out = target;
    }
    if (/(^|\.)bing\.com$/i.test(u.hostname) && u.pathname.startsWith("/ck/a")) {
      const v = u.searchParams.get("u") || "";
      if (v.startsWith("a1")) {
        const b64 = v.slice(2).replace(/-/g, "+").replace(/_/g, "/");
        const dec = Buffer.from(b64 + "=".repeat((4 - (b64.length % 4)) % 4), "base64").toString("utf8");
        if (/^https?:\/\//i.test(dec)) out = dec;
      }
    }
  } catch {}
  return out;
}

interface SearchHit {
  title: string;
  url: string;
  snippet: string;
}

/** True for Wikipedia / wiki mirror links. They go to the end of the result list. */
function isWiki(url: string) {
  return /(^|\.)(wikipedia\.org|wikiwand\.com|fandom\.com)$/i.test(hostOf(url));
}

const STOP = new Set(
  "a an the of in on at to for and or but is are was were be been it its this that these those with from by as about into what who whom whose when where why how which do does did can could should would will i you he she they we me my your his her their our not no yes so if then than too very just please hey hi song songs".split(" ")
);

/** Important words in the query, used to drop junk results that do not match the query at all. */
function queryTerms(q: string): string[] {
  return [...new Set(q.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)))];
}

/** How many query words a hit contains (title, snippet and url). */
function relevance(hit: SearchHit, terms: string[]): number {
  const hay = `${hit.title} ${hit.snippet} ${hit.url}`.toLowerCase();
  return terms.filter((t) => hay.includes(t)).length;
}

/** Remove duplicate links, drop hits that match no query word, sort by relevance, and move Wikipedia to the end. */
function rank(raw: SearchHit[], q: string, max = 20): SearchHit[] {
  const terms = queryTerms(q);
  const seen = new Set<string>();
  const main: { hit: SearchHit; rel: number }[] = [];
  const wiki: { hit: SearchHit; rel: number }[] = [];
  for (const r of raw) {
    if (!r.url || seen.has(r.url)) continue;
    seen.add(r.url);
    const rel = terms.length ? relevance(r, terms) : 1;
    if (terms.length && rel === 0) continue;
    if (isWiki(r.url)) {
      if (wiki.length < 1) wiki.push({ hit: r, rel });
    } else main.push({ hit: r, rel });
  }
  main.sort((a, b) => b.rel - a.rel);
  return [...main, ...wiki].map((x) => x.hit).slice(0, max);
}

/** Google Programmable Search JSON API (needs GOOGLE_API_KEY and GOOGLE_CSE_ID). */
function parseGoogleCse(json: any, max: number): SearchHit[] {
  const out: SearchHit[] = [];
  const items = Array.isArray(json?.items) ? json.items : [];
  for (const it of items) {
    const url = String(it?.link || "");
    const title = decode(String(it?.title || ""));
    if (title && /^https?:\/\//i.test(url)) {
      out.push({ title: title.slice(0, 160), url, snippet: decode(String(it?.snippet || "")).slice(0, 300) });
    }
    if (out.length >= max) break;
  }
  return out;
}

/** Google web results page (basic HTML). Returns [] when Google asks for JavaScript or a captcha. */
function parseGoogleHtml(html: string, max: number): SearchHit[] {
  const out: SearchHit[] = [];
  const re = /<a[^>]+href="([^"]+)"[^>]*>[\s\S]{0,300}?<h3[^>]*>([\s\S]*?)<\/h3>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < max) {
    const url = cleanUrl(decode(m[1]));
    const title = decode(m[2]);
    if (!title || !/^https?:\/\//i.test(url)) continue;
    if (/(^|\.)google\.[a-z.]+$/i.test(hostOf(url))) continue;
    if (out.some((x) => x.url === url)) continue;
    const after = html.slice(m.index + m[0].length, m.index + m[0].length + 1500);
    const sn = after.match(/class="[^"]*(?:VwiC3b|IsZvec|st)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span)>/);
    out.push({ title: title.slice(0, 160), url, snippet: sn ? decode(sn[1]).slice(0, 300) : "" });
  }
  return out;
}

/** DuckDuckGo HTML endpoint. */
function parseHtml(html: string, max: number): SearchHit[] {
  const results: SearchHit[] = [];
  const head = /<a[^>]+class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  const heads: { url: string; title: string; at: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = head.exec(html))) heads.push({ url: cleanUrl(decode(m[1])), title: decode(m[2]), at: m.index + m[0].length });
  for (let i = 0; i < heads.length && results.length < max; i++) {
    const end = i + 1 < heads.length ? heads[i + 1].at : html.length;
    const next = html.slice(heads[i].at, end);
    const sn = next.match(/class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|td|div)>/);
    const h = heads[i];
    if (h.title && /^https?:\/\//i.test(h.url)) {
      results.push({ title: h.title, url: h.url, snippet: sn ? decode(sn[1]).slice(0, 300) : "" });
    }
  }
  return results;
}

/** DuckDuckGo lite endpoint. */
function parseLite(html: string, max: number): SearchHit[] {
  const results: SearchHit[] = [];
  const link = /<a[^>]+class="[^"]*result-link[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  const links: { url: string; title: string; at: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = link.exec(html))) links.push({ url: cleanUrl(decode(m[1])), title: decode(m[2]), at: m.index + m[0].length });
  for (let i = 0; i < links.length && results.length < max; i++) {
    const end = i + 1 < links.length ? links[i + 1].at : html.length;
    const next = html.slice(links[i].at, end);
    const sn = next.match(/class="[^"]*result-snippet[^"]*"[^>]*>([\s\S]*?)<\/td>/);
    const l = links[i];
    if (l.title && /^https?:\/\//i.test(l.url)) {
      results.push({ title: l.title, url: l.url, snippet: sn ? decode(sn[1]).slice(0, 300) : "" });
    }
  }
  return results;
}

/** Bing RSS results (clean links, rarely blocked). */
function parseBingRss(xml: string, max: number): SearchHit[] {
  const out: SearchHit[] = [];
  const re = /<item>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) && out.length < max) {
    const b = m[1];
    const pick = (tag: string) => {
      const t = b.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return t ? decode(t[1]) : "";
    };
    const title = pick("title");
    const url = pick("link");
    if (title && /^https?:\/\//i.test(url) && !out.some((x) => x.url === url)) {
      out.push({ title: title.slice(0, 160), url, snippet: pick("description").slice(0, 300) });
    }
  }
  return out;
}

/** Bing HTML results. */
function parseBingHtml(html: string, max: number): SearchHit[] {
  const out: SearchHit[] = [];
  const blocks = html.split(/<li class="b_algo"/i).slice(1);
  for (const b of blocks) {
    if (out.length >= max) break;
    const a = b.match(/<h2[^>]*>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    const url = cleanUrl(decode(a[1]));
    const title = decode(a[2]);
    const sn = b.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    if (title && /^https?:\/\//i.test(url) && !out.some((x) => x.url === url)) {
      out.push({ title: title.slice(0, 160), url, snippet: sn ? decode(sn[1]).slice(0, 300) : "" });
    }
  }
  return out;
}

/** SearXNG public instance HTML results (searxng.world). <article class="result ..."> blocks. */
function parseSearxng(html: string, max: number): SearchHit[] {
  const out: SearchHit[] = [];
  const blocks = html.split(/<article class="result/i).slice(1);
  for (const b of blocks) {
    if (out.length >= max) break;
    const a = b.match(/<h3[^>]*>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    const url = a[1].replace(/&amp;/g, "&");
    const title = decode(a[2]);
    if (!title || !/^https?:\/\//i.test(url) || out.some((x) => x.url === url)) continue;
    const sn = b.match(/<p[^>]*class="[^"]*(?:result__snippet|content)[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
    out.push({ title: title.slice(0, 160), url, snippet: sn ? decode(sn[1]).slice(0, 300) : "" });
  }
  return out;
}

/** Apple iTunes Search API (free, no key). Best for songs, albums and artists: gives song, artist and album. */
function parseItunes(json: any, max: number): SearchHit[] {
  const out: SearchHit[] = [];
  for (const it of Array.isArray(json?.results) ? json.results : []) {
    const song = String(it?.trackName || it?.collectionName || "");
    const artist = String(it?.artistName || "");
    const album = String(it?.collectionName || "");
    const url = String(it?.trackViewUrl || it?.collectionViewUrl || "");
    if (!song || !/^https?:\/\//i.test(url)) continue;
    const title = (album && album !== song ? `${song} - ${artist} (album: ${album})` : `${song} - ${artist}`).trim();
    const bits = [
      artist ? `Artist: ${artist}` : "",
      album ? `Album: ${album}` : "",
      it?.primaryGenreName ? `Genre: ${it.primaryGenreName}` : "",
      it?.releaseDate ? `Released: ${String(it.releaseDate).slice(0, 10)}` : "",
    ].filter(Boolean);
    out.push({ title: title.slice(0, 160), url, snippet: `${bits.join(". ")}.` });
    if (out.length >= max) break;
  }
  return out;
}

/** Deezer public search API (free, no key). Second music lookup: song, artist and album. */
function parseDeezer(json: any, max: number): SearchHit[] {
  const out: SearchHit[] = [];
  for (const it of Array.isArray(json?.data) ? json.data : []) {
    const song = String(it?.title || "");
    const artist = String(it?.artist?.name || "");
    const album = String(it?.album?.title || "");
    const url = String(it?.link || "");
    if (!song || !/^https?:\/\//i.test(url)) continue;
    const title = `${song} - ${artist}${album ? ` (album: ${album})` : ""}`.trim();
    const snippet = `${artist ? `Artist: ${artist}. ` : ""}${album ? `Album: ${album}. ` : ""}Found on Deezer.`.trim();
    out.push({ title: title.slice(0, 160), url, snippet });
    if (out.length >= max) break;
  }
  return out;
}

export async function webSearch(query: string, max = 6) {
  const q = String(query || "").trim();
  if (!q) return { query: q, results: [] as SearchHit[], error: "empty query" };
  const fails: string[] = [];
  const enc = encodeURIComponent(q);
  const googleKey = process.env.GOOGLE_API_KEY || process.env.GOOGLE_SEARCH_API_KEY || "";
  const googleCx = process.env.GOOGLE_CSE_ID || process.env.GOOGLE_SEARCH_ENGINE_ID || "";
  const tries: { name: string; url: string; parse: (body: string, n: number) => SearchHit[]; headers?: Record<string, string> }[] = [];
  if (googleKey && googleCx) {
    tries.push({
      name: "google",
      url: `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(googleKey)}&cx=${encodeURIComponent(googleCx)}&q=${enc}&num=${Math.min(10, Math.max(max, 6))}`,
      parse: (b, n) => parseGoogleCse(JSON.parse(b), n),
      headers: { "user-agent": UA, accept: "application/json" },
    });
  }
  const jsonHeaders = { "user-agent": UA, accept: "application/json" };
  tries.push(
    { name: "google web", url: `https://www.google.com/search?q=${enc}&num=10&hl=en&gbv=1`, parse: parseGoogleHtml },
    { name: "duckduckgo", url: `https://html.duckduckgo.com/html/?q=${enc}`, parse: parseHtml },
    { name: "duckduckgo lite", url: `https://lite.duckduckgo.com/lite/?q=${enc}`, parse: parseLite },
    { name: "bing", url: `https://www.bing.com/search?format=rss&q=${enc}&count=10`, parse: parseBingRss },
    { name: "bing web", url: `https://www.bing.com/search?q=${enc}&count=10`, parse: parseBingHtml },
    { name: "searxng", url: `https://searxng.world/search?q=${enc}&language=en`, parse: parseSearxng },
    { name: "searxng 2", url: `https://searx.namejeff.xyz/search?q=${enc}`, parse: parseSearxng },
    { name: "itunes", url: `https://itunes.apple.com/search?term=${enc}&limit=10&media=music`, parse: (b, n) => parseItunes(JSON.parse(b), n), headers: jsonHeaders },
    { name: "deezer", url: `https://api.deezer.com/search?q=${enc}&limit=10`, parse: (b, n) => parseDeezer(JSON.parse(b), n), headers: jsonHeaders }
  );
  // Stop trying engines after 20 seconds so the tool call does not hang the chat.
  const stopAt = Date.now() + 20000;
  for (const t of tries) {
    const left = stopAt - Date.now();
    if (left < 1200) {
      fails.push(`${t.name} skipped (time limit)`);
      continue;
    }
    try {
      const res = await fetch(t.url, { headers: t.headers || PAGE_HEADERS, signal: AbortSignal.timeout(Math.min(9000, left)) });
      if (!res.ok) {
        fails.push(`${t.name} http ${res.status}`);
        continue;
      }
      const body = await res.text();
      let results: SearchHit[] = [];
      try {
        results = rank(t.parse(body, Math.max(max, 10)), q, max);
      } catch {
        results = [];
      }
      if (results.length) return { query: q, results, source: t.name };
      fails.push(`${t.name} ${BLOCK_RE.test(body) ? "blocked" : "no results"}`);
    } catch (e: any) {
      fails.push(`${t.name} ${e?.name === "TimeoutError" ? "timeout" : e?.message || "failed"}`);
    }
  }
  return {
    query: q,
    results: [] as SearchHit[],
    error: `web search failed: no engine gave results (${fails.join(", ")})`,
    note: "This is a search failure, NOT proof that the song, album, artist, person or thing does not exist. Tell the user web search is down right now, and never say the thing does not exist.",
  };
}

/** True for localhost and private network hosts, so tools do not call inside the server. */
export function isBlockedHost(hostname: string) {
  const host = hostname.toLowerCase();
  return (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "[::1]" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
  );
}

export async function fetchUrl(url: string, maxChars = 8000) {
  const limit = Math.min(30000, Math.max(500, Math.floor(Number(maxChars) || 8000)));
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return { url, error: "only http(s) URLs" };
    // Block obvious internal addresses.
    const host = u.hostname.toLowerCase();
    if (isBlockedHost(host)) {
      return { url, error: "blocked address" };
    }
    const res = await fetch(u, {
      headers: { ...PAGE_HEADERS, accept: "text/html,application/json,text/plain,*/*" },
      signal: AbortSignal.timeout(15000),
      redirect: "follow",
    });
    const ct = res.headers.get("content-type") || "";
    const raw = await res.text();
    let text: string;
    if (ct.includes("json")) {
      try {
        text = JSON.stringify(JSON.parse(raw), null, 1);
      } catch {
        text = raw;
      }
    } else if (ct.includes("html")) text = htmlToText(raw);
    else text = raw;
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw);
    const title = ct.includes("html") && titleMatch ? decode(titleMatch[1]).slice(0, 160) : "";
    return {
      url: res.url || url,
      status: res.status,
      contentType: ct,
      ...(title ? { title } : {}),
      text: text.slice(0, limit),
      truncated: text.length > limit,
    };
  } catch (e: any) {
    return { url, error: e?.message || "fetch failed" };
  }
}
