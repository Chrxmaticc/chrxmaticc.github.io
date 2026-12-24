"use client";

// Saved chats: every finished turn is stored in the account database, listed in the sidebar,
// and loaded back after a refresh so the conversation is never lost.

import React, { useCallback, useEffect, useRef, useState } from "react";
import { api, type ChatMsg } from "./shared";
import { Icon } from "../icons";

export interface SavedChatMeta {
  id: string;
  title: string;
  botId?: string;
  botName?: string;
  updatedAt: number;
  createdAt?: number;
  count?: number;
}

function when(ts: number) {
  if (!ts) return "";
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

/** The last prompt in a chat, so Regenerate still works on a chat loaded from the database. */
export function lastAskFrom(messages: ChatMsg[]): { display: string; wire: string } | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.kind === "bot" && m.prompt) return { display: m.prompt, wire: m.prompt };
  }
  const u = [...messages].reverse().find((m) => m.kind === "user" && m.text);
  return u ? { display: u.text, wire: u.text } : null;
}

export function useSavedChats(opts: {
  enabled: boolean;
  messages: ChatMsg[];
  busy: boolean;
  botId?: string;
  botName?: string;
  onOpen: (messages: ChatMsg[]) => void;
}) {
  const { enabled, messages, busy, botId, botName, onOpen } = opts;
  const [chats, setChats] = useState<SavedChatMeta[]>([]);
  const [chatId, setChatId] = useState("");
  const [ready, setReady] = useState(false);
  const chatIdRef = useRef("");
  const lastSavedRef = useRef("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;
  const autoRef = useRef(false);

  const setActive = useCallback((id: string) => {
    chatIdRef.current = id;
    setChatId(id);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const d = await api("/api/chats");
      const list = (Array.isArray(d.chats) ? d.chats : []) as SavedChatMeta[];
      setChats(list);
      return list;
    } catch {
      return [] as SavedChatMeta[];
    }
  }, []);

  const open = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const d = await api(`/api/chats?id=${encodeURIComponent(id)}`);
        const loaded: ChatMsg[] = Array.isArray(d.messages) ? d.messages : [];
        setActive(id);
        lastSavedRef.current = JSON.stringify(loaded.filter((m) => !m.pending));
        onOpenRef.current(loaded);
        return true;
      } catch {
        return false;
      }
    },
    [setActive]
  );

  /** Point the saver at a chat made on the server (a finished background turn). */
  const adopt = useCallback(
    (id: string) => {
      if (id) setActive(id);
    },
    [setActive]
  );

  const reset = useCallback(() => {
    setActive("");
    lastSavedRef.current = "";
  }, [setActive]);

  const removeChat = useCallback(
    async (id: string) => {
      try {
        await api(`/api/chats?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      } catch {}
      setChats((cur) => cur.filter((c) => c.id !== id));
      if (chatIdRef.current === id) {
        setActive("");
        onOpenRef.current([]);
      }
    },
    [setActive]
  );

  const latestForBot = useCallback((id: string) => chats.find((c) => c.botId === id) || null, [chats]);

  // First load after login: open the newest saved chat, so old chats are right there.
  useEffect(() => {
    if (!enabled) {
      autoRef.current = false;
      return;
    }
    if (autoRef.current) return;
    autoRef.current = true;
    (async () => {
      const list = await refresh();
      if (list[0]) await open(list[0].id);
      setReady(true);
    })();
  }, [enabled, refresh, open]);

  // Save the chat when a turn finishes (not while it is still running).
  useEffect(() => {
    if (!enabled || busy) return;
    const clean = messages.filter((m) => !m.pending);
    if (!clean.some((m) => m.kind === "user")) return;
    const sig = JSON.stringify(clean);
    if (sig === lastSavedRef.current) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      try {
        const d = await api("/api/chats", {
          method: "POST",
          body: JSON.stringify({ id: chatIdRef.current || undefined, botId, botName, messages: clean }),
        });
        if (d.chat?.id) setActive(String(d.chat.id));
        lastSavedRef.current = sig;
        await refresh();
      } catch {}
    }, 450);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [enabled, busy, messages, botId, botName, refresh, setActive]);

  return { chats, chatId, open, reset, removeChat, latestForBot, refresh, ready, adopt };
}

export function SavedChats(props: {
  chats: SavedChatMeta[];
  activeId: string;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const { chats, activeId, onOpen, onDelete } = props;
  return (
    <>
      <div className="side-sec">
        <span>Saved chats ({chats.length})</span>
      </div>
      <div className="botlist">
        {chats.length === 0 && <div className="dim side-empty">no saved chats yet. send a message and it saves here.</div>}
        {chats.map((c) => (
          <div key={c.id} className={`botitem ${activeId === c.id ? "on" : ""}`} style={{ cursor: "default" }}>
            <button
              type="button"
              onClick={() => onOpen(c.id)}
              title={c.title}
              style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0, background: "none", border: 0, color: "inherit", textAlign: "left", font: "inherit", cursor: "pointer", padding: 0 }}
            >
              <span style={{ minWidth: 0, flex: 1 }}>
                <span className="nm">{c.title}</span>
                <span className="sub">{c.botName ? `${c.botName} · ` : ""}{when(c.updatedAt)}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => onDelete(c.id)}
              title="Delete chat"
              aria-label="Delete chat"
              style={{ background: "none", border: 0, color: "var(--muted)", cursor: "pointer", padding: 2, display: "inline-flex" }}
            >
              <Icon name="x" size={12} />
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
