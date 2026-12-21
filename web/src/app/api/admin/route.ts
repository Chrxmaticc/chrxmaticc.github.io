import { ok } from "@/lib/api";
import { adminEnabled, requireAdmin } from "@/lib/admin";
import { spotifyConfigured } from "@/lib/spotify";
import { col, list } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Admin overview: stats, users, access keys and recent feedback. */
export async function GET() {
  const guard = await requireAdmin();
  if (guard) return guard;

  const [users, keys, feedback] = await Promise.all([
    list("users", 500),
    list("access_keys", 500),
    list("feedback", 200),
  ]);

  const userRows = await Promise.all(
    users.slice(0, 100).map(async (u: any) => {
      const [bots, activity] = await Promise.all([
        list(col(String(u.id), "bots"), 50),
        list(col(String(u.id), "activity"), 100),
      ]);
      const lastActivity = activity[0]?.createdAt || 0;
      return {
        id: String(u.id),
        email: String(u.email || ""),
        name: String(u.name || ""),
        createdAt: Number(u.createdAt) || 0,
        disabled: Boolean(u.disabled),
        keyUsed: String(u.keyUsed || ""),
        bots: bots.length,
        chats: activity.filter((x: any) => x.kind === "chat").length,
        lastActive: Math.max(lastActivity, Number(u.createdAt) || 0),
      };
    })
  );
  userRows.sort((a, b) => (b.lastActive || 0) - (a.lastActive || 0));

  const keyRows = keys
    .map((k: any) => ({
      key: String(k.key || k.id || ""),
      label: String(k.label || ""),
      note: String(k.note || ""),
      createdBy: String(k.createdBy || ""),
      createdByEmail: String(k.createdByEmail || ""),
      maxUses: Number(k.maxUses) || 1,
      uses: Number(k.uses) || 0,
      active: k.active !== false,
      locked: Boolean(k.locked),
      usedByEmail: String(k.usedByEmail || ""),
      usedAt: k.usedAt ? Number(k.usedAt) : 0,
      createdAt: Number(k.createdAt) || 0,
    }))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const feedbackRows = feedback.slice(0, 100).map((f: any) => ({
    id: String(f.id || ""),
    userEmail: String(f.userEmail || ""),
    botName: String(f.botName || ""),
    prompt: String(f.prompt || ""),
    reply: String(f.reply || ""),
    rating: f.rating === "down" ? "down" : "up",
    comment: String(f.comment || ""),
    model: String(f.model || ""),
    createdAt: Number(f.createdAt) || 0,
  }));

  return ok({
    stats: {
      users: users.length,
      usersActive: users.filter((u: any) => !u.disabled).length,
      keys: keyRows.length,
      keysUnused: keyRows.filter((k) => k.active && k.uses < k.maxUses).length,
      keysUsed: keyRows.filter((k) => k.uses > 0).length,
      bots: userRows.reduce((s, u) => s + u.bots, 0),
      chats: userRows.reduce((s, u) => s + u.chats, 0),
      feedbackUp: feedbackRows.filter((f) => f.rating === "up").length,
      feedbackDown: feedbackRows.filter((f) => f.rating === "down").length,
      database: Boolean(process.env.DATABASE_URL),
      admin: adminEnabled(),
      spotify: spotifyConfigured(),
      email: Boolean(process.env.RESEND_API_KEY),
    },
    users: userRows,
    keys: keyRows,
    feedback: feedbackRows,
  });
}
