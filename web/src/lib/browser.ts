// Real browser control for bots. Runs on a hosted cloud browser, so it works on Vercel
// without Chromium in the serverless function. Pick the first configured provider:
//   BROWSER_USE_API_KEY  -> Browser Use Cloud v4
//   BROWSERBASE_API_KEY  -> Browserbase Agents
//   HYPERBROWSER_API_KEY -> Hyperbrowser HyperAgent

export type BrowserProvider = "browser-use" | "browserbase" | "hyperbrowser";

export function browserProvider(): BrowserProvider | null {
  if (process.env.BROWSER_USE_API_KEY) return "browser-use";
  if (process.env.BROWSERBASE_API_KEY) return "browserbase";
  if (process.env.HYPERBROWSER_API_KEY) return "hyperbrowser";
  return null;
}

export function browserConfigured(): boolean {
  return browserProvider() !== null;
}

export function browserProviderLabel(p: BrowserProvider): string {
  if (p === "browser-use") return "Browser Use";
  if (p === "browserbase") return "Browserbase";
  return "Hyperbrowser";
}

function keyFor(p: BrowserProvider): string {
  if (p === "browser-use") return process.env.BROWSER_USE_API_KEY || "";
  if (p === "browserbase") return process.env.BROWSERBASE_API_KEY || "";
  return process.env.HYPERBROWSER_API_KEY || "";
}

async function errorText(res: Response): Promise<string> {
  const raw = await res.text().catch(() => "");
  try {
    const d = JSON.parse(raw);
    const detail = d?.detail;
    const msg =
      (typeof detail === "string" ? detail : detail?.message || detail?.error) ||
      d?.message ||
      d?.error ||
      raw;
    return String(msg || `http ${res.status}`).replace(/\s+/g, " ").trim().slice(0, 300);
  } catch {
    return (raw || `http ${res.status}`).replace(/\s+/g, " ").trim().slice(0, 300);
  }
}

export type BrowserStart =
  | { ok: true; provider: BrowserProvider; runId: string; liveUrl?: string }
  | { ok: false; error: string };

export type BrowserState = {
  done: boolean;
  status: string;
  result?: string;
  error?: string;
  liveUrl?: string;
};

function cleanResult(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 1);
  } catch {
    return String(value);
  }
}

/** Start one natural-language browser task. */
export async function startBrowserTask(task: string, providerOverride?: BrowserProvider): Promise<BrowserStart> {
  const provider = providerOverride || browserProvider();
  if (!provider) {
    return {
      ok: false,
      error:
        "browser control is not set up on this server yet. add BROWSER_USE_API_KEY, BROWSERBASE_API_KEY or HYPERBROWSER_API_KEY on Vercel, then redeploy.",
    };
  }
  const key = keyFor(provider);
  if (!key) return { ok: false, error: `no API key for ${browserProviderLabel(provider)}` };
  const clean = String(task || "").replace(/\s+/g, " ").trim().slice(0, 4000);
  if (!clean) return { ok: false, error: "empty browser task" };

  try {
    if (provider === "browser-use") {
      const res = await fetch("https://api.browser-use.com/api/v4/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Browser-Use-API-Key": key },
        body: JSON.stringify({ task: clean }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) return { ok: false, error: `browser use http ${res.status}: ${await errorText(res)}` };
      const d: any = await res.json().catch(() => null);
      const runId = String(d?.id || d?.runId || d?.run_id || "");
      if (!runId) return { ok: false, error: "browser use did not return a run id" };
      return { ok: true, provider, runId };
    }

    if (provider === "browserbase") {
      const res = await fetch("https://api.browserbase.com/v1/agents/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-BB-API-Key": key },
        body: JSON.stringify({ task: clean }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) return { ok: false, error: `browserbase http ${res.status}: ${await errorText(res)}` };
      const d: any = await res.json().catch(() => null);
      const runId = String(d?.runId || d?.id || "");
      if (!runId) return { ok: false, error: "browserbase did not return a run id" };
      return { ok: true, provider, runId };
    }

    const res = await fetch("https://api.hyperbrowser.ai/api/task/hyper-agent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": key },
      body: JSON.stringify({ task: clean, maxSteps: 25 }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) return { ok: false, error: `hyperbrowser http ${res.status}: ${await errorText(res)}` };
    const d: any = await res.json().catch(() => null);
    const runId = String(d?.jobId || d?.id || "");
    if (!runId) return { ok: false, error: "hyperbrowser did not return a job id" };
    return { ok: true, provider, runId, liveUrl: d?.liveUrl ? String(d.liveUrl) : undefined };
  } catch (e: any) {
    return { ok: false, error: e?.name === "TimeoutError" ? "browser provider timed out" : e?.message || "could not start browser task" };
  }
}

