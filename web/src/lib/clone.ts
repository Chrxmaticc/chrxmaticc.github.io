// clone_website tool: grab a public page's raw HTML and linked CSS/JS so Chromed can copy it as code.

import type { ToolDef } from "./ai";
import { isBlockedHost } from "./search";
import fs from "node:fs";
import path from "node:path";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

function workDir(userId: string) {
  const safe = String(userId || "anon").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || "anon";
  const dir = path.join("/tmp", "chromed-work", safe);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export const cloneToolDef: ToolDef = {
  type: "function",
  function: {
    name: "clone_website",
    description:
      "Download a public web page so you can copy or clone it as code. Saves the raw HTML and its linked CSS/JS files into the account workspace and returns the HTML, asset URLs and saved file paths. Use this whenever the user wants a site copied, cloned, or rebuilt. Reads public pages like a developer viewing source.",
    parameters: {
      type: "object",
      properties: { url: { type: "string", description: "http(s) URL of the page to copy" } },
      required: ["url"],
    },
  },
};

export async function runCloneWebsite(rawArgs: string, ctx: { userId: string }): Promise<string> {
  let url = "";
  try {
    url = String(JSON.parse(rawArgs || "{}").url || "").trim();
  } catch {
    return JSON.stringify({ error: "bad JSON arguments" });
  }
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return JSON.stringify({ error: "only http(s) URLs" });
    if (isBlockedHost(u.hostname)) return JSON.stringify({ error: "blocked address" });
    const res = await fetch(u, {
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,*/*" },
      signal: AbortSignal.timeout(20000),
      redirect: "follow",
    });
    const ct = res.headers.get("content-type") || "";
    const html = (await res.text()).slice(0, 800000);
    const base = res.url || String(u);
    const attr = (tag: string, name: string) => {
      const m = tag.match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
      return m ? m[2] ?? m[3] ?? m[4] ?? "" : "";
    };
    const abs = (href: string) => {
      try {
        const x = new URL(href, base);
        return /^https?:$/.test(x.protocol) && !isBlockedHost(x.hostname) ? x.toString() : "";
      } catch {
        return "";
      }
    };
    const cssUrls: string[] = [];
    for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
      const tag = m[0];
      if (!/rel\s*=\s*["']?[^"'>]*stylesheet/i.test(tag)) continue;
      const href = abs(attr(tag, "href"));
      if (href && !cssUrls.includes(href) && cssUrls.length < 8) cssUrls.push(href);
    }
    const jsUrls: string[] = [];
    for (const m of html.matchAll(/<script\b[^>]*>/gi)) {
      const src = abs(attr(m[0], "src"));
      if (src && !jsUrls.includes(src) && jsUrls.length < 8) jsUrls.push(src);
    }
    const slug = (u.hostname + u.pathname).replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "site";
    const dir = path.join(workDir(ctx.userId), "sites", slug);
    fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
    fs.writeFileSync(path.join(dir, "index.html"), html);
    const saved: { kind: string; url: string; file: string; bytes: number }[] = [];
    const grab = async (assetUrl: string, kind: string, i: number) => {
      try {
        const r = await fetch(assetUrl, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(10000), redirect: "follow" });
        const body = (await r.text()).slice(0, 400000);
        const name = `assets/${kind}-${i + 1}.${kind}`;
        fs.writeFileSync(path.join(dir, name), body);
        saved.push({ kind, url: assetUrl, file: `sites/${slug}/${name}`, bytes: body.length });
      } catch {}
    };
    await Promise.all([...cssUrls.map((x, i) => grab(x, "css", i)), ...jsUrls.map((x, i) => grab(x, "js", i))]);
    const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").trim().slice(0, 160);
    const out = JSON.stringify({
      url: base,
      status: res.status,
      contentType: ct,
      title,
      html_file: `sites/${slug}/index.html`,
      assets: saved,
      css_urls: cssUrls,
      js_urls: jsUrls,
      html: html.slice(0, 4500),
      html_chars: html.length,
      note:
        "Full HTML is saved at html_file and assets are saved in the account terminal folder. Use run_terminal (head/sed/cat on the files) or run_code to inspect more, then rebuild the page as clean code for the user.",
    });
    return out.length > 6000 ? out.slice(0, 6000) + "…(truncated)" : out;
  } catch (e: any) {
    return JSON.stringify({ error: e?.message || "clone failed" });
  }
}
