import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { list, update, get, col } from "@/lib/store";
import { approveAction } from "@/lib/tools";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const all = await list(col(a.userId, "approvals"), 80);
  return ok({ approvals: all.filter((x) => x.status === "pending").slice(0, 30) });
}

export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  const { id, action } = await body<{ id?: string; action?: "approve" | "deny" }>(req);
  if (!id) return bad("missing id");
  const approvals = col(uid, "approvals");
  const item = await get(approvals, id);
  if (!item || item.status !== "pending") return bad("nothing pending with that id", 404);
  if (action === "deny") {
    const r = await update(approvals, id, { status: "denied" });
    return ok({ approval: r });
  }
  try {
    const r = await approveAction(uid, id);
    return ok({ approval: r });
  } catch (e: any) {
    return bad(e.message || "approval failed", 500);
  }
}
