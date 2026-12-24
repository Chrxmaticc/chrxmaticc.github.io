// Model gateway. Order: Kilo free models → OpenRouter → Groq → Navy → OpenAI.
// Streams reasoning + text and repairs text-form tool calls.

import { orderFreeModels, hasToolData, httpErrText, toPlainMessages, keyedEndpoints } from "./aifix";

export type ChatMsg =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface ToolDef {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface ChatResult {
  content: string;
  tool_calls: ToolCall[];
  model: string;
  provider: string;
  /** The model's visible thinking, when the provider sends it. */
  reasoning?: string;
}

export interface StreamCallbacks {
  onReasoning?: (delta: string) => void;
  onContent?: (delta: string) => void;
  /** Called when a provider fails mid-stream and a fresh attempt starts, so the UI can clear partial text. */
  onReset?: () => void;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const KILO_URL = "https://api.kilo.ai/api/gateway/chat/completions";
const KILO_MODELS_URL = "https://kilo.ai/api/gateway/models";
const KILO_FALLBACK = ["kilo-auto/free", "nvidia/nemotron-3.5-super-vl:free"];

type KiloCache = { ids: string[]; at: number; toolOnly?: string[] };
const g = globalThis as unknown as { __kilo?: KiloCache };
const kiloCache: KiloCache = (g.__kilo ||= { ids: KILO_FALLBACK, at: 0 });

async function kiloModels(): Promise<string[]> {
  if (Date.now() - kiloCache.at < 30 * 60 * 1000 && kiloCache.ids.length && kiloCache.at) return kiloCache.ids;
  try {
    const res = await fetch(KILO_MODELS_URL, {
      headers: { accept: "application/json", origin: "https://api.kilo.ai", referer: "https://api.kilo.ai/", "user-agent": UA },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const json: any = await res.json();
      const list: any[] = Array.isArray(json) ? json : json.data || json.models || [];
      const free = list
        .filter((m) => m?.isFree === true && (!m.supported_parameters || m.supported_parameters.includes("tools")))
        .sort((a, b) => (a.preferredIndex ?? 99) - (b.preferredIndex ?? 99));
      const pick = orderFreeModels(free);
      // Fast tool-call models first.
      const first = ["reflection/beam-contributor", "kilo-auto/free", "openrouter/free"];
      pick.ids.sort((a, b) => (first.indexOf(a) + 1 || 99) - (first.indexOf(b) + 1 || 99));
      if (pick.ids.length) {
        kiloCache.ids = [...new Set([...pick.ids.slice(0, 4), ...KILO_FALLBACK])];
        kiloCache.toolOnly = pick.toolOnly;
        kiloCache.at = Date.now();
      }
    }
  } catch {
    kiloCache.at = Date.now();
  }
  return kiloCache.ids;
}

/* ── thinking + text-form tool call cleanup ─────────────── */

const THINK_OPEN = /^<\s*think\s*>/i;
const THINK_CLOSE = /^<\s*\/\s*think\s*>/i;
const CALL_OPEN = /^<\s*(tool[_\s-]?call|function[_\s-]?call|tool[_\s-]+arg|tool[_\s-]+args|arg)\b[^>]*>/i;
const CALL_CLOSE = /^<\s*\/\s*(tool[_\s-]?call|function[_\s-]?call|tool[_\s-]+arg|tool[_\s-]+args|arg)\s*>/i;
const ANY_CALL_CLOSE = /<\s*\/\s*(tool[_\s-]?call|function[_\s-]?call|tool[_\s-]+arg|tool[_\s-]+args|arg)\s*>/i;
const THINK_CLOSE_ANY = /<\s*\/\s*think\s*>/i;
// Nemotron / NVIDIA text tool calls: <|tool_call:start|>name="x" <parameter=key>value</parameter> <|tool_call:end|>
const NC_OPEN = /^<\|\s*tool_call\s*:\s*start\s*\|>/i;
const NC_CLOSE = /^<\|\s*tool_call\s*:\s*end\s*\|>/i;
const NC_CLOSE_ANY = /<\|\s*tool_call\s*:\s*end\s*\|>/i;
const TAG_STARTS = [
  "<|", "<|tool_call:start|>", "<|tool_call:end|>",
  "<think", "</think", "<tool_call", "<tool call", "<tool-call", "<tool_calls", "<tool calls",
  "<tool call name", "<tool_arg", "<tool arg", "<tool-arg", "<tool_args", "<tool args",
  "<function_call", "<function call", "<function-call", "</tool_call", "</tool call", "</tool-call",
  "</tool_arg", "</tool arg", "</tool-arg", "</function_call", "</function call", "</arg",
];

/** Split  thinking blocks out of raw text. Works for closed and unclosed blocks. */
function parseThink(raw: string): { reasoning: string; rest: string } {
  let reasoning = "";
  const rest = raw.replace(/<\s*think\s*>([\s\S]*?)<\s*\/\s*think\s*>/gi, (_m, t: string) => {
    reasoning += t;
    return "";
  });
  const unclosed = rest.match(/<\s*think\s*>([\s\S]*)$/i);
  if (unclosed) {
    reasoning += unclosed[1];
    return { reasoning, rest: rest.slice(0, unclosed.index) };
  }
  return { reasoning, rest };
}

function normName(n: string): string {
  return n.trim().toLowerCase().replace(/[\s.-]+/g, "_").replace(/[^a-z0-9_]/g, "");
}

/** True when the end of the buffer could still become a  thinking or tool tag. */
function needsMore(rest: string): boolean {
  if (rest.includes(">")) return false;
  const low = rest.toLowerCase();
  if (low.startsWith("</")) return low.length <= 16 && /^<\/\s*[a-z_ -]*$/i.test(low);
  for (const p of TAG_STARTS) {
    if (p.startsWith(low) || low.startsWith(p)) return true;
  }
  return false;
}

/** Streams visible text; sends  thinking blocks to onReasoning and hides tool-call tags. */
class VisibleFilter {
  private state: "text" | "think" | "tool" = "text";
  private buf = "";
  private cbs: StreamCallbacks;
  content = "";

  constructor(cbs: StreamCallbacks) {
    this.cbs = cbs;
  }

  private emitContent(t: string) {
    if (!t) return;
    this.content += t;
    this.cbs.onContent?.(t);
  }

  private emitReasoning(t: string) {
    if (!t) return;
    this.cbs.onReasoning?.(t);
  }

  feed(chunk: string, final = false) {
    this.buf += chunk;
    for (;;) {
      if (this.state === "text") {
        const lt = this.buf.indexOf("<");
        if (lt < 0) {
          this.emitContent(this.buf);
          this.buf = "";
          return;
        }
        if (lt > 0) {
          this.emitContent(this.buf.slice(0, lt));
          this.buf = this.buf.slice(lt);
          continue;
        }
        if (!final && needsMore(this.buf)) return;
        if (THINK_CLOSE.test(this.buf)) {
          this.buf = this.buf.replace(THINK_CLOSE, "");
          continue;
        }
        if (THINK_OPEN.test(this.buf)) {
          this.buf = this.buf.replace(THINK_OPEN, "");
          this.state = "think";
          continue;
        }
        if (CALL_CLOSE.test(this.buf)) {
          this.buf = this.buf.replace(CALL_CLOSE, "");
          continue;
        }
        if (CALL_OPEN.test(this.buf)) {
          this.buf = this.buf.replace(CALL_OPEN, "");
          this.state = "tool";
          continue;
        }
        if (NC_CLOSE.test(this.buf)) {
          this.buf = this.buf.replace(NC_CLOSE, "");
          continue;
        }
        if (NC_OPEN.test(this.buf)) {
          this.buf = this.buf.replace(NC_OPEN, "");
          this.state = "tool";
          continue;
        }
        if (final && needsMore(this.buf)) {
          // dangling half tag at the end of the message: drop it
          this.buf = "";
          return;
        }
        this.emitContent("<");
        this.buf = this.buf.slice(1);
        continue;
      }
      if (this.state === "think") {
        const m = THINK_CLOSE_ANY.exec(this.buf);
        if (m) {
          this.emitReasoning(this.buf.slice(0, m.index));
          this.buf = this.buf.slice(m.index + m[0].length);
          this.state = "text";
          continue;
        }
        let hold = 0;
        const lt = this.buf.lastIndexOf("<");
        if (lt >= 0 && this.buf.length - lt <= 10 && needsMore(this.buf.slice(lt))) hold = this.buf.length - lt;
        if (hold > 0 && !final) {
          const cut = this.buf.length - hold;
          this.emitReasoning(this.buf.slice(0, cut));
          this.buf = this.buf.slice(cut);
          return;
        }
        if (hold > 0 && final) {
          this.emitReasoning(this.buf.slice(0, this.buf.length - hold));
          this.buf = "";
          return;
        }
        this.emitReasoning(this.buf);
        this.buf = "";
        return;
      }
      // inside a tool-call tag: swallow everything until its closing tag
      const xml = ANY_CALL_CLOSE.exec(this.buf);
      const nc = NC_CLOSE_ANY.exec(this.buf);
      let cut = -1;
      let cutLen = 0;
      if (xml) {
        cut = xml.index;
        cutLen = xml[0].length;
      }
      if (nc && (cut < 0 || nc.index < cut)) {
        cut = nc.index;
        cutLen = nc[0].length;
      }
      if (cut >= 0) {
        this.buf = this.buf.slice(cut + cutLen);
        this.state = "text";
        continue;
      }
      if (this.buf.length > 12000) {
        this.buf = "";
        this.state = "text";
      }
      return;
    }
  }

  flush() {
    this.feed("", true);
  }
}

function coerceArg(v: string): unknown {
  const t = v.trim();
  if (t === "true") return true;
  if (t === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  if ((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]"))) {
    try {
      return JSON.parse(t);
    } catch {}
  }
  if (t.startsWith('"') && t.endsWith('"')) {
    try {
      return JSON.parse(t);
    } catch {
      return t.slice(1, -1);
    }
  }
  if (t.startsWith("'") && t.endsWith("'")) return t.slice(1, -1);
  return t;
}

const ARG_TAG_RE = /<\s*(tool[_\s-]?arg|tool[_\s-]+args?|arg)\b([^>]*)>([\s\S]*?)<\s*\/\s*\1\s*>/gi;
const NAME_TAG_RE = /<\s*(?:tool[_\s-]?name|name|tool)\s*>([^<]+)<\s*\/\s*(?:tool[_\s-]?name|name|tool)\s*>/i;

/** Parse the inside of one text-form call block into a ToolCall. */
function parseCallBlock(inner: string, attrs: string, known?: string[]): ToolCall | null {
  let name = "";
  const attrName = attrs.match(/\b(?:name|tool|tool_name|function)\s*=\s*["']?([\w.-]+)["']?/i);
  if (attrName) name = attrName[1];

  const args: Record<string, unknown> = {};
  let foundArgTags = false;
  {
    const re = new RegExp(ARG_TAG_RE.source, "gi");
    let m: RegExpExecArray | null;
    while ((m = re.exec(inner))) {
      foundArgTags = true;
      const rawAttr = (m[2] || "").trim().replace(/\/$/, "").trim();
      let key = "";
      const kn = rawAttr.match(/^(?:name|key|arg)\s*=\s*["']?([\w.-]+)["']?$/i);
      if (kn) key = kn[1];
      else if (rawAttr && !/^(?:name|key|arg)\s*=/i.test(rawAttr)) key = rawAttr.replace(/^["']|["']$/g, "").split(/\s+/)[0];
      if (!key) key = "value";
      args[key] = coerceArg(m[3]);
    }
  }

  const nameTag = inner.match(NAME_TAG_RE);
  if (!name && nameTag) name = nameTag[1].trim();

  let rest = inner;
  if (foundArgTags) rest = rest.replace(new RegExp(ARG_TAG_RE.source, "gi"), " ");
  if (nameTag) rest = rest.replace(NAME_TAG_RE, " ");

  const t = rest.trim();
  let json: any = null;
  if (t.startsWith("{")) {
    try {
      json = JSON.parse(t);
    } catch {
      const first = t.indexOf("{");
      const last = t.lastIndexOf("}");
      if (first >= 0 && last > first) {
        try {
          json = JSON.parse(t.slice(first, last + 1));
        } catch {}
      }
    }
  }

  if (json && typeof json === "object" && !Array.isArray(json)) {
    const jn = json.name || json.tool || json.tool_name || json.function?.name;
    if (!name && typeof jn === "string") name = jn;
    let ja = json.arguments ?? json.args ?? json.parameters ?? json.params ?? json.input ?? json.function?.arguments;
    if (typeof ja === "string") {
      try {
        ja = JSON.parse(ja);
      } catch {}
    }
    if (ja && typeof ja === "object" && !Array.isArray(ja)) {
      Object.assign(args, ja);
    } else if (ja !== undefined && Object.keys(args).length === 0) {
      args.value = ja;
    }
    if (Object.keys(args).length === 0) {
      for (const [k, v] of Object.entries(json)) {
        if (["name", "tool", "tool_name", "function", "arguments", "args", "parameters", "params", "input", "type"].includes(k)) continue;
        args[k] = v;
      }
    }
  } else if (t) {
    // "run_terminal {\"cmd\":\"ls\"}" or "run_terminal(cmd=ls)" or a bare first-line name next to arg tags
    const mm = t.match(/^([A-Za-z][\w.-]*)\s*([\s\S]*)$/);
    if (mm) {
      if (!name) name = mm[1];
      let tail = mm[2].trim();
      if (tail.startsWith("(") && tail.endsWith(")")) tail = tail.slice(1, -1).trim();
      if (tail.startsWith("{") && Object.keys(args).length === 0) {
        try {
          const o = JSON.parse(tail);
          if (o && typeof o === "object" && !Array.isArray(o)) Object.assign(args, o);
        } catch {}
      }
    }
  }

  const clean = normName(name || "");
  if (!clean) return null;
  if (known?.length && !known.includes(clean)) return null;
  return {
    id: `text_${Math.random().toString(36).slice(2, 10)}`,
    type: "function",
    function: { name: clean, arguments: JSON.stringify(args) },
  };
}

/** Parse one Nemotron-style block: name="x" <parameter=key>value</parameter> ... */
function parseNcCall(inner: string, known?: string[]): ToolCall | null {
  let name = "";
  const nm = inner.match(/\bname\s*=\s*["']?([\w.-]+)["']?/i);
  if (nm) name = nm[1];
  const args: Record<string, unknown> = {};
  const re = /<\s*parameter\s*=\s*["']?([\w.-]+)["']?\s*>([\s\S]*?)<\s*\/\s*parameter\s*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(inner))) args[m[1]] = coerceArg(m[2]);
  if (!Object.keys(args).length) {
    // Fallback: a JSON arguments object inside the block.
    const first = inner.indexOf("{");
    const last = inner.lastIndexOf("}");
    if (first >= 0 && last > first) {
      try {
        const o = JSON.parse(inner.slice(first, last + 1));
        if (o && typeof o === "object" && !Array.isArray(o)) {
          if (!name && typeof o.name === "string") name = o.name;
          for (const [k, v] of Object.entries(o)) {
            if (["name", "tool", "tool_name"].includes(k)) continue;
            args[k] = v;
          }
        }
      } catch {}
    }
  }
  const clean = normName(name || "");
  if (!clean) return null;
  if (known?.length && !known.includes(clean)) return null;
  return {
    id: `text_${Math.random().toString(36).slice(2, 10)}`,
    type: "function",
    function: { name: clean, arguments: JSON.stringify(args) },
  };
}

/**
 * Pull text-form tool calls (<tool_call>...</tool_call>, <tool call>...<tool arg cmd>...</tool arg></tool call>,
 * <function_call>, <|tool_call:start|>...<|tool_call:end|>, JSON payloads, etc.) out of model text.
 * Returns the clean text and the calls found.
 */
export function extractTextToolCalls(input: string, known?: string[]): { content: string; calls: ToolCall[] } {
  const calls: ToolCall[] = [];
  let out = "";
  let i = 0;
  const s = input;
  while (i < s.length) {
    const lt = s.indexOf("<", i);
    if (lt < 0) {
      out += s.slice(i);
      break;
    }
    out += s.slice(i, lt);
    const rest = s.slice(lt);
    const ncOpen = rest.match(NC_OPEN);
    if (ncOpen) {
      const afterOpen = rest.slice(ncOpen[0].length);
      const close = afterOpen.match(NC_CLOSE_ANY);
      const inner = close ? afterOpen.slice(0, close.index) : afterOpen;
      i = lt + ncOpen[0].length + (close ? (close.index || 0) + close[0].length : afterOpen.length);
      const call = parseNcCall(inner, known);
      if (call) calls.push(call);
      continue;
    }
    if (NC_CLOSE.test(rest)) {
      const cm = rest.match(NC_CLOSE);
      i = lt + (cm ? cm[0].length : 1);
      continue;
    }
    const open = rest.match(/^<\s*(tool[_\s-]?call|function[_\s-]?call|tool[_\s-]+arg|tool[_\s-]+args|arg)\b([^>]*)>/i);
    if (open) {
      const tag = open[1].toLowerCase();
      if (/^(tool[_\s-]?arg|tool[_\s-]+args?|arg)$/.test(tag)) {
        // bare arg tag outside a call block: drop it and its matching close tag
        const after = rest.slice(open[0].length);
        const close = after.match(/<\s*\/\s*(tool[_\s-]?arg|tool[_\s-]+args?|arg)\s*>/i);
        if (close) {
          i = lt + open[0].length + (close.index || 0) + close[0].length;
        } else {
          i = lt + open[0].length;
        }
        continue;
      }
      const afterOpen = rest.slice(open[0].length);
      const close = afterOpen.match(/<\s*\/\s*(tool[_\s-]?call|function[_\s-]?call)\s*>/i);
      const inner = close ? afterOpen.slice(0, close.index) : afterOpen;
      i = lt + open[0].length + (close ? (close.index || 0) + close[0].length : afterOpen.length);
      const call = parseCallBlock(inner, open[2] || "", known);
      if (call) calls.push(call);
      continue;
    }
    if (/^<\s*\/\s*(tool[_\s-]?call|function[_\s-]?call|tool[_\s-]+arg|tool[_\s-]+args|arg)\s*>/i.test(rest)) {
      const cm = rest.match(/^<\s*\/\s*[^>]*>/);
      i = lt + (cm ? cm[0].length : 1);
      continue;
    }
    out += "<";
    i = lt + 1;
  }
  return { content: out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(), calls };
}

/** Clean a final reply: no  thinking blocks, no raw tool-call tags. */
export function cleanReplyText(s: string): string {
  const { rest } = parseThink(String(s || ""));
  return extractTextToolCalls(rest).content.trim();
}

/* ── endpoints ──────────────────────────────────────────── */

interface Endpoint {
  name: string;
  url: string;
  key?: string;
  model: string;
  headers?: Record<string, string>;
}

// Each nickname maps to a chain of models. The first few fit the nickname; the rest are fallbacks.
const CHAINS: Record<string, { openrouter?: string; groq?: string; gemini?: string; openai?: string; navy?: string; kiloFirst?: boolean }[]> = {
  genius: [
    { openrouter: "deepseek/deepseek-chat", groq: "openai/gpt-oss-120b", gemini: "gemini-3.8-flash", openai: "gpt-4.1", kiloFirst: true },
    { openrouter: "google/gemini-2.0-flash-001", groq: "qwen/qwen3.8-27b", navy: "gpt-4.1" },
    { kiloFirst: true, gemini: "gemini-3.5-flash-lite" },
  ],
  thinker: [
    { openrouter: "deepseek/deepseek-r1", groq: "openai/gpt-oss-120b", gemini: "gemini-3.8-flash", openai: "o4-mini", kiloFirst: true },
    { openrouter: "deepseek/deepseek-chat", groq: "qwen/qwen3.8-27b", navy: "gpt-4.1" },
    { kiloFirst: true, gemini: "gemini-3.5-flash-lite" },
  ],
  speedster: [
    { openrouter: "meta-llama/llama-3.3-70b-instruct", groq: "openai/gpt-oss-20b", gemini: "gemini-3.5-flash-lite", kiloFirst: true },
    { openrouter: "google/gemini-2.0-flash-001", groq: "openai/gpt-oss-120b", navy: "gpt-4.1-mini" },
    { kiloFirst: true, gemini: "gemini-3.8-flash" },
  ],
  creative: [
    { openrouter: "qwen/qwen-2.5-72b-instruct", groq: "openai/gpt-oss-120b", gemini: "gemini-3.8-flash", kiloFirst: true },
    { openrouter: "deepseek/deepseek-chat", groq: "qwen/qwen3.8-27b", navy: "gpt-4.1" },
    { kiloFirst: true, gemini: "gemini-3.5-flash-lite" },
  ],
  efficient: [
    { openrouter: "google/gemini-2.0-flash-lite-001", groq: "openai/gpt-oss-20b", gemini: "gemini-3.5-flash-lite", kiloFirst: true },
    { kiloFirst: true, gemini: "gemini-3.8-flash" },
  ],
  auto: [
    { openrouter: "deepseek/deepseek-chat", groq: "openai/gpt-oss-120b", gemini: "gemini-3.8-flash", kiloFirst: true },
    { kiloFirst: true, gemini: "gemini-3.5-flash-lite" },
  ],
};

async function kiloEndpoints(): Promise<Endpoint[]> {
  const ids = await kiloModels();
  return ids.map((id) => ({
    name: `kilo:${id}`,
    url: KILO_URL,
    model: id,
    headers: { origin: "https://api.kilo.ai", referer: "https://api.kilo.ai/", "user-agent": UA },
  }));
}

interface EndpointOpts {
  temperature: number;
  maxTokens: number;
  tools?: ToolDef[];
  signal?: AbortSignal;
  /** Total time this call may take (covers the whole stream). */
  timeoutMs?: number;
}

function buildBody(ep: Endpoint, messages: ChatMsg[], opts: EndpointOpts, stream: boolean): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: ep.model,
    messages,
    temperature: opts.temperature,
    max_tokens: opts.maxTokens,
  };
  if (opts.tools?.length) {
    body.tools = opts.tools;
    body.tool_choice = "auto";
  }
  if (stream) body.stream = true;
  return body;
}

function endpointSignal(ep: Endpoint, opts: EndpointOpts): AbortSignal {
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? (ep.name.startsWith("kilo:") ? 45000 : 50000));
  return opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout;
}

function endpointHeaders(ep: Endpoint, accept?: string): Record<string, string> {
  return {
    "content-type": "application/json",
    ...(accept ? { accept } : {}),
    ...(ep.key ? { authorization: `Bearer ${ep.key}` } : {}),
    ...ep.headers,
  };
}

async function tryEndpoint(ep: Endpoint, messages: ChatMsg[], opts: EndpointOpts): Promise<ChatResult> {
  const res = await fetch(ep.url, {
    method: "POST",
    headers: endpointHeaders(ep),
    body: JSON.stringify(buildBody(ep, messages, opts, false)),
    signal: endpointSignal(ep, opts),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(httpErrText(ep.name, res.status, text));
  }
  const data: any = await res.json();
  const msg = data.choices?.[0]?.message || {};
  const known = opts.tools?.map((t) => t.function.name);
  const think = parseThink(String(msg.content || ""));
  const { content, calls: textCalls } = extractTextToolCalls(think.rest, known);
  const nativeCalls: ToolCall[] = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
  const tool_calls: ToolCall[] = [...nativeCalls, ...textCalls];
  if (!content && !tool_calls.length) throw new Error(`${ep.name} empty (${data.choices?.[0]?.finish_reason})`);
  const reasoning = [String(msg.reasoning_content || msg.reasoning || ""), think.reasoning].filter(Boolean).join("\n").trim();
  return { content, tool_calls, model: data.model || ep.model, provider: ep.name.split(":")[0], reasoning };
}

async function tryEndpointStream(
  ep: Endpoint,
  messages: ChatMsg[],
  opts: EndpointOpts & { stream: StreamCallbacks }
): Promise<ChatResult> {
  const res = await fetch(ep.url, {
    method: "POST",
    headers: endpointHeaders(ep, "text/event-stream"),
    body: JSON.stringify(buildBody(ep, messages, opts, true)),
    signal: endpointSignal(ep, opts),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(httpErrText(ep.name, res.status, text));
  }
  const known = opts.tools?.map((t) => t.function.name);
  const ctype = res.headers.get("content-type") || "";

  // Some gateways ignore stream:true and answer with one JSON body.
  if (!ctype.includes("event-stream") || !res.body) {
    const data: any = await res.json();
    const msg = data.choices?.[0]?.message || {};
    const think = parseThink(String(msg.content || ""));
    const preReasoning = [String(msg.reasoning_content || msg.reasoning || ""), think.reasoning].filter(Boolean).join("\n").trim();
    if (preReasoning) opts.stream.onReasoning?.(preReasoning);
    const { content, calls: textCalls } = extractTextToolCalls(think.rest, known);
    const nativeCalls: ToolCall[] = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
    const tool_calls: ToolCall[] = [...nativeCalls, ...textCalls];
    if (!content && !tool_calls.length) throw new Error(`${ep.name} empty (${data.choices?.[0]?.finish_reason})`);
    if (content) opts.stream.onContent?.(content);
    return { content, tool_calls, model: data.model || ep.model, provider: ep.name.split(":")[0], reasoning: preReasoning };
  }

  let reasoning = "";
  const filter = new VisibleFilter({
    onReasoning: (d) => {
      reasoning += d;
      opts.stream.onReasoning?.(d);
    },
    onContent: (d) => opts.stream.onContent?.(d),
  });

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let lineBuf = "";
  let rawContent = "";
  let finish = "";
  let modelName = ep.model;
  const acc: Record<number, { id: string; name: string; args: string }> = {};

  const handleData = (payload: string) => {
    if (payload === "[DONE]" || !payload) return;
    let data: any;
    try {
      data = JSON.parse(payload);
    } catch {
      return;
    }
    if (data.model) modelName = data.model;
    const ch = data.choices?.[0];
    if (!ch) return;
    if (ch.finish_reason) finish = ch.finish_reason;
    const d = ch.delta || ch.message || {};
    const r = d.reasoning_content ?? d.reasoning;
    if (typeof r === "string" && r) {
      reasoning += r;
      opts.stream.onReasoning?.(r);
    }
    if (typeof d.content === "string" && d.content) {
      rawContent += d.content;
      filter.feed(d.content);
    }
    if (Array.isArray(d.tool_calls)) {
      for (const tc of d.tool_calls) {
        const idx = typeof tc.index === "number" ? tc.index : 0;
        const cur = (acc[idx] ||= { id: "", name: "", args: "" });
        if (tc.id) cur.id = tc.id;
        if (tc.function?.name) cur.name += tc.function.name;
        if (tc.function?.arguments) cur.args += tc.function.arguments;
      }
    }
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    lineBuf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = lineBuf.indexOf("\n")) >= 0) {
      const line = lineBuf.slice(0, nl).replace(/\r$/, "");
      lineBuf = lineBuf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      handleData(line.slice(5).trim());
    }
  }
  if (lineBuf.trim().startsWith("data:")) handleData(lineBuf.trim().slice(5).trim());

  filter.flush();

  const parsed = parseThink(rawContent);
  const { calls: textCalls } = extractTextToolCalls(parsed.rest, known);
  const nativeCalls: ToolCall[] = Object.keys(acc)
    .sort((a, b) => Number(a) - Number(b))
    .map((k) => {
      const c = acc[Number(k)];
      return {
        id: c.id || `call_${k}_${Date.now()}`,
        type: "function" as const,
        function: { name: normName(c.name), arguments: c.args && c.args.trim() ? c.args : "{}" },
      };
    });
  const tool_calls: ToolCall[] = [...nativeCalls, ...textCalls];
  const content = filter.content.trim();
  if (!content && !tool_calls.length) throw new Error(`${ep.name} empty (${finish})`);
  return { content, tool_calls, model: modelName, provider: ep.name.split(":")[0], reasoning: reasoning.trim() };
}

export interface ChatOptions {
  temperature?: number;
  maxTokens?: number;
  tools?: ToolDef[];
  /** Restrict to these providers (e.g. ["groq"]) for small utility calls. */
  only?: string[];
  /** Used by tool-calling; if the model emits tool calls, the caller handles looping. */
  stopOnToolCalls?: boolean;
  /** When set, the reply is streamed: reasoning deltas, text deltas. */
  stream?: StreamCallbacks;
  /** Lets the caller cancel the request (stop button). */
  signal?: AbortSignal;
  /** Total time budget for one model call (covers the whole streamed response). */
  timeoutMs?: number;
  /** Extra retry rounds with other models after every model fails or times out (default 1, max 2). */
  retries?: number;
  /** Time budget for each retry round, in ms (default 20000). */
  retryMs?: number;
}

/** True when a failed model call hit its time limit (not a user stop). */
export function isTimeoutError(e: unknown): boolean {
  const err = e as { name?: string; message?: string; cause?: { name?: string; code?: string } } | null;
  if (!err) return false;
  if (err.name === "TimeoutError" || err.name === "AbortError") return true;
  const msg = `${err.message || ""} ${err.cause?.name || ""} ${err.cause?.code || ""}`;
  return /timed? ?out|aborted due to timeout|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT/i.test(msg);
}

/** User-readable reason why every model failed, with model names and wait times. */
function modelErrorText(d: { errors: string[]; timedOut: number; models: number; rounds: number; totalMs: number }): string {
  if (!d.models) return "no model answered: none of the providers are configured or reachable right now. tap retry or pick another model.";
  const secs = Math.max(1, Math.round(d.totalMs / 1000));
  const tries = `${d.rounds} ${d.rounds === 1 ? "try" : "tries"}`;
  const allTimedOut = d.timedOut > 0 && d.timedOut === d.errors.length;
  const head = allTimedOut
    ? `every model timed out (${d.models} ${d.models === 1 ? "model" : "models"}, ${tries}, ${secs}s)`
    : `every model failed (${d.errors.length - d.timedOut} ${d.errors.length - d.timedOut === 1 ? "error" : "errors"}, ${d.timedOut} timed out, ${tries}, ${secs}s)`;
  const detail = [...new Set(d.errors)].slice(0, 3).join("; ");
  return `${head}${detail ? ` — ${detail}` : ""}. tap retry or pick another model.`;
}

export async function chat(modelKey: string, messages: ChatMsg[], opts: ChatOptions = {}): Promise<ChatResult> {
  const callStarted = Date.now();
  const temperature = opts.temperature ?? 0.75;
  const maxTokens = opts.maxTokens ?? 1400;
  const chain = CHAINS[modelKey] || CHAINS.auto;
  const kilo = await kiloEndpoints();
  const allow = (p: string) => !opts.only || opts.only.includes(p);
  const wantStream = opts.stream && (opts.stream.onReasoning || opts.stream.onContent) ? opts.stream : null;

  // Every endpoint for this model nickname, in try order: fast Kilo model, keyed providers (Groq, Gemini, ...), then the rest of the free models.
  const all: Endpoint[] = [];
  const seen = new Set<string>();
  for (const row of chain) {
    const eps: Endpoint[] = [
      ...(row.kiloFirst && allow("kilo") ? kilo.slice(0, 1) : []),
      ...keyedEndpoints(row, allow),
      ...(!row.kiloFirst && allow("kilo") ? kilo.slice(0, 2) : []),
      ...(row.kiloFirst && allow("kilo") ? kilo.slice(1) : []),
    ];
    for (const ep of eps) {
      if (seen.has(ep.name)) continue;
      if (!opts.tools?.length && (kiloCache.toolOnly || []).includes(ep.model)) continue;
      seen.add(ep.name);
      all.push(ep);
    }
  }

  const errors: string[] = [];
  let timedOut = 0;
  const failCount = new Map<string, number>();
  const retries = Math.max(0, Math.min(2, opts.retries ?? 1));
  const firstMs = Math.max(2000, opts.timeoutMs ?? 45000);
  const retryBudget = Math.max(6000, opts.retryMs ?? 20000);
  let rounds = 0;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const isRetry = attempt > 0;
    // Each round has its own deadline, so a retry round gets fresh time for other models.
    const endAt = Date.now() + (isRetry ? retryBudget : firstMs);
    // On a retry round, try models that have not failed yet first; models that already timed out go last.
    const list = isRetry ? [...all].sort((a, b) => (failCount.get(a.name) || 0) - (failCount.get(b.name) || 0)) : all;
    const triedThis = new Set<string>();
    rounds++;
    for (let i = 0; i < list.length; i++) {
      const ep = list[i];
      if (triedThis.has(ep.name)) continue;
      const left = endAt - Date.now();
      if (left < 1500) break;
      triedThis.add(ep.name);
      let sent = 0;
      const stream = wantStream
        ? {
            onReasoning: (d: string) => {
              sent++;
              wantStream.onReasoning?.(d);
            },
            onContent: (d: string) => {
              sent++;
              wantStream.onContent?.(d);
            },
          }
        : null;
      const started = Date.now();
      try {
        // Give slow reasoning models real time, but keep a slice of the budget for the next provider.
        const cap = isRetry ? 25000 : ep.name.startsWith("kilo:") ? 35000 : 40000;
        const more = list.slice(i + 1).some((x) => !triedThis.has(x.name));
        const reserve = more ? Math.min(isRetry ? 4000 : 10000, Math.floor(left * (isRetry ? 0.4 : 0.3))) : 0;
        const base: EndpointOpts = { temperature, maxTokens, tools: opts.tools, signal: opts.signal, timeoutMs: Math.max(2000, Math.min(left - reserve, cap)) };
        if (stream) return await tryEndpointStream(ep, messages, { ...base, stream });
        return await tryEndpoint(ep, messages, base);
      } catch (e: any) {
        if (opts.signal?.aborted) throw e;
        // Provider died mid-stream: clear its partial text before the next one.
        if (stream && sent > 0) wantStream?.onReset?.();
        failCount.set(ep.name, (failCount.get(ep.name) || 0) + 1);
        if (isTimeoutError(e)) {
          timedOut++;
          const secs = Math.max(1, Math.round((Date.now() - started) / 1000));
          errors.push(`${ep.name} timed out after ${secs}s`);
        } else {
          const msg = String(e?.message || e || "failed").slice(0, 240);
          errors.push(msg.includes(ep.name) ? msg : `${ep.name} failed: ${msg}`);
        }
      }
    }
    if (opts.signal?.aborted) break;
  }

  // Providers can reject tool history: retry once as plain text.
  if (hasToolData(opts.tools, messages)) {
    return chat(modelKey, toPlainMessages(messages), { ...opts, tools: undefined, retries: 0, timeoutMs: Math.max(8000, retryBudget) });
  }
  throw new Error(modelErrorText({ errors, timedOut, models: failCount.size, rounds, totalMs: Date.now() - callStarted }));
}

/** Plain text completion (no tools). */
export async function ask(modelKey: string, system: string, user: string, opts: ChatOptions = {}): Promise<string> {
  const r = await chat(modelKey, [
    { role: "system", content: system },
    { role: "user", content: user },
  ], opts);
  return r.content;
}

/** Image URL. Pollinations works with no key (same as the bot). */
export function imageUrl(prompt: string, width = 1024, height = 1024) {
  const seed = Math.floor(Math.random() * 1e6);
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${width}&height=${height}&seed=${seed}&nologo=true`;
}
