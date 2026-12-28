// Background chat jobs.
// A chat turn runs on the server and is saved there, so it keeps going when the page is
// closed, the tab is hidden or the phone locks. The page can poll the job to get the reply.

import { col, get, insert, update, newId } from "./store";
import type { AskQuestion, SubBotView } from "./plugin-meta";

export interface ChatJob {
  id: string;
  status: "running" | "done" | "error" | "stopped";
  botId: string;
  botName: string;
  /** What the user typed (shown in the chat bubble). */
  display: string;
  /** The prompt sent to the model (may include attached files). */
  wire: string;
  files?: string[];
  /** Saved chat to add the finished turn to. Empty -> a new saved chat is made. */
  chatId?: string;
  /** Live text while the turn runs. */
  text?: string;
  reply?: string;
  thinking?: string;
  steps?: { tool: string; args: string; result: string; ms?: number }[];
  edits?: any[];
  images?: string[];
  /** A question from the ask_user plugin; the page shows the answer menu. */
  question?: AskQuestion | null;
  /** Temporary helper bots from the spawn_sub_bots plugin. */
  subBots?: SubBotView[];
  /** Suggested next prompts from the follow-up chips plugin. */
  suggestions?: string[];
  model?: string;
  provider?: string;
  error?: string | null;
  stopRequested?: boolean;
  createdAt: number;
  updatedAt: number;
}

const JOBS = "jobs";
const CHATS = "chats";
const LIVE = new Map<string, AbortController>();

export function jobsCol(uid: string) {
  return col(uid, JOBS);
}

export async function insertJob(uid: string, data: Omit<ChatJob, "id" | "createdAt" | "updatedAt">, id?: string): Promise<ChatJob> {
  const now = Date.now();
  // The page can pick the id, so it can rejoin the job even if it closes right after sending.
  const useId = typeof id === "string" && /^[a-z0-9_-]{8,48}$/.test(id) ? id : newId("job");
  const row = { ...data, id: useId, createdAt: now, updatedAt: now } as ChatJob;
  await insert(jobsCol(uid), { ...row });
  return row;
}

export async function getJob(uid: string, id: string): Promise<ChatJob | null> {
  return (await get(jobsCol(uid), id)) as ChatJob | null;
}

export async function updateJob(uid: string, id: string, patch: Partial<ChatJob>): Promise<void> {
  try {
    await update(jobsCol(uid), id, { ...patch, updatedAt: Date.now() });
  } catch {}
}

/** Keep the job's abort controller in this server process while it runs. */
export function registerJob(id: string): AbortController {
  const c = new AbortController();
  LIVE.set(id, c);
  return c;
}

export function unregisterJob(id: string, c?: AbortController) {
  if (c && LIVE.get(id) !== c) return;
  LIVE.delete(id);
}

/** Stop a running job: aborts at once in this process, and flags it in the store for other instances. */
export async function requestStop(uid: string, id: string): Promise<boolean> {
  const job = await getJob(uid, id);
  if (!job) return false;
  if (job.status === "running") await updateJob(uid, id, { stopRequested: true });
  const c = LIVE.get(id);
  if (c && !c.signal.aborted) c.abort(new Error("stopped by user"));
  return true;
}

/**
 * Add a finished turn to the user's saved chats. Returns the chat id.
 * The same turn is never added twice.
 */
export async function saveTurnToChat(
  uid: string,
  chatId: string | undefined,
  turn: { display: string; files?: string[]; botMsg: Record<string, any> }
): Promise<string> {
  const coll = col(uid, CHATS);
  const chat = chatId ? await get(coll, chatId) : null;
  const userMsg: Record<string, any> = { kind: "user", text: String(turn.display || "").slice(0, 60000) };
  if (turn.files?.length) userMsg.files = turn.files;
  const botMsg: Record<string, any> = { kind: "bot", ...turn.botMsg, text: String(turn.botMsg.text ?? "").slice(0, 60000) };
  if (!botMsg.text && !botMsg.steps?.length && !botMsg.images?.length) botMsg.text = "(empty reply)";
  const prev: any[] = Array.isArray(chat?.messages) ? chat.messages : [];
  const n = prev.length;
  if (n >= 2 && prev[n - 1]?.kind === "bot" && prev[n - 2]?.kind === "user" && String(prev[n - 2]?.text || "") === userMsg.text && String(prev[n - 1]?.text || "") === botMsg.text) {
    return String(chat!.id);
  }
  const messages = [...prev, userMsg, botMsg].slice(-80);
  if (chat) {
    await update(coll, String(chat.id), { messages });
    return String(chat.id);
  }
  const title = String(turn.display || "new chat").replace(/\s+/g, " ").trim().slice(0, 64) || "new chat";
  const row = await insert(coll, {
    title,
    botId: String(botMsg.botId || "").slice(0, 80),
    botName: String(botMsg.botName || "").slice(0, 40),
    messages,
  });
  return String(row.id);
}
