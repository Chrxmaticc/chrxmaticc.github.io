import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { createKey, getKey, listKeys, normalizeKey, KeyError } from "@/lib/keys";
import { remove } from "@/lib/store";

export const dynamic = "force-dynamic";

/** How many invite keys one account can make. */
const MAX_USER_KEYS = 5;

/** The signed-in account's own invite keys. */
export async function GET() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const all = await listKeys(500);
  const mine = all.filter((k) => k.createdBy === a.userId);
  return ok({ keys: mine, max: MAX_USER_KEYS });
}

/** Make an invite key for a friend. Body: { mode?: "random" | "custom", custom?, label? } */
export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const b = await body<{ mode?: string; custom?: string; label?: string }>(req);
  const all = await listKeys(500);
  const mine = all.filter((k) => k.createdBy === a.userId);
  if (mine.length >= MAX_USER_KEYS) return bad(`you can make up to ${MAX_USER_KEYS} invite keys`);
  const custom = b.mode === "custom" ? b.custom : "";
  try {
    const key = await createKey({
      createdBy: a.userId,
      createdByEmail: a.user.email,
      custom,
      label: b.label,
      maxUses: 1,
    });
    return ok({ key });
  } catch (e: any) {
    if (e instanceof KeyError) return bad(e.message, e.status);
    return bad(e?.message || "could not make the key", 500);
  }
}

/** Delete one of your own keys, before anyone uses it. Body: { key } */
export async function DELETE(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const b = await body<{ key?: string }>(req);
  const k = normalizeKey(b.key);
  const doc = await getKey(k);
  if (!doc) return bad("key not found", 404);
  if (doc.createdBy !== a.userId) return bad("that is not your key", 403);
  if ((doc.uses || 0) > 0) return bad("that key was already used, so it stays in the record");
  await remove("access_keys", doc.key);
  return ok({ ok: true });
}
