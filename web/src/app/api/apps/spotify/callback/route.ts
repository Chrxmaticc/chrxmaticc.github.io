import { NextResponse } from "next/server";
import {
  exchangeSpotifyCode,
  readSpotifyState,
  spotifyConfigured,
  spotifyRedirectUri,
} from "@/lib/spotify";
import { setSpotifyToken } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Spotify sends the browser here after the user approves the connection. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = url.origin;
  const home = new URL("/app", origin);
  home.searchParams.set("tab", "apps");

  const denied = url.searchParams.get("error");
  if (denied) {
    home.searchParams.set("spotify", "denied");
    return NextResponse.redirect(home);
  }

  const code = url.searchParams.get("code") || "";
  const userId = readSpotifyState(url.searchParams.get("state"));
  if (!spotifyConfigured() || !code || !userId) {
    home.searchParams.set("spotify", "error");
    return NextResponse.redirect(home);
  }

  try {
    const tok = await exchangeSpotifyCode(code, spotifyRedirectUri(origin));
    let userName = "";
    try {
      const me = await fetch("https://api.spotify.com/v1/me", {
        headers: { Authorization: `Bearer ${tok.access_token}` },
        cache: "no-store",
      });
      if (me.ok) {
        const data: any = await me.json();
        userName = String(data?.display_name || data?.id || "");
      }
    } catch {}
    await setSpotifyToken(userId, {
      accessToken: tok.access_token,
      refreshToken: tok.refresh_token,
      expiresAt: Date.now() + (Number(tok.expires_in) || 3600) * 1000,
      userName,
      scope: tok.scope || "",
    });
    home.searchParams.set("spotify", "connected");
  } catch {
    home.searchParams.set("spotify", "error");
  }
  return NextResponse.redirect(home);
}
