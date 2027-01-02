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

const ACTIONS: SpotifyAction[] = [
  "status",
  "play",
  "pause",
  "next",
  "previous",
  "play_query",
  "queue",
  "play_uri",
  "search",
  "seek",
  "volume",
  "shuffle",
  "repeat",
  "transfer",
  "devices",
];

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

/** Player control. Body: { action, query?, deviceId?, value?, uri?, play? } */
export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const b = await body<{
    action?: string;
    query?: string;
    deviceId?: string;
    value?: number | string | boolean;
    uri?: string;
    play?: boolean;
  }>(req);
  const action = String(b.action || "") as SpotifyAction;
  if (!ACTIONS.includes(action)) return bad("unknown spotify action");
  const result = await spotifyControl(a.userId, action, b.query, {
    deviceId: b.deviceId ? String(b.deviceId) : undefined,
    value: b.value,
    uri: b.uri ? String(b.uri) : undefined,
    play: Boolean(b.play),
  });
  return ok(result);
}

/** Disconnect Spotify from this account. */
export async function DELETE() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  await disconnectSpotify(a.userId);
  return ok({ ok: true });
}
