import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import {
  disconnectSpotify,
  spotifyConfigured,
  spotifyControl,
  spotifyRedirectUri,
  spotifyStatus,
  type SpotifyAction,
} from "@/lib/spotify";

export const dynamic = "force-dynamic";

const ACTIONS: SpotifyAction[] = ["status", "play", "pause", "next", "previous", "play_query", "search"];

/** Spotify connection state and what is playing right now. */
export async function GET(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const origin = new URL(req.url).origin;
  const status = await spotifyStatus(a.userId);
  return ok({
    configured: spotifyConfigured(),
    redirectUri: spotifyRedirectUri(origin),
    ...status,
  });
}

/** Player control. Body: { action, query? } */
export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const b = await body<{ action?: string; query?: string }>(req);
  const action = String(b.action || "") as SpotifyAction;
  if (!ACTIONS.includes(action)) return bad("unknown spotify action");
  const result = await spotifyControl(a.userId, action, b.query);
  return ok(result);
}

/** Disconnect Spotify from this account. */
export async function DELETE() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  await disconnectSpotify(a.userId);
  return ok({ ok: true });
}
