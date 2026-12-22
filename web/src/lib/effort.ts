// Effort levels for the chat power bar: Low, Medium, High, Ultracode.
// A higher level gives the agent more steps, more time and a deeper work prompt.

export type EffortKey = "low" | "medium" | "high" | "ultracode";

export interface EffortConf {
  key: EffortKey;
  label: string;
  blurb: string;
  /** Max tool rounds in one turn. */
  steps: number;
  /** Time budget for one turn, in ms. Must stay under the chat route maxDuration (300s). */
  budgetMs: number;
  /** Extra system prompt line for this level. */
  prompt: string;
}

export const EFFORTS: Record<EffortKey, EffortConf> = {
  low: {
    key: "low",
    label: "Low",
    blurb: "fast, few tools, short answer",
    steps: 4,
    budgetMs: 30000,
    prompt: "Effort: LOW. Be fast and direct. Use only 1-2 tool calls, skip deep checks, and answer.",
  },
  medium: {
    key: "medium",
    label: "Medium",
    blurb: "normal work, a few tool calls",
    steps: 8,
    budgetMs: 52000,
    prompt: "Effort: MEDIUM. Do the job with the tools you need, check the result, then answer.",
  },
  high: {
    key: "high",
    label: "High",
    blurb: "thorough, plans and checks its work",
    steps: 16,
    budgetMs: 120000,
    prompt:
      "Effort: HIGH. Be thorough. Plan first, read the real files or data before you change anything, do the work with tools, then verify it with a tool (read it back, run it, or test it). Fix errors before you answer.",
  },
  ultracode: {
    key: "ultracode",
    label: "Ultracode",
    blurb: "maximum effort, many steps, takes a lot longer",
    steps: 32,
    budgetMs: 240000,
    prompt:
      "Effort: ULTRACODE. Go all out. Break the job into parts, gather real evidence for each part, do the work with tools, run checks or tests, re-read your own result for bugs, and try a second approach if the first is weak. It is fine if this takes many steps and a long time. Only answer when the work holds up.",
  },
};

export const EFFORT_LIST: EffortConf[] = [EFFORTS.low, EFFORTS.medium, EFFORTS.high, EFFORTS.ultracode];

export const DEFAULT_EFFORT: EffortKey = "medium";

export function effortFor(key?: string | null): EffortConf {
  const k = String(key || "").toLowerCase();
  return EFFORTS[k as EffortKey] || EFFORTS[DEFAULT_EFFORT];
}

export function isEffortKey(v: unknown): v is EffortKey {
  return typeof v === "string" && v in EFFORTS;
}
