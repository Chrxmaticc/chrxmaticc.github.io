import { NextResponse } from "next/server";
import { requireUser, isResponse } from "@/lib/api";
import {
  makeSpotifyState,
  spotifyAuthUrl,
  spotifyConfigured,
  spotifyRedirectUri,
} from "@/lib/spotify";

export const dynamic = "force-dynamic";

/** Start the Spotify login: send the browser to Spotify's authorize page. */
export async function GET(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const origin = new URL(req.url).origin;
  const home = new URL("/app", origin);
  home.searchParams.set("tab", "apps");
  if (!spotifyConfigured()) {
    home.searchParams.set("spotify", "not_setup");
    return NextResponse.redirect(home);
  }
  const url = spotifyAuthUrl(makeSpotifyState(a.userId), spotifyRedirectUri(origin));
  return NextResponse.redirect(url);
}
