"use client";

import Link from "next/link";
import { BotSigil, ChromedMark, Icon, type IconName } from "../icons";
import { SavedChats, type SavedChatMeta } from "./saved-chats";
import type { Bot, Tab } from "./shared";

const NAV: { key: Tab; label: string; icon: IconName }[] = [
  { key: "team", label: "Team mode", icon: "users" },
  { key: "bots", label: "Bots", icon: "bot" },
  { key: "approvals", label: "Approvals", icon: "shield" },
  { key: "activity", label: "Activity", icon: "activity" },
  { key: "github", label: "GitHub sync", icon: "gitBranch" },
  { key: "email", label: "Email", icon: "mail" },
  { key: "apps", label: "Apps", icon: "play" },
  { key: "memory", label: "Memory", icon: "brain" },
  { key: "settings", label: "Settings", icon: "sliders" },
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
          {NAV.map((n) => (
            <button key={n.key} className={p.tab === n.key ? "on" : ""} onClick={() => { p.setTab(n.key); p.setSideOpen(false); }}>
              <span className="ic"><Icon name={n.icon} size={17} /></span>
              <span>{n.label}</span>
              {n.key === "approvals" && p.pendingCount > 0 && <span className="badge">{p.pendingCount}</span>}
            </button>
          ))}
        </div>
        <div className="side-sec">
          <span>Your bots ({p.bots.length})</span>
          <button onClick={() => { p.setTab("bots"); p.setSideOpen(false); }}>+ add</button>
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
