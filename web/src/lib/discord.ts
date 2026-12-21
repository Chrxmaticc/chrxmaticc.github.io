// Discord bot bridge: links a web account to a Discord account and sends actions to the
// Chrxmee bot's HTTP bridge (/bridge).
// Env vars on Vercel: DISCORD_BOT_URL (bot public base URL) and DISCORD_BRIDGE_SECRET.
// On the bot host: the same DISCORD_BRIDGE_SECRET and CHROMED_WEB_URL (this site's URL).

import crypto from "node:crypto";
import { get, insert, remove, getSetting, setSetting } from "./store";

export interface DiscordLink {
  id: string;
  username: string;
  globalName?: string;
  avatar?: string;
  linkedAt: number;
}

interface LinkCodeDoc {
  code: string;
  userId: string;
  expiresAt: number;
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_MINUTES = 15;

export function botBase() {
  return String(process.env.DISCORD_BOT_URL || "").trim().replace(/\/+$/, "");
}

export function bridgeSecretSet() {
  return Boolean(process.env.DISCORD_BRIDGE_SECRET);
}

export function botConfigured() {
  return Boolean(botBase() && process.env.DISCORD_BRIDGE_SECRET);
}

/** Compare the secret header the bot sends with DISCORD_BRIDGE_SECRET. */
export function secretMatches(got: string | null | undefined) {
  const want = String(process.env.DISCORD_BRIDGE_SECRET || "");
  if (!want || !got) return false;
  const a = Buffer.from(String(got));
  const b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Send one action to the bot's /bridge endpoint. Never throws: failures come back as { ok: false }. */
export async function callBridge(action: string, payload: Record<string, unknown> = {}, timeoutMs = 15000): Promise<any> {
  const base = botBase();
  const secret = String(process.env.DISCORD_BRIDGE_SECRET || "");
  if (!base || !secret) {
    return {
      ok: false,
      error: "discord_not_setup",
      message:
        "the Discord bot bridge is not set up on this server yet. Add DISCORD_BOT_URL and DISCORD_BRIDGE_SECRET on Vercel, and the same DISCORD_BRIDGE_SECRET plus CHROMED_WEB_URL on the bot.",
    };
  }
  try {
    const res = await fetch(`${base}/bridge`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-chromed-secret": secret },
      body: JSON.stringify({ action, ...payload }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    const data: any = await res.json().catch(() => null);
    if (!data || typeof data !== "object") {
      return {
        ok: false,
        error: "bridge_bad_response",
        message: `the Discord bot bridge answered with HTTP ${res.status} but no JSON. Check DISCORD_BOT_URL.`,
      };
    }
    return data;
  } catch (e: any) {
    const why = e?.name === "TimeoutError" ? "timed out" : String(e?.message || e).slice(0, 120);
    return {
      ok: false,
      error: "bridge_unreachable",
      message: `could not reach the Discord bot (${why}). Check that the bot is running and DISCORD_BOT_URL is right.`,
    };
  }
}

export async function bridgePing() {
  return callBridge("ping", {}, 5000);
}

/* ── linked account ───────────────────────────────────── */

export async function getDiscordLink(userId: string): Promise<DiscordLink | null> {
  const v = await getSetting<DiscordLink | null>(userId, "discord", null);
  return v && v.id ? v : null;
}

export async function clearDiscordLink(userId: string): Promise<void> {
  const cur = await getDiscordLink(userId);
  await setSetting(userId, "discord", null);
  if (cur?.id) await remove("discord_users", cur.id);
}

/* ── link codes ───────────────────────────────────────── */

export async function makeLinkCode(userId: string) {
  const code = Array.from({ length: 6 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join("");
  const expiresAt = Date.now() + CODE_MINUTES * 60 * 1000;
  await insert("discord_link_codes", { code, userId, expiresAt }, code);
  return { code, expiresAt, minutes: CODE_MINUTES };
}

/** Called when the bot runs /link CODE. One Discord account maps to one Chromed account. */
export async function redeemLinkCode(
  rawCode: unknown,
  discord: { id?: string; username?: string; globalName?: string; avatar?: string }
): Promise<{ ok: true; user: { id: string; name: string }; linked: DiscordLink } | { ok: false; error: string }> {
  const code = String(rawCode || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  const id = String(discord.id || "").trim();
  const username = String(discord.username || "").trim().slice(0, 60);
  const avatarRaw = String(discord.avatar || "").trim();
  const avatar = /^https:\/\//i.test(avatarRaw) ? avatarRaw.slice(0, 300) : "";
  if (!/^\d{5,25}$/.test(id)) return { ok: false, error: "that is not a valid discord account id." };
  if (!/^[A-Z0-9]{4,12}$/.test(code)) {
    return { ok: false, error: "that link code is not valid. copy the code from Chromed → Apps → Discord." };
  }
  const doc = (await get("discord_link_codes", code)) as LinkCodeDoc | null;
  if (!doc || !doc.userId) {
    return { ok: false, error: "that link code is not valid or it was already used. make a new one in Chromed → Apps → Discord." };
  }
  if (Number(doc.expiresAt) < Date.now()) {
    await remove("discord_link_codes", code);
    return { ok: false, error: "that link code expired. make a new one in Chromed → Apps → Discord." };
  }
  const user = (await get("users", doc.userId)) as any;
  if (!user || user.disabled) {
    return { ok: false, error: "the Chromed account for that code no longer exists." };
  }
  // If this Discord account was linked to another Chromed account, unlink that one first.
  const prev = (await get("discord_users", id)) as any;
  if (prev?.userId && prev.userId !== doc.userId) await setSetting(prev.userId, "discord", null);

  const linked: DiscordLink = {
    id,
    username: username || "discord user",
    globalName: String(discord.globalName || "").trim().slice(0, 60),
    avatar,
    linkedAt: Date.now(),
  };
  await setSetting(doc.userId, "discord", linked);
  await insert("discord_users", { id, userId: doc.userId, username: linked.username, linkedAt: linked.linkedAt }, id);
  await remove("discord_link_codes", code);
  return { ok: true, user: { id: doc.userId, name: user.name || user.email?.split("@")[0] || "there" }, linked };
}
