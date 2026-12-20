import { ok, bad, guard, body } from "@/lib/api";
import { list, update, get } from "@/lib/store";
import { approveAction } from "@/lib/tools";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await guard();
  if (g) return g;
  const all = await list("approvals", 80);
  return ok({ approvals: all.filter((a) => a.status === "pending").slice(0, 30) });
}

export async function POST(req: Request) {
  const g = await guard();
  if (g) return g;
  const { id, action } = await body<{ id?: string; action?: "approve" | "deny" }>(req);
  if (!id) return bad("missing id");
  const a = await get("approvals", id);
  if (!a || a.status !== "pending") return bad("nothing pending with that id", 404);
  if (action === "deny") {
    const r = await update("approvals", id, { status: "denied" });
    return ok({ approval: r });
  }
  try {
    const r = await approveAction(id);
    return ok({ approval: r });
  } catch (e: any) {
    return bad(e.message || "approval failed", 500);
  }
}
