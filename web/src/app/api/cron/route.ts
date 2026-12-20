import { ok, bad } from "@/lib/api";
import { checkCron } from "@/lib/auth";
import { runDueScheduled, runQueuedTasks } from "@/lib/team";
import { list } from "@/lib/store";

// Cron entry point. Call it from cron-job.org (or any scheduler) every 15 min:
//   GET  https://<app>/api/cron
//   POST https://<app>/api/cron
// No key is needed while CRON_SECRET is not set on Vercel. If CRON_SECRET is set,
// callers must send it as "Authorization: Bearer <CRON_SECRET>", "x-cron-secret",
// or "?key=<CRON_SECRET>".
// It runs queued bot hand-offs, then due scheduled bots for every account. Safe to
// call often: bots only run when their schedule (hourly / daily / weekly) is due.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run(req: Request) {
  if (!checkCron(req)) return bad("unauthorized", 401);

  const started = Date.now();
  try {
    const users = await list("users", 200);
    const totals = { queuedRan: 0, queuedOk: 0, schedRan: 0, schedLeft: 0, schedOk: 0 };
    for (const u of users) {
      if (Date.now() - started > 50000) break;
      const tasks = await runQueuedTasks(u.id, started);
      const scheduled = await runDueScheduled(u.id, started);
      totals.queuedRan += tasks.ran;
      totals.queuedOk += tasks.results.filter((r) => r.ok).length;
      totals.schedRan += scheduled.ran;
      totals.schedLeft += scheduled.left;
      totals.schedOk += scheduled.results.filter((r) => r.ok).length;
    }
    return ok({
      ok: true,
      now: new Date(started).toISOString(),
      keyed: Boolean(process.env.CRON_SECRET),
      accounts: users.length,
      queued: { ran: totals.queuedRan, ok: totals.queuedOk },
      scheduled: { ran: totals.schedRan, left: totals.schedLeft, ok: totals.schedOk },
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
