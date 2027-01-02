import { ok } from "@/lib/api";
import { spotifyConfigured } from "@/lib/spotify";

export const dynamic = "force-dynamic";

/** Spotify setup state. Music uses the official embed player, so no user login is needed. */
export async function GET() {
  return ok({ configured: spotifyConfigured(), embed: true, login: false });
}
