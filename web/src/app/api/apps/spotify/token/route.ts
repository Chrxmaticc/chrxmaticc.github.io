import { ok, bad, requireUser, isResponse } from "@/lib/api";
import { getFreshSpotifyToken } from "@/lib/spotify";

export const dynamic = "force-dynamic";

/** Short-lived access token for the browser Spotify Web Playback SDK. Never cached. */
export async function GET() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const t = await getFreshSpotifyToken(a.userId);
  if (!t?.accessToken) return bad("Spotify is not connected", 401);
  return new Response(JSON.stringify({ accessToken: t.accessToken, expiresAt: t.expiresAt, scope: t.scope || "" }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}
