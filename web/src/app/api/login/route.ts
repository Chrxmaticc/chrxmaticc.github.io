import { ok, bad, body } from "@/lib/api";
import { AuthError, COOKIE_NAME, currentUser, makeToken, sessionCookieOptions, signIn, signUp } from "@/lib/auth";
import { ensureStarterBot } from "@/lib/agent";

export const dynamic = "force-dynamic";

/** Who is signed in right now. */
export async function GET() {
  return ok({ user: await currentUser() });
}

/** Create an account or log in. Body: { action?: "signup" | "login", email, password, name?, key? } */
export async function POST(req: Request) {
  const b = await body<{ action?: string; email?: string; password?: string; name?: string; key?: string }>(req);
  const action = b.action === "signup" ? "signup" : "login";
  try {
    const user = action === "signup" ? await signUp(b) : await signIn(b);
    if (action === "signup") await ensureStarterBot(user.id);
    const res = ok({ ok: true, user });
    res.cookies.set(COOKIE_NAME, makeToken(user.id), sessionCookieOptions());
    return res;
  } catch (e: any) {
    if (e instanceof AuthError) return bad(e.message, e.status);
    return bad(e?.message || "account request failed", 500);
  }
}

export async function DELETE() {
  const res = ok({ ok: true });
  res.cookies.set(COOKIE_NAME, "", { path: "/", maxAge: 0 });
  return res;
}
