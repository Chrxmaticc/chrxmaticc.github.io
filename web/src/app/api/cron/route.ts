import { ok, bad } from "@/lib/api";
import { checkCron } from "@/lib/auth";
import { runDueScheduled, runQueuedTasks } from "@/lib/team";

// Cron entry point. Call it from cron-job.org (or any scheduler) every 15 min:
//   GET  https://<app>/api/cron   with header  Authorization: Bearer <CRON_SECRET>
//   GET  https://<app>/api/cron?key=<CRON_SECRET>
//   POST https://<app>/api/cron   with the same header
// It runs queued bot hand-offs, then due scheduled bots. Safe to call often:
// bots only run when their schedule (hourly / daily / weekly) is due.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run(req: Request) {
  if (!process.env.CRON_SECRET) return bad("CRON_SECRET is not set", 500);
  if (!checkCron(req)) return bad("unauthorized", 401);

  const started = Date.now();
  try {
    const tasks = await runQueuedTasks(started);
    const scheduled = await runDueScheduled(started);
    return ok({
      ok: true,
      now: new Date(started).toISOString(),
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
