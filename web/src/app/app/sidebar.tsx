"use client";

import Link from "next/link";
import { BotSigil, ChromedMark, Icon, type IconName } from "../icons";
import { SavedChats, type SavedChatMeta } from "./saved-chats";
import type { Bot, Tab } from "./shared";

// Main rows sit at the top; the rest are compact tiles so the menu stays tidy.
const NAV: { key: Tab; label: string; short: string; icon: IconName; group: "main" | "tools" }[] = [
  { key: "team", label: "Team mode", short: "Team", icon: "users", group: "main" },
  { key: "bots", label: "Bots", short: "Bots", icon: "bot", group: "main" },
  { key: "discord", label: "Discord", short: "Discord", icon: "hash", group: "main" },
  { key: "approvals", label: "Approvals", short: "Approvals", icon: "shield", group: "main" },
  { key: "activity", label: "Activity", short: "Activity", icon: "activity", group: "tools" },
  { key: "github", label: "GitHub sync", short: "GitHub", icon: "gitBranch", group: "tools" },
  { key: "email", label: "Email", short: "Email", icon: "mail", group: "tools" },
  { key: "music", label: "Music", short: "Music", icon: "music", group: "tools" },
  { key: "apps", label: "Apps", short: "Apps", icon: "layers", group: "tools" },
  { key: "plugins", label: "Plugins", short: "Plugins", icon: "sparkles", group: "tools" },
  { key: "memory", label: "Memory", short: "Memory", icon: "brain", group: "tools" },
  { key: "settings", label: "Settings", short: "Settings", icon: "sliders", group: "tools" },
];

/** Left sidebar: brand, nav, bot list, saved chats and the account foot. */
export function Sidebar(p: {
  bot: Bot | null;
  bots: Bot[];
  activeBot: string;
  tab: Tab;
  setTab: (t: Tab) => void;
  sideOpen: boolean;
  setSideOpen: (v: boolean) => void;
  pendingCount: number;
  onNewChat: () => void;
  onPickBot: (id: string) => void;
  onSetActiveBot: (id: string) => void;
  saved: { chats: SavedChatMeta[]; chatId: string; open: (id: string) => unknown; removeChat: (id: string) => unknown };
  status: any;
  onLogout: () => void;
}) {
  const saved = p.saved;
  const go = (t: Tab) => {
    p.setTab(t);
    p.setSideOpen(false);
  };
  const main = NAV.filter((n) => n.group === "main");
  const tools = NAV.filter((n) => n.group === "tools");
  return (
    <>
      <aside className={`side ${p.sideOpen ? "open" : ""}`}>
        <Link href="/" className="brand" title="chromed home">
          <ChromedMark size={34} />
          <div>
            <b>chromed</b>
            <small>ai · beta · unlimited</small>
          </div>
        </Link>
        <div className="nav">
          <button className="nav-new" onClick={p.onNewChat}>
            <Icon name="plus" size={16} /> new chat
            <kbd className="nav-kbd">/new</kbd>
          </button>
          {main.map((n) => (
            <button key={n.key} className={p.tab === n.key ? "on" : ""} onClick={() => go(n.key)}>
              <span className="ic"><Icon name={n.icon} size={17} /></span>
              <span>{n.label}</span>
              {n.key === "approvals" && p.pendingCount > 0 && <span className="badge">{p.pendingCount}</span>}
            </button>
          ))}
        </div>
        <div className="nav-tools-label">tools</div>
        <div className="nav-tools" role="group" aria-label="Tools">
          {tools.map((n) => (
            <button
              key={n.key}
              className={p.tab === n.key ? "on" : ""}
              onClick={() => go(n.key)}
              title={n.label}
              aria-label={n.label}
              aria-pressed={p.tab === n.key}
            >
              <span className="ic"><Icon name={n.icon} size={15} /></span>
              <span className="lbl">{n.short}</span>
            </button>
          ))}
        </div>
        <div className="side-sec">
          <span>Your bots ({p.bots.length})</span>
          <button onClick={() => go("bots")}>+ add</button>
        </div>
        <div className="botlist">
          {p.bots.length === 0 && <div className="dim side-empty">no bots yet. hit + add.</div>}
          {p.bots.map((b) => (
            <button key={b.id} className={`botitem ${p.bot?.id === b.id && p.tab === "chat" ? "on" : ""}`} onClick={() => p.onPickBot(b.id)}>
              <BotSigil name={b.name} size={28} />
              <span style={{ minWidth: 0, flex: 1 }}>
                <span className="nm">{b.name}</span>
                <span className="sub">{b.model} · {b.mode}</span>
              </span>
              <span className={`dot ${b.enabled === false ? "off" : ""}`} title={b.enabled === false ? "off" : "on"} />
            </button>
          ))}
        </div>
        <SavedChats
          chats={saved.chats}
          activeId={saved.chatId}
          onOpen={(id) => {
            const c = saved.chats.find((x) => x.id === id);
            if (c?.botId && c.botId !== p.activeBot && p.bots.some((b) => b.id === c.botId)) {
              p.onSetActiveBot(c.botId);
            }
            saved.open(id);
            p.setTab("chat");
            p.setSideOpen(false);
          }}
          onDelete={saved.removeChat}
        />
        <div className="side-foot">
          <span
            title={p.status.user?.email || ""}
            style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 120, color: "var(--muted)" }}
          >
            {p.status.user?.name || p.status.user?.email || "account"}
          </span>
          <a href="https://github.com/Chrxmaticc" target="_blank" rel="noreferrer">github</a>
          <button onClick={p.onLogout} title="Log out" aria-label="Log out"><Icon name="lock" size={14} /></button>
        </div>
      </aside>
      {p.sideOpen && <div className="scrim" onClick={() => p.setSideOpen(false)} />}
    </>
  );
}
