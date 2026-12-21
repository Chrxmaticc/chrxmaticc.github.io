import { ok, bad, body } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { KeyError, createKey, getKey, listKeys, normalizeKey } from "@/lib/keys";
import { remove, update } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireAdmin();
  if (guard) return guard;
  return ok({ keys: await listKeys(500) });
}

/** Make a beta access key. Body: { mode?: "random" | "custom", custom?, label?, note?, maxUses? } */
export async function POST(req: Request) {
  const guard = await requireAdmin();
  if (guard) return guard;
  const b = await body<{ mode?: string; custom?: string; label?: string; note?: string; maxUses?: number }>(req);
  try {
    const key = await createKey({
      createdBy: "admin",
      createdByEmail: "admin",
      custom: b.mode === "custom" || (b.custom && !b.mode) ? b.custom : "",
      label: b.label,
      note: b.note,
      maxUses: b.maxUses,
    });
    return ok({ key });
  } catch (e: any) {
    if (e instanceof KeyError) return bad(e.message, e.status);
    return bad(e?.message || "could not make the key", 500);
  }
}

/** Turn a key on or off, or change its label / max uses. Body: { key, active?, label?, maxUses? } */
export async function PATCH(req: Request) {
  const guard = await requireAdmin();
  if (guard) return guard;
  const b = await body<{ key?: string; active?: boolean; label?: string; maxUses?: number }>(req);
  const k = normalizeKey(b.key);
  const doc = await getKey(k);
  if (!doc) return bad("key not found", 404);
  if (b.active === true && doc.locked) return bad("that key is locked (its owner hit the 5-key limit) — delete it instead", 403);
  const patch: Record<string, any> = {};
  if (b.active !== undefined) patch.active = Boolean(b.active);
  if (b.label !== undefined) patch.label = String(b.label || "").trim().slice(0, 60);
  if (b.maxUses !== undefined) {
    const n = Math.min(1000, Math.max(1, Math.floor(Number(b.maxUses) || 1)));
    patch.maxUses = n;
    if (b.active === undefined) patch.active = (doc.uses || 0) < n;
  }
  const updated = await update("access_keys", k, patch);
  return ok({ key: updated });
}

/** Delete a key. Body: { key } */
export async function DELETE(req: Request) {
  const guard = await requireAdmin();
  if (guard) return guard;
  const b = await body<{ key?: string }>(req);
  const k = normalizeKey(b.key);
  const doc = await getKey(k);
  if (!doc) return bad("key not found", 404);
  await remove("access_keys", doc.key);
  return ok({ ok: true });
}
