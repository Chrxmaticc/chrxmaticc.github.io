// Accounts: email + password. Sessions are signed cookies.
// Users live in the shared "users" collection. Passwords are hashed with scrypt.
// Set DATABASE_URL on Vercel so accounts and bots persist across cold starts.
// Without DATABASE_URL the store uses /tmp and data is lost on cold starts.

import crypto from "node:crypto";
import { cookies } from "next/headers";
import { findBy, get, insert, remove } from "./store";
import { KEY_PREFIX, getKey, keyProblem, normalizeKey, redeemKey } from "./keys";

const COOKIE = "chromed_session";
const SESSION_DAYS = 30;

export interface UserPublic {
  id: string;
  email: string;
  name: string;
}

interface UserDoc extends UserPublic {
  salt: string;
  hash: string;
  createdAt?: number;
  disabled?: boolean;
  keyUsed?: string;
}

export class AuthError extends Error {
  status: number;
  constructor(msg: string, status = 400) {
    super(msg);
    this.status = status;
  }
}

function secret() {
  return process.env.SESSION_SECRET || "insecure-dev-secret-change-me";
}

function sign(v: string) {
  return crypto.createHmac("sha256", secret()).update(v).digest("base64url");
}

function hashPassword(password: string, salt: string) {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function normalizeEmail(raw: string | undefined) {
  return String(raw || "").trim().toLowerCase();
}

export function validEmail(email: string) {
  return email.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function publicUser(u: UserDoc): UserPublic {
  return { id: u.id, email: u.email, name: u.name || u.email.split("@")[0] };
}

export function makeToken(userId: string) {
  const exp = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  const body = `${userId}.${exp}`;
  return `${body}.${sign(body)}`;
}

export function checkToken(t: string | undefined | null): string | null {
  if (!t) return null;
  const parts = t.split(".");
  if (parts.length !== 3) return null;
  const [userId, exp, sig] = parts;
  if (!userId || !exp || !sig) return null;
  const expected = sign(`${userId}.${exp}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Number(exp) < Date.now()) return null;
  return userId;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * SESSION_DAYS,
  };
}

export async function currentUser(): Promise<UserPublic | null> {
  const c = await cookies();
  const uid = checkToken(c.get(COOKIE)?.value);
  if (!uid) return null;
  const u = (await get("users", uid)) as UserDoc | null;
  if (!u || u.disabled) return null;
  return publicUser(u);
}

export async function isAuthed() {
  return Boolean(await currentUser());
}

export async function signUp(input: { email?: string; password?: string; name?: string; key?: string }): Promise<UserPublic> {
  // Beta is invite only: every sign up needs a CHRM- access key that is still usable.
  const keyRaw = normalizeKey(input.key);
  if (!keyRaw) throw new AuthError("enter your beta access key", 403);
  if (!keyRaw.startsWith(KEY_PREFIX)) throw new AuthError("access keys start with CHRM-", 403);
  const keyDoc = await getKey(keyRaw);
  const keyErr = keyProblem(keyDoc, keyRaw);
  if (keyErr) throw new AuthError(keyErr, 403);
  const email = normalizeEmail(input.email);
  const password = String(input.password || "");
  const name = String(input.name || "").trim().slice(0, 40) || email.split("@")[0];
  if (!validEmail(email)) throw new AuthError("enter a valid email address");
  if (password.length < 8) throw new AuthError("password needs at least 8 characters");
  if (password.length > 200) throw new AuthError("password is too long");
  const existing = await findBy("users", "email", email);
  if (existing.length) throw new AuthError("that email already has an account — log in instead", 409);
  const salt = crypto.randomBytes(16).toString("hex");
  const doc = await insert("users", { email, name, salt, hash: hashPassword(password, salt), keyUsed: keyRaw });
  const redeemed = await redeemKey(keyRaw, { id: String(doc.id), email });
  if (redeemed.error) {
    // Key was taken while this sign up was in flight. Roll the account back.
    await remove("users", String(doc.id));
    throw new AuthError(redeemed.error, 403);
  }
  return publicUser(doc as UserDoc);
}

export async function signIn(input: { email?: string; password?: string }): Promise<UserPublic> {
  const email = normalizeEmail(input.email);
  const password = String(input.password || "");
  if (!email || !password) throw new AuthError("enter your email and password", 400);
  const rows = await findBy("users", "email", email);
  const u = rows[0] as UserDoc | undefined;
  if (!u) throw new AuthError("wrong email or password", 401);
  const got = Buffer.from(hashPassword(password, u.salt), "hex");
  const want = Buffer.from(u.hash, "hex");
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) {
    throw new AuthError("wrong email or password", 401);
  }
  if (u.disabled) throw new AuthError("this account was disabled by an admin", 403);
  return publicUser(u);
}

export const COOKIE_NAME = COOKIE;

/**
 * Gate for the cron endpoint. CRON_SECRET is optional:
 *   not set  -> open, the caller needs no key
 *   set      -> the caller must send it, in one of these forms:
 *     Authorization: Bearer <secret>   (Vercel Cron, cron-job.org custom header)
 *     x-cron-secret: <secret>          (any HTTP client)
 *     ?key=<secret>                    (simple URL-only callers)
 */
export function checkCron(req: Request) {
  const s = process.env.CRON_SECRET;
  if (!s) return true;
  const h = req.headers.get("authorization") || "";
  const got = h.toLowerCase().startsWith("bearer ")
    ? h.slice(7).trim()
    : req.headers.get("x-cron-secret") || new URL(req.url).searchParams.get("key") || "";
  if (!got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(s);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
