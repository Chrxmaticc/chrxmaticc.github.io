import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import {
  createKey,
  getKey,
  listKeys,
  normalizeKey,
  KeyError,
  USER_KEY_LIMIT,
  lockUserKeys,
  setUserKeysMade,
  userKeysMade,
} from "@/lib/keys";
import { remove } from "@/lib/store";

export const dynamic = "force-dynamic";

/** The signed-in account's own invite keys. */
export async function GET() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const made = await userKeysMade(a.userId);
  let mine = (await listKeys(500)).filter((k) => k.createdBy === a.userId);
  const locked = made >= USER_KEY_LIMIT;
  // Self-heal: once an account reached the limit, every key it made stays locked.
  if (locked && mine.some((k) => !k.locked)) {
    await lockUserKeys(a.userId);
    mine = mine.map((k) => ({ ...k, locked: true, active: false }));
  }
  return ok({ keys: mine, max: USER_KEY_LIMIT, made, locked });
}

/** Make an invite key for a friend. Body: { mode?: "random" | "custom", custom?, label? } */
export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const b = await body<{ mode?: string; custom?: string; label?: string }>(req);
  const made = await userKeysMade(a.userId);
  if (made >= USER_KEY_LIMIT) {
    await lockUserKeys(a.userId);
    return bad(`your invite keys are locked — every account gets ${USER_KEY_LIMIT} keys for life`, 403);
  }
  const custom = b.mode === "custom" ? b.custom : "";
  try {
    let key = await createKey({
      createdBy: a.userId,
      createdByEmail: a.user.email,
      custom,
      label: b.label,
      maxUses: 1,
    });
    const next = made + 1;
    await setUserKeysMade(a.userId, next);
    const lockedNow = next >= USER_KEY_LIMIT;
    // The 5th key locks every key this account made, including the new one.
    if (lockedNow) {
      await lockUserKeys(a.userId);
      key = (await getKey(key.key)) || { ...key, locked: true, active: false };
    }
    return ok({ key, made: next, max: USER_KEY_LIMIT, locked: lockedNow });
  } catch (e: any) {
    if (e instanceof KeyError) return bad(e.message, e.status);
    return bad(e?.message || "could not make the key", 500);
  }
}

/** Delete one of your own keys, before anyone uses it. Deleted keys still count toward the limit. */
export async function DELETE(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const b = await body<{ key?: string }>(req);
  const k = normalizeKey(b.key);
  const doc = await getKey(k);
  if (!doc) return bad("key not found", 404);
  if (doc.createdBy !== a.userId) return bad("that is not your key", 403);
  if (doc.locked) return bad("that key is locked and cannot be deleted", 403);
  if ((doc.uses || 0) > 0) return bad("that key was already used, so it stays in the record");
  await remove("access_keys", doc.key);
  return ok({ ok: true });
}
