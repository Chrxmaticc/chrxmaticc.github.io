import { ok, bad, body } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { get, remove, removeUserData, update } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Ban or unban an account. Body: { id, action: "ban" | "unban" } */
export async function PATCH(req: Request) {
  const guard = await requireAdmin();
  if (guard) return guard;
  const b = await body<{ id?: string; action?: string }>(req);
  const id = String(b.id || "");
  if (!id) return bad("missing user id");
  const user = await get("users", id);
  if (!user) return bad("user not found", 404);
  if (b.action === "ban") {
    await update("users", id, { disabled: true });
    return ok({ ok: true, disabled: true });
  }
  if (b.action === "unban") {
    await update("users", id, { disabled: false });
    return ok({ ok: true, disabled: false });
  }
  return bad("action must be ban or unban");
}

/** Delete an account and all of its data. Body: { id } */
export async function DELETE(req: Request) {
  const guard = await requireAdmin();
  if (guard) return guard;
  const b = await body<{ id?: string }>(req);
  const id = String(b.id || "");
  if (!id) return bad("missing user id");
  const user = await get("users", id);
  if (!user) return bad("user not found", 404);
  await removeUserData(id);
  await remove("users", id);
  return ok({ ok: true });
}
