import { ok, bad } from "@/lib/api";
import { checkCron } from "@/lib/auth";
import { runDueScheduled, runQueuedTasks } from "@/lib/team";

// Cron entry point. Call it from cron-job.org (or any scheduler) every 15 min:
//   GET  https://<app>/api/cron
//   POST https://<app>/api/cron
// No key is needed while CRON_SECRET is not set on Vercel. If CRON_SECRET is set,
// callers must send it as "Authorization: Bearer <CRON_SECRET>", "x-cron-secret",
// or "?key=<CRON_SECRET>".
// It runs queued bot hand-offs, then due scheduled bots. Safe to call often:
// bots only run when their schedule (hourly / daily / weekly) is due.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run(req: Request) {
  if (!checkCron(req)) return bad("unauthorized", 401);

  const started = Date.now();
  try {
    const tasks = await runQueuedTasks(started);
    const scheduled = await runDueScheduled(started);
    return ok({
      ok: true,
      now: new Date(started).toISOString(),
      keyed: Boolean(process.env.CRON_SECRET),
      queued: { ran: tasks.ran, ok: tasks.results.filter((r) => r.ok).length },
      scheduled: { ran: scheduled.ran, left: scheduled.left, ok: scheduled.results.filter((r) => r.ok).length },
      ms: Date.now() - started,
    });
  } catch (e: any) {
    return bad(e.message || "cron failed", 500);
  }
}

export async function GET(req: Request) {
  return run(req);
}

export async function POST(req: Request) {
  return run(req);
}
