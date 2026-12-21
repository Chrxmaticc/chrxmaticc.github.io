// Small fixes for model gateway calls: valid JSON tool arguments, clearer upstream
// errors, and a plain-text fallback when a request with tool data gets rejected.

import type { ChatMsg, ToolCall } from "./ai";

/** Make one tool call safe to send back in chat history (arguments must be a JSON object string). */
export function fixToolCall(tc: any): ToolCall {
  const raw = tc?.function?.arguments;
  let args = "{}";
  if (raw && typeof raw === "object") {
    args = JSON.stringify(raw);
  } else if (typeof raw === "string" && raw.trim()) {
    const t = raw.trim();
    try {
      const o = JSON.parse(t);
      if (o && typeof o === "object") args = JSON.stringify(o);
    } catch {
      // Repair a truncated or noisy JSON object: keep the largest {...} block that parses.
      const first = t.indexOf("{");
      const last = t.lastIndexOf("}");
      if (first >= 0 && last > first) {
        try {
          const o = JSON.parse(t.slice(first, last + 1));
          if (o && typeof o === "object") args = JSON.stringify(o);
        } catch {}
      }
    }
  }
  return {
    id: String(tc?.id || `call_${Math.random().toString(36).slice(2, 10)}`),
    type: "function",
    function: { name: String(tc?.function?.name || "").trim(), arguments: args },
  };
}

/** True when a free Kilo model only accepts tool calls (no temperature / max_tokens support). */
export function isToolOnlyModel(m: any): boolean {
  const p = m?.supported_parameters;
  if (!Array.isArray(p)) return false;
  return p.includes("tools") && !p.includes("temperature") && !p.includes("max_tokens") && !p.includes("max_completion_tokens");
}

/** Split free Kilo models into chat models and tool-only models, chat models first. */
export function orderFreeModels(free: any[]): { ids: string[]; toolOnly: string[] } {
  const normal = free.filter((m) => !isToolOnlyModel(m));
  const special = free.filter((m) => isToolOnlyModel(m));
  const id = (m: any) => m.id || m.canonical_slug;
  return { ids: [...normal, ...special].map(id).filter(Boolean), toolOnly: special.map(id).filter(Boolean) };
}

/** True when a request carries tool definitions or tool history. */
export function hasToolData(tools: unknown, messages: ChatMsg[]): boolean {
  return Boolean((tools as unknown[])?.length) || messages.some((m) => m.role === "tool" || (m.role === "assistant" && Boolean(m.tool_calls?.length)));
}

/** Readable error text: pull the real upstream message out of Kilo's "Provider returned error" wrapper. */
export function httpErrText(name: string, status: number, body: string): string {
  let msg = body || "";
  try {
    const j = JSON.parse(body);
    const raw = j?.error?.metadata?.raw;
    if (typeof raw === "string" && raw) {
      try {
        const r = JSON.parse(raw);
        msg = r?.error?.message || r?.message || raw;
      } catch {
        msg = raw;
      }
    } else if (j?.error?.message) {
      msg = j.error.message;
    }
  } catch {}
  return `${name} http ${status} ${String(msg).replace(/\s+/g, " ").slice(0, 260)}`;
}

/** Keyed fallback providers (Groq, Gemini, OpenRouter, Navy, OpenAI) for one chain row. */
export interface RowProviders {
  openrouter?: string;
  groq?: string;
  gemini?: string;
  navy?: string;
  openai?: string;
}

export function keyedEndpoints(
  row: RowProviders,
  allow: (p: string) => boolean
): { name: string; url: string; key?: string; model: string; headers?: Record<string, string> }[] {
  const eps: { name: string; url: string; key?: string; model: string; headers?: Record<string, string> }[] = [];
  const env = (k: string) => (process.env[k] || "").trim();
  const add = (prov: string, model: string | undefined, url: string, keyName: string, headers?: Record<string, string>) => {
    const key = env(keyName);
    if (model && key && allow(prov)) eps.push({ name: `${prov}:${model}`, url, key, model, ...(headers ? { headers } : {}) });
  };
  add("openrouter", row.openrouter, "https://openrouter.ai/api/v1/chat/completions", "OPENROUTER_API_KEY", {
    "HTTP-Referer": process.env.APP_URL || "https://localhost",
    "X-Title": "Chromed",
  });
  add("groq", row.groq, "https://api.groq.com/openai/v1/chat/completions", "GROQ_API_KEY");
  add("gemini", row.gemini, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", "GEMINI_API_KEY");
  add("navy", row.navy, "https://api.navy/v1/chat/completions", "NAVY_API_KEY");
  add("openai", row.openai, "https://api.openai.com/v1/chat/completions", "OPENAI_API_KEY");
  return eps;
}

/** Keep a tool result under the size limit without breaking JSON (long file contents stay valid JSON). */
export function clipToolOut(out: unknown, max = 6000, maxContent = 12000): string {
  const s = typeof out === "string" ? out : JSON.stringify(out);
  if (s.length <= max) return s;
  try {
    const d = JSON.parse(s);
    if (d && typeof d === "object" && typeof d.content === "string") {
      if (s.length <= maxContent) return s;
      const base = JSON.stringify({ ...d, content: "", truncated: true });
      const room = Math.max(500, maxContent - base.length - 90);
      const cut = d.content.slice(0, room).replace(/\n+$/, "");
      return JSON.stringify({ ...d, content: cut, truncated: true, note: `showed ${cut.length} of ${d.content.length} chars` });
    }
  } catch {}
  return s.slice(0, max) + "…(truncated)";
}

/** Markdown reply that shows a file the bot read, used when the model gives no final words. */
export function fileReply(files: { path: string; content: string }[], max = 12000): string {
  const f = files[files.length - 1];
  if (!f || !f.content.trim()) return "";
  const ext = (f.path.split(".").pop() || "").toLowerCase();
  const lang = ext === "js" || ext === "mjs" ? "js" : ext === "ts" || ext === "tsx" ? "ts" : ["html", "css", "json", "py", "md"].includes(ext) ? ext : "";
  const body = f.content.length > max ? `${f.content.slice(0, max)}\n… (cut at ${max} of ${f.content.length} chars, ask for the rest)` : f.content;
  return `here's ${f.path || "the file"}:\n\n\`\`\`${lang}\n${body.replace(/\n+$/, "")}\n\`\`\``;
}

/** Text-only version of a conversation: drops tool_calls and turns tool results into notes. */
export function toPlainMessages(messages: ChatMsg[]): ChatMsg[] {
  const out: ChatMsg[] = [];
  let lastTool = "";
  const flushTool = () => {
    if (lastTool) {
      out.push({ role: "user", content: `system note (real data): tool results:${lastTool}` });
      lastTool = "";
    }
  };
  for (const m of messages) {
    if (m.role === "tool") {
      lastTool += `\n[${m.tool_call_id}] ${String(m.content || "").slice(0, 1500)}`;
      continue;
    }
    if (m.role === "assistant" && m.tool_calls?.length) {
      const calls = m.tool_calls.map((c) => `${c.function?.name}(${String(c.function?.arguments || "").slice(0, 300)})`).join(", ");
      const text = [m.content || "", `(called tools: ${calls})`].filter(Boolean).join("\n");
      out.push({ role: "assistant", content: text });
      continue;
    }
    flushTool();
    out.push(m);
  }
  flushTool();
  return out;
}
