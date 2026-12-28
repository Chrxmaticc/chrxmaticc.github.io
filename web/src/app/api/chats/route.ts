import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { list, insert, get, update, remove, col } from "@/lib/store";

export const dynamic = "force-dynamic";

// Saved chats live in the account database (Postgres when DATABASE_URL is set, /tmp otherwise).
const COLL = "chats";
const MAX_MESSAGES = 80;
const MAX_BYTES = 300_000;

function cleanMessages(raw: unknown): any[] {
  if (!Array.isArray(raw)) return [];
  const out: any[] = [];
  let bytes = 0;
  for (let i = raw.length - 1; i >= 0 && out.length < MAX_MESSAGES; i--) {
    const src = raw[i];
    if (!src || typeof src !== "object" || (src as any).pending) continue;
    const s = src as any;
    const clean: any = { kind: s.kind === "user" || s.kind === "team" ? s.kind : "bot" };
    clean.text = String(s.text ?? "").slice(0, 60000);
    for (const k of ["botName", "botId", "prompt", "model"]) {
      if (typeof s[k] === "string" && s[k]) clean[k] = s[k].slice(0, 30000);
    }
    if (s.error) clean.error = true;
    if (typeof s.thinking === "string" && s.thinking) clean.thinking = s.thinking.slice(0, 60000);
    for (const k of ["steps", "images", "files", "results", "edits", "subBots", "suggestions"]) {
      if (Array.isArray(s[k])) clean[k] = s[k];
    }
    if (s.question && typeof s.question === "object" && typeof s.question.question === "string") {
      const q = s.question;
      clean.question = {
        id: String(q.id || "").slice(0, 80),
        question: String(q.question).slice(0, 500),
        choices: Array.isArray(q.choices) ? q.choices.map((c: any) => String(c).slice(0, 80)).slice(0, 6) : [],
        allowCustom: q.allowCustom !== false,
      };
    }
    if (!clean.text && !clean.steps?.length && !clean.results?.length && !clean.images?.length && !clean.question) continue;
    const size = JSON.stringify(clean).length;
    if (out.length && bytes + size > MAX_BYTES) break;
    bytes += size;
    out.unshift(clean);
  }
  return out;
}

function titleFrom(messages: any[], fallback: string): string {
  const first = messages.find((m) => m.kind === "user" && String(m.text || "").trim());
  const t = String(first?.text || "").replace(/\s+/g, " ").trim();
  return (t || fallback || "new chat").slice(0, 64);
}

function summary(c: any) {
  return {
    id: String(c.id),
    title: String(c.title || titleFrom(c.messages || [], "new chat")),
    botId: String(c.botId || ""),
    botName: String(c.botName || ""),
    updatedAt: Number(c.updatedAt || c.createdAt || 0),
    createdAt: Number(c.createdAt || 0),
    count: Array.isArray(c.messages) ? c.messages.length : 0,
  };
}

export async function GET(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  const id = new URL(req.url).searchParams.get("id");
  if (id) {
    const chat = await get(col(uid, COLL), id);
    if (!chat) return bad("chat not found", 404);
    return ok({ chat: summary(chat), messages: Array.isArray(chat.messages) ? chat.messages : [] });
  }
  const chats = (await list(col(uid, COLL), 80)).map(summary);
  return ok({ chats });
}

export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  const b = await body<any>(req);
  const messages = cleanMessages(b.messages);
  if (!messages.length) return bad("no messages to save");
  const coll = col(uid, COLL);
  const existing = b.id ? await get(coll, String(b.id)) : null;
  const title = String(b.title || "").trim().slice(0, 64) || String(existing?.title || "") || titleFrom(messages, "new chat");
  const data = {
    title,
    botId: String(b.botId || existing?.botId || "").slice(0, 80),
    botName: String(b.botName || existing?.botName || "").slice(0, 40),
    messages,
  };
  const chat = existing ? await update(coll, String(existing.id), data) : await insert(coll, data);
  if (!chat) return bad("chat not found", 404);
  return ok({ chat: summary(chat) });
}

export async function PATCH(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  const b = await body<any>(req);
  const id = String(b.id || "");
  const title = String(b.title || "").trim().slice(0, 64);
  if (!id || !title) return bad("missing chat id or title");
  const chat = await update(col(uid, COLL), id, { title });
  if (!chat) return bad("chat not found", 404);
  return ok({ chat: summary(chat) });
}

export async function DELETE(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  const fromQuery = new URL(req.url).searchParams.get("id");
  const b = fromQuery ? {} : await body<any>(req);
  const id = String(fromQuery || b.id || "");
  if (!id) return bad("missing chat id");
  await remove(col(uid, COLL), id);
  return ok({ ok: true });
}
