import { ok, bad, body } from "@/lib/api";
import { bridgeSecretSet, redeemLinkCode, secretMatches } from "@/lib/discord";

export const dynamic = "force-dynamic";

/**
 * Called by the Discord bot when a user runs /link CODE or /link CODE in a DM.
 * Bot-authenticated with the shared DISCORD_BRIDGE_SECRET (header x-chromed-secret).
 */
export async function POST(req: Request) {
  if (!bridgeSecretSet()) return bad("the Discord bridge is not set up on this server", 503);
  if (!secretMatches(req.headers.get("x-chromed-secret"))) return bad("bad bridge secret", 401);
  const b = await body<{ code?: string; id?: string; username?: string; globalName?: string; avatar?: string }>(req);
  const r = await redeemLinkCode(b.code, {
    id: b.id,
    username: b.username,
    globalName: b.globalName,
    avatar: b.avatar,
  });
  if (!r.ok) return bad(r.error, 400);
  return ok({ ok: true, user: r.user.name, linked: { id: r.linked.id, username: r.linked.username } });
}
