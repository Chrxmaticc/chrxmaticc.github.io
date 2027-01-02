import { NextResponse } from "next/server";
import { spotifyConfigured, spotifySearch, SpotifyError, type SpotifyKind, type SpotifyPick } from "@/lib/spotify";

export const dynamic = "force-dynamic";

/**
 * Search Spotify for a track, album or playlist without any user login.
 * GET /api/spotify/search?q=<text>&type=track|album|playlist|any
 * Returns the top result: { id, type, name, artist, image, url, embedUrl }.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").trim();
  const type = url.searchParams.get("type") || "any";

  if (!spotifyConfigured()) {
    return NextResponse.json(
      { error: "Spotify is not set up on this server yet. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET on Vercel." },
      { status: 503 }
    );
  }
  if (!q) return NextResponse.json({ error: "missing q (song, album or playlist name)" }, { status: 400 });

  try {
    const result: SpotifyPick = await spotifySearch(q, type);
    const body: { id: string; type: SpotifyKind; name: string; artist: string; image: string; url: string; embedUrl: string } = {
      id: result.id,
      type: result.type,
      name: result.name,
      artist: result.artist,
      image: result.image,
      url: result.url,
      embedUrl: result.embedUrl,
    };
    return NextResponse.json(body, { headers: { "cache-control": "no-store" } });
  } catch (e: any) {
    const status = e instanceof SpotifyError ? e.status : 502;
    return NextResponse.json({ error: e?.message || "Spotify search failed" }, { status });
  }
}
