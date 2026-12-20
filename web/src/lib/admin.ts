// Admin gate for /admin and /api/admin/*.
// The password comes from the ADMIN_PASSWORD env var on Vercel.
// A signed cookie keeps the admin logged in for 12 hours.

import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const ADMIN_COOKIE = "chromed_admin";
const ADMIN_HOURS = 12;

export function adminEnabled(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD);
}

function baseSecret() {
  return process.env.SESSION_SECRET || "insecure-dev-secret-change-me";
}

/** Sign with the session secret and the admin password, so changing the password logs admins out. */
function signAdmin(v: string) {
  return crypto
    .createHmac("sha256", `${baseSecret()}|${process.env.ADMIN_PASSWORD || ""}`)
    .update(v)
    .digest("base64url");
}

export function checkAdminPassword(pw: unknown): boolean {
  const want = process.env.ADMIN_PASSWORD || "";
  if (!want) return false;
  const a = Buffer.from(String(pw || ""));
  const b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function makeAdminToken(): string {
  const exp = Date.now() + ADMIN_HOURS * 60 * 60 * 1000;
  const body = `admin.${exp}`;
  return `${body}.${signAdmin(body)}`;
}

export function checkAdminToken(t: string | undefined | null): boolean {
  if (!t || !adminEnabled()) return false;
  const parts = t.split(".");
  if (parts.length !== 3 || parts[0] !== "admin") return false;
  const [, exp, sig] = parts;
  if (!exp || !sig) return false;
  const expected = signAdmin(`admin.${exp}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  return Number(exp) > Date.now();
}

export function adminCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ADMIN_HOURS * 60 * 60,
  };
}

export async function isAdmin(): Promise<boolean> {
  if (!adminEnabled()) return false;
  const c = await cookies();
  return checkAdminToken(c.get(ADMIN_COOKIE)?.value);
}

/** Returns a response when the caller is not an admin, or null when allowed. */
export async function requireAdmin(): Promise<NextResponse | null> {
  if (!adminEnabled()) {
    return NextResponse.json({ error: "ADMIN_PASSWORD is not set on the server" }, { status: 503 });
  }
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "admin login required" }, { status: 401 });
  }
  return null;
}
