import { ok, requireUser, isResponse } from "@/lib/api";
import { list, col } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  const [activity, tasks, runs] = await Promise.all([list(col(uid, "activity"), 40), list(col(uid, "tasks"), 20), list(col(uid, "team_runs"), 10)]);
  return ok({ activity, tasks, runs: runs.map((r) => ({ id: r.id, prompt: r.prompt, final: r.final, createdAt: r.createdAt })) });
}
