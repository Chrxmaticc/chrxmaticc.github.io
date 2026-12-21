import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { botConfigured, bridgePing, callBridge, clearDiscordLink, getDiscordLink, makeLinkCode } from "@/lib/discord";

export const dynamic = "force-dynamic";

/** Discord connection state for this account. */
export async function GET() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const configured = botConfigured();
  const linked = await getDiscordLink(a.userId);
  let bot: any = null;
  if (configured) {
    const p = await bridgePing();
    bot = p.ok
      ? { online: true, ...(p.bot || {}), servers: p.servers ?? null }
      : { online: false, error: p.message || p.error || "the bot is offline" };
  }
  return ok({ configured, linked, bot });
}

/** Body: { action: "code" | "hi" | "ping" | "unlink" } */
export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const b = await body<{ action?: string }>(req);
  const action = String(b.action || "");
  if (action === "code") {
    if (!botConfigured()) return bad("the Discord bot bridge is not set up on this server yet");
    const c = await makeLinkCode(a.userId);
    return ok({ code: c.code, expiresAt: c.expiresAt, minutes: c.minutes, command: `/link ${c.code}` });
  }
  if (action === "unlink") {
    await clearDiscordLink(a.userId);
    return ok({ ok: true });
  }
  if (action === "ping") {
    return ok(await bridgePing());
  }
  if (action === "hi") {
    const linked = await getDiscordLink(a.userId);
    if (!linked) return bad("link your Discord account first");
    const r = await callBridge(
      "dm",
      {
        actor: linked.id,
        target: "me",
        message: "hey, it's chromed. the website and discord are linked now. say the word and i'll check out servers or run things for you.",
      },
      12000
    );
    return ok(r);
  }
  return bad("unknown discord action");
}

/** Disconnect the linked Discord account. */
export async function DELETE() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  await clearDiscordLink(a.userId);
  return ok({ ok: true });
}
