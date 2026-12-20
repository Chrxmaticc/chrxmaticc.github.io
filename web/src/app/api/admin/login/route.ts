import { ok, bad, body } from "@/lib/api";
import {
  ADMIN_COOKIE,
  adminCookieOptions,
  adminEnabled,
  checkAdminPassword,
  isAdmin,
  makeAdminToken,
} from "@/lib/admin";

export const dynamic = "force-dynamic";

/** Is the admin panel enabled, and is this browser logged in? */
export async function GET() {
  return ok({ enabled: adminEnabled(), authed: await isAdmin() });
}

/** Log in to the admin panel. Body: { password } — must match ADMIN_PASSWORD on the server. */
export async function POST(req: Request) {
  if (!adminEnabled()) return bad("ADMIN_PASSWORD is not set on the server", 503);
  const b = await body<{ password?: string }>(req);
  if (!checkAdminPassword(b.password)) return bad("wrong admin password", 401);
  const res = ok({ ok: true });
  res.cookies.set(ADMIN_COOKIE, makeAdminToken(), adminCookieOptions());
  return res;
}

export async function DELETE() {
  const res = ok({ ok: true });
  res.cookies.set(ADMIN_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