/** Check one run once. */
async function checkBrowserTask(provider: BrowserProvider, runId: string): Promise<BrowserState> {
  const key = keyFor(provider);
  if (!key) return { done: true, status: "error", error: `no API key for ${browserProviderLabel(provider)}` };
  try {
    if (provider === "browser-use") {
      const res = await fetch(`https://api.browser-use.com/api/v4/runs/${encodeURIComponent(runId)}`, {
        headers: { "X-Browser-Use-API-Key": key },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) return { done: false, status: "running", error: `browser use http ${res.status}: ${await errorText(res)}` };
      const d: any = await res.json().catch(() => null);
      const status = String(d?.status || "").toLowerCase();
      if (status === "completed") {
        const text = typeof d?.result === "string" ? d.result : d?.result != null ? cleanResult(d.result) : d?.output != null ? cleanResult(d.output) : "";
        return { done: true, status, result: text || "(the browser finished with no text result)" };
      }
      if (status === "failed" || status === "cancelled") {
        return { done: true, status, error: String(d?.error || `browser task ${status}`).slice(0, 500) };
      }
      return { done: false, status: status || "running" };
    }

    if (provider === "browserbase") {
      const res = await fetch(`https://api.browserbase.com/v1/agents/runs/${encodeURIComponent(runId)}`, {
        headers: { "X-BB-API-Key": key },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) return { done: false, status: "running", error: `browserbase http ${res.status}: ${await errorText(res)}` };
      const d: any = await res.json().catch(() => null);
      const status = String(d?.status || "").toUpperCase();
      if (status === "COMPLETED") {
        const text = cleanResult(d?.result);
        return { done: true, status: status.toLowerCase(), result: text && text !== "null" ? text : "(the browser finished with no text result)" };
      }
      if (status === "FAILED" || status === "STOPPED" || status === "TIMED_OUT") {
        return { done: true, status: status.toLowerCase(), error: String(d?.cause?.message || d?.cause?.code || `browser task ${status.toLowerCase()}`).slice(0, 500) };
      }
      if (status === "PAUSED") {
        return { done: true, status: "paused", error: "the browser agent paused and needs input. try a more specific task without extra approval steps." };
      }
      return { done: false, status: status ? status.toLowerCase() : "running" };
    }

    const res = await fetch(`https://api.hyperbrowser.ai/api/task/hyper-agent/${encodeURIComponent(runId)}`, {
      headers: { "x-api-key": key },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return { done: false, status: "running", error: `hyperbrowser http ${res.status}: ${await errorText(res)}` };
    const d: any = await res.json().catch(() => null);
    const status = String(d?.status || "").toLowerCase();
    const liveUrl = d?.liveUrl ? String(d.liveUrl) : undefined;
    if (status === "completed") {
      const text = cleanResult(d?.data?.finalResult ?? d?.data?.result ?? d?.data?.output ?? d?.result);
      return { done: true, status, result: text || "(the browser finished with no text result)", liveUrl };
    }
    if (status === "failed" || status === "stopped") {
      return { done: true, status, error: String(d?.error || d?.data?.error || `browser task ${status}`).slice(0, 500), liveUrl };
    }
    return { done: false, status: status || "running", liveUrl };
  } catch (e: any) {
    return { done: false, status: "running", error: e?.name === "TimeoutError" ? "status check timed out" : e?.message || "status check failed" };
  }
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal?.aborted) return resolve();
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        resolve();
      },
      { once: true }
    );
  });
}

/** Poll a run for up to waitMs. Returns done:false while it is still working. */
export async function waitForBrowserTask(
  provider: BrowserProvider,
  runId: string,
  waitMs: number,
  signal?: AbortSignal
): Promise<BrowserState> {
  const wait = Math.max(4000, Math.min(150000, Number(waitMs) || 60000));
  const deadline = Date.now() + wait;
  let last: BrowserState = { done: false, status: "starting" };
  let netErrors = 0;
  for (;;) {
    if (signal?.aborted) return { done: true, status: "stopped", error: "stopped by user" };
    last = await checkBrowserTask(provider, runId);
    if (last.done) return last;
    // A real status check error is kept on "last.error", but transient network errors are retried.
    if (last.error) netErrors += 1;
    else {
      netErrors = 0;
      last.error = undefined;
    }
    if (netErrors >= 4) return { done: true, status: "error", error: last.error || "could not reach the browser provider" };
    const left = deadline - Date.now();
    if (left <= 1500) {
      const out: BrowserState = { done: false, status: last.status || "running" };
      if (last.liveUrl) out.liveUrl = last.liveUrl;
      return out;
    }
    await sleep(Math.min(3000, left), signal);
  }
}

export function parseBrowserRunId(value: string): { provider: BrowserProvider; runId: string } | null {
  const raw = String(value || "").trim();
  const at = raw.indexOf(":");
  if (at <= 0) return null;
  const provider = raw.slice(0, at) as BrowserProvider;
  const runId = raw.slice(at + 1).trim();
  if (!runId || (provider !== "browser-use" && provider !== "browserbase" && provider !== "hyperbrowser")) return null;
  return { provider, runId };
}
