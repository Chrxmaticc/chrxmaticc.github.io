import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { botConfigured, bridgePing, callBridge, clearDiscordLink, getDiscordLink, makeLinkCode } from "@/lib/discord";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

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

/**
 * Body: { action: "code" | "hi" | "ping" | "unlink" | "servers" | "channels" | "roles" | "commands" | "run_command" | "agent", ... }
 * commands / run_command / agent talk to the bot's /bridge endpoint as the linked Discord account.
 */
export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const b = await body<any>(req);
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

  const BRIDGE_ACTIONS = ["servers", "channels", "roles", "commands", "run_command", "agent"];
  if (BRIDGE_ACTIONS.includes(action)) {
    if (!botConfigured()) return bad("the Discord bot bridge is not set up on this server yet");
    const linked = await getDiscordLink(a.userId);
    if (!linked?.id) return bad("link your Discord account first");
    const actor = linked.id;
    const server = String(b.server || "").trim();
    const channel = String(b.channel || "").trim();

    if (action === "servers") {
      const r = await callBridge("my_servers", { actor }, 15000);
      if (!r.ok) return bad(r.message || "could not load your servers");
      return ok(r);
    }
    if (action === "commands") {
      const r = await callBridge("commands", { actor }, 15000);
      return ok(r);
    }
    if (action === "channels" || action === "roles") {
      if (!server) return bad("pick a server first");
      const r = await callBridge(action, { actor, server }, 15000);
      return ok(r);
    }
    if (action === "run_command") {
      const command = String(b.command || "").trim();
      if (!server || !channel || !command) return bad("pick a server, a channel and a command first");
      const r = await callBridge(
        "run_command",
        { actor, server, channel, command, args: String(b.args || "") },
        25000
      );
      return ok(r);
    }
    const prompt = String(b.prompt || "").trim();
    if (!server) return bad("pick a server first");
    if (!prompt) return bad("tell the agent what to change");
    const r = await callBridge(
      "agent_run",
      { actor, server, ...(channel ? { channel } : {}), prompt },
      58000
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
