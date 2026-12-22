// Web search + page fetch, no API key needed.
// Search: DuckDuckGo first (HTML endpoint, lite endpoint, instant-answer API).
// DuckDuckGo often blocks server IPs with a 403 or a bot-challenge page, so when it
// fails the search falls back to Bing (RSS, then HTML). Fetch: strips HTML to text.

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const PAGE_HEADERS = {
  "user-agent": UA,
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.9",
};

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

/** Turn redirect links (DuckDuckGo /l/?uddg=, Bing /ck/a?u=a1...) into the real URL. */
function cleanUrl(url: string) {
  try {
    const abs = url.startsWith("//") ? "https:" + url : url;
    const u = new URL(abs);
    if (/(^|\.)duckduckgo\.com$/i.test(u.hostname) && u.pathname.startsWith("/l/")) {
      const target = u.searchParams.get("uddg");
      if (target) return target;
    }
    if (/(^|\.)bing\.com$/i.test(u.hostname) && u.pathname.startsWith("/ck/a")) {
      const v = u.searchParams.get("u") || "";
      if (v.startsWith("a1")) {
        const b64 = v.slice(2).replace(/-/g, "+").replace(/_/g, "/");
        const dec = Buffer.from(b64 + "=".repeat((4 - (b64.length % 4)) % 4), "base64").toString("utf8");
        if (/^https?:\/\//i.test(dec)) return dec;
      }
    }
  } catch {}
  return url;
}

interface SearchHit {
  title: string;
  url: string;
  snippet: string;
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

/** DuckDuckGo Instant Answer JSON API (abstracts and related topics). */
function parseDdgApi(json: any, max: number): SearchHit[] {
  const out: SearchHit[] = [];
  const add = (title: string, url: string, snippet: string) => {
    if (out.length < max && title && /^https?:\/\//i.test(url) && !out.some((x) => x.url === url)) {
      out.push({ title: title.slice(0, 160), url, snippet: snippet.slice(0, 300) });
    }
  };
  if (json?.AbstractText) {
    add(String(json.Heading || json.AbstractSource || "answer"), String(json.AbstractURL || ""), String(json.AbstractText));
  }
  for (const r of Array.isArray(json?.Results) ? json.Results : []) {
    add(decode(String(r?.Text || "")), String(r?.FirstURL || ""), decode(String(r?.Text || "")));
  }
  const walk = (arr: any[]) => {
    for (const t of arr) {
      if (out.length >= max) return;
      if (Array.isArray(t?.Topics)) walk(t.Topics);
      else if (t?.FirstURL) add(decode(String(t.Text || "")), String(t.FirstURL), decode(String(t.Text || "")));
    }
  };
  walk(Array.isArray(json?.RelatedTopics) ? json.RelatedTopics : []);
  return out;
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

export async function webSearch(query: string, max = 6) {
  const q = String(query || "").trim();
  if (!q) return { query: q, results: [] as SearchHit[], error: "empty query" };
  const fails: string[] = [];
  const enc = encodeURIComponent(q);
  const tries: { name: string; url: string; parse: (body: string, n: number) => SearchHit[]; headers?: Record<string, string> }[] = [
    { name: "duckduckgo", url: `https://html.duckduckgo.com/html/?q=${enc}`, parse: parseHtml },
    { name: "duckduckgo lite", url: `https://lite.duckduckgo.com/lite/?q=${enc}`, parse: parseLite },
    { name: "bing", url: `https://www.bing.com/search?format=rss&q=${enc}&count=10`, parse: parseBingRss },
    { name: "bing web", url: `https://www.bing.com/search?q=${enc}&count=10`, parse: parseBingHtml },
    {
      name: "duckduckgo instant answer",
      url: `https://api.duckduckgo.com/?q=${enc}&format=json&no_html=1&skip_disambig=1`,
      parse: (b, n) => parseDdgApi(JSON.parse(b), n),
      headers: { "user-agent": UA, accept: "application/json" },
    },
  ];
  for (const t of tries) {
    try {
      const res = await fetch(t.url, { headers: t.headers || PAGE_HEADERS, signal: AbortSignal.timeout(9000) });
      if (!res.ok) {
        fails.push(`${t.name} http ${res.status}`);
        continue;
      }
      const body = await res.text();
      const results = t.parse(body, max).slice(0, max);
      if (results.length) return { query: q, results, source: t.name };
      fails.push(`${t.name} ${/captcha|challenge|bots use|anomaly/i.test(body) ? "bot challenge" : "no results"}`);
    } catch (e: any) {
      fails.push(`${t.name} ${e?.name === "TimeoutError" ? "timeout" : e?.message || "failed"}`);
    }
  }
  return { query: q, results: [] as SearchHit[], error: `no results (${fails.join(", ")})` };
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

export async function fetchUrl(url: string) {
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
    if (ct.includes("json")) text = JSON.stringify(JSON.parse(raw), null, 1);
    else if (ct.includes("html")) text = htmlToText(raw);
    else text = raw;
    return { url: res.url || url, status: res.status, contentType: ct, text: text.slice(0, 8000), truncated: text.length > 8000 };
  } catch (e: any) {
    return { url, error: e?.message || "fetch failed" };
  }
}
