import { ok, bad, body } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { get, remove } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Delete one feedback entry. Body: { id } */
export async function DELETE(req: Request) {
  const guard = await requireAdmin();
  if (guard) return guard;
  const b = await body<{ id?: string }>(req);
  const id = String(b.id || "");
  if (!id) return bad("missing feedback id");
  const doc = await get("feedback", id);
  if (!doc) return bad("feedback not found", 404);
  await remove("feedback", id);
  return ok({ ok: true });
}
