// Beta access keys. Every key must start with "CHRM-" to work.
// Keys live in the shared "access_keys" collection, with the key itself as the id.

import crypto from "node:crypto";
import { get, getSetting, insert, list, setSetting, update } from "./store";

export const KEY_PREFIX = "CHRM-";
/** Lifetime limit of invite keys one account can make. */
export const USER_KEY_LIMIT = 5;
const KEY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export interface AccessKeyDoc {
  id: string;
  key: string;
  label?: string;
  note?: string;
  createdBy: string;
  createdByEmail?: string;
  maxUses: number;
  uses: number;
  active: boolean;
  /** Locked keys cannot be used, deleted or turned back on. All of an account's keys lock at the 5-key limit. */
  locked?: boolean;
  lockedAt?: number | null;
  usedBy?: string | null;
  usedByEmail?: string | null;
  usedAt?: number | null;
  createdAt?: number;
  updatedAt?: number;
}

export class KeyError extends Error {
  status: number;
  constructor(msg: string, status = 400) {
    super(msg);
    this.status = status;
  }
}

/** Uppercase and clean spaces, so keys compare the same way every time. */
export function normalizeKey(raw: unknown): string {
  return String(raw || "").trim().toUpperCase().replace(/\s+/g, "-");
}

function cleanPart(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Add the CHRM- prefix when it is missing. "hey activate" -> "CHRM-HEY-ACTIVATE". */
export function formatKey(raw: unknown): string {
  let k = normalizeKey(raw);
  if (!k) return "";
  if (k === "CHRM") return KEY_PREFIX;
  if (k.startsWith(KEY_PREFIX)) k = k.slice(KEY_PREFIX.length);
  else if (k.startsWith("CHRM") && k.length > 4 && k[4] !== "-") k = k.slice(4);
  k = cleanPart(k);
  return (KEY_PREFIX + k).slice(0, 64).replace(/-+$/g, "");
}

/** A key is valid only when it starts with CHRM- and uses letters, numbers and dashes. */
export function validKeyFormat(raw: unknown): boolean {
  const k = normalizeKey(raw);
  return k.startsWith(KEY_PREFIX) && k.length >= 8 && k.length <= 64 && /^[A-Z0-9-]+$/.test(k);
}

export function generateKey(): string {
  const part = () =>
    Array.from({ length: 4 }, () => KEY_ALPHABET[crypto.randomInt(KEY_ALPHABET.length)]).join("");
  return `${KEY_PREFIX}${part()}-${part()}-${part()}`;
}

export async function getKey(raw: unknown): Promise<AccessKeyDoc | null> {
  const k = normalizeKey(raw);
  if (!k) return null;
  return (await get("access_keys", k)) as AccessKeyDoc | null;
}

export async function listKeys(max = 500): Promise<AccessKeyDoc[]> {
  return (await list("access_keys", max)) as AccessKeyDoc[];
}

export async function createKey(input: {
  createdBy: string;
  createdByEmail?: string;
  /** Custom key body. CHRM- is added when missing. */
  custom?: string;
  label?: string;
  note?: string;
  maxUses?: number;
}): Promise<AccessKeyDoc> {
  const custom = String(input.custom || "").trim();
  let key: string;
  if (custom) {
    key = formatKey(custom);
    if (!validKeyFormat(key) || key.length < 9) {
      throw new KeyError("a custom key needs CHRM- plus letters, numbers or dashes, like CHRM-HEY-ACTIVATE-THIS");
    }
  } else {
    key = generateKey();
  }
  const exists = await getKey(key);
  if (exists) throw new KeyError("that key already exists", 409);
  const maxUses = Math.min(1000, Math.max(1, Math.floor(Number(input.maxUses) || 1)));
  const doc = await insert(
    "access_keys",
    {
      key,
      label: String(input.label || "").trim().slice(0, 60),
      note: String(input.note || "").trim().slice(0, 200),
      createdBy: input.createdBy,
      createdByEmail: input.createdByEmail || "",
      maxUses,
      uses: 0,
      active: true,
      usedBy: null,
      usedByEmail: null,
      usedAt: null,
    },
    key
  );
  return doc as AccessKeyDoc;
}

/** Returns an error text when the key cannot be used right now. */
export function keyProblem(doc: AccessKeyDoc | null, raw: unknown): string {
  const k = normalizeKey(raw);
  if (!k) return "enter your beta access key";
  if (!k.startsWith(KEY_PREFIX)) return "access keys start with CHRM-";
  if (!doc) return "that access key is not valid";
  if (doc.locked) return "that access key is locked";
  if ((doc.uses || 0) >= (doc.maxUses || 1)) return "that access key was already used";
  if (doc.active === false) return "that access key was turned off";
  return "";
}

/** Mark a key as used by an account. Does not throw. */
export async function redeemKey(
  raw: unknown,
  user: { id: string; email: string }
): Promise<{ error?: string; key?: AccessKeyDoc }> {
  const k = normalizeKey(raw);
  const doc = await getKey(k);
  const problem = keyProblem(doc, k);
  if (problem) return { error: problem };
  const nextUses = (doc!.uses || 0) + 1;
  const updated = await update("access_keys", k, {
    uses: nextUses,
    usedBy: user.id,
    usedByEmail: user.email,
    usedAt: Date.now(),
    active: nextUses < (doc!.maxUses || 1),
  });
  return { key: (updated || doc) as AccessKeyDoc };
}

/** Lifetime count of invite keys made by one account. Deleted keys still count. */
export async function userKeysMade(userId: string): Promise<number> {
  const stored = Number(await getSetting(userId, "keysMade", 0)) || 0;
  const rows = (await listKeys(500)).filter((k) => k.createdBy === userId);
  return Math.max(stored, rows.length);
}

/** Record that an account made one more key (for life). */
export async function setUserKeysMade(userId: string, count: number): Promise<void> {
  await setSetting(userId, "keysMade", Math.max(0, Math.floor(count)));
}

/** Lock every invite key an account made. Locked keys stop working right away. */
export async function lockUserKeys(userId: string): Promise<AccessKeyDoc[]> {
  const mine = (await listKeys(500)).filter((k) => k.createdBy === userId);
  const out: AccessKeyDoc[] = [];
  for (const k of mine) {
    if (k.locked) {
      out.push(k);
      continue;
    }
    const updated = await update("access_keys", k.key || k.id, {
      locked: true,
      lockedAt: Date.now(),
      active: false,
    });
    out.push((updated || { ...k, locked: true, active: false }) as AccessKeyDoc);
  }
  return out;
}
