import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { getJob, requestStop } from "@/lib/jobs";

export const dynamic = "force-dynamic";

// A running job with no update for this long was killed by the server (the function limit is 5 min).
const STALE_MS = 6.5 * 60 * 1000;

function view(job: any) {
  const stale = job.status === "running" && Date.now() - Number(job.updatedAt || 0) > STALE_MS;
  return {
    id: String(job.id),
    status: stale ? "error" : job.status,
    error: stale ? "the run stopped on the server — tap retry to run it again." : job.error || null,
    botId: String(job.botId || ""),
    botName: String(job.botName || ""),
    display: String(job.display || ""),
    wire: String(job.wire || ""),
    files: Array.isArray(job.files) ? job.files : [],
    chatId: String(job.chatId || ""),
    text: String(job.text || ""),
    reply: String(job.reply || ""),
    thinking: String(job.thinking || ""),
    steps: Array.isArray(job.steps) ? job.steps : [],
    edits: Array.isArray(job.edits) ? job.edits : [],
    images: Array.isArray(job.images) ? job.images : [],
    question: job.question && typeof job.question === "object" ? job.question : null,
    subBots: Array.isArray(job.subBots) ? job.subBots : [],
    suggestions: Array.isArray(job.suggestions) ? job.suggestions : [],
    model: String(job.model || ""),
    provider: String(job.provider || ""),
    updatedAt: Number(job.updatedAt || 0),
  };
}

/** Get the current state of a chat job (used to rejoin a turn after the page reloads or the stream drops). */
export async function GET(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) return bad("missing job id");
  const job = await getJob(a.userId, id);
  if (!job) return bad("job not found", 404);
  return ok({ job: view(job) });
}

/** Stop a running chat job. Body: { id, action: "stop" } */
export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const b = await body<{ id?: string; action?: string }>(req);
  const id = String(b.id || "");
  if (!id) return bad("missing job id");
  if (b.action !== "stop") return bad("unknown action");
  const found = await requestStop(a.userId, id);
  if (!found) return bad("job not found", 404);
  return ok({ ok: true });
}
