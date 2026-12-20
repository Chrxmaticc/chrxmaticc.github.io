import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { getToken, setToken, myRepos, savePat, isFineGrainedPat } from "@/lib/github";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const t = await getToken(a.userId);
  if (!t) {
    const classicEnv = Boolean(process.env.GITHUB_TOKEN) && !isFineGrainedPat(process.env.GITHUB_TOKEN);
    return ok({ connected: false, env: false, login: null, repos: [], error: classicEnv ? "GITHUB_TOKEN is not a fine-grained token. replace it with a github_pat_ token." : undefined });
  }
  const env = t.login === "env" || t.accessToken === (process.env.GITHUB_TOKEN || "").trim();
  try {
    const repos = await myRepos(t.accessToken);
    return ok({ connected: true, env, login: t.login, avatar: t.avatar, kind: "pat", repos });
  } catch (e: any) {
    return ok({ connected: true, env, login: t.login, avatar: t.avatar, kind: "pat", repos: [], error: e.message });
  }
}

/** Save a fine-grained personal access token. Classic tokens are rejected. */
export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const { token } = await body<{ token?: string }>(req);
  try {
    const t = await savePat(a.userId, String(token || ""));
    return ok({ connected: true, login: t.login, kind: "pat" });
  } catch (e: any) {
    return bad(e.message || "token rejected");
  }
}

export async function DELETE() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  await setToken(a.userId, null);
  return ok({ ok: true });
}
