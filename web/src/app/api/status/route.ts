import { ok } from "@/lib/api";
import { currentUser } from "@/lib/auth";
import { getSetting } from "@/lib/store";
import { getAppearance, getAutoApprove, getProfile } from "@/lib/settings";
import { getPlugins } from "@/lib/plugins";
import { adminEnabled } from "@/lib/admin";
import { spotifyConfigured } from "@/lib/spotify";
import { botConfigured } from "@/lib/discord";
import { browserConfigured, browserProvider } from "@/lib/browser";
import { isFineGrainedPat } from "@/lib/github";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  const base = {
    beta: true,
    locked: !user,
    user,
    features: {
      kilo: true,
      openrouter: Boolean(process.env.OPENROUTER_API_KEY),
      groq: Boolean(process.env.GROQ_API_KEY),
      gemini: Boolean(process.env.GEMINI_API_KEY),
      navy: Boolean(process.env.NAVY_API_KEY),
      openai: Boolean(process.env.OPENAI_API_KEY),
      githubPat: isFineGrainedPat(process.env.GITHUB_TOKEN),
      emailSend: Boolean(process.env.RESEND_API_KEY),
      emailInbound: Boolean(process.env.EMAIL_INBOUND_ADDRESS),
      database: Boolean(process.env.DATABASE_URL),
      cron: true,
      spotify: spotifyConfigured(),
      discord: botConfigured(),
      browser: browserConfigured(),
      browserProvider: browserProvider() || "",
      admin: adminEnabled(),
    },
  };
  if (!user) return ok(base);
  const [gh, autoApprove, profile, appearance, plugins] = await Promise.all([
    getSetting<{ login?: string; avatar?: string; kind?: string } | null>(user.id, "github", null),
    getAutoApprove(user.id),
    getProfile(user.id),
    getAppearance(user.id),
    getPlugins(user.id),
  ]);
  return ok({
    ...base,
    github: gh && gh.kind === "pat" ? { login: gh.login, avatar: gh.avatar, kind: gh.kind } : null,
    autoApprove,
    profile,
    appearance,
    plugins,
  });
}
