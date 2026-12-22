"use client";

import { BotSigil, Icon, type IconName } from "../icons";
import type { Bot } from "./shared";

export interface PaletteItem {
  cmd: string;
  hint: string;
  icon: IconName;
  usage: string;
}

/** Slash-command and @bot picker that floats above the chatbox. */
export function Palette(p: { slash: PaletteItem[]; bots: Bot[]; onCommand: (cmd: string) => void; onPickBot: (name: string) => void }) {
  return (
    <div className="palette" role="listbox">
      <div className="palette-hd">
        <span>{p.slash.length ? "commands" : "bots"}</span>
        <span><kbd>tab</kbd> pick · <kbd>esc</kbd> close</span>
      </div>
      {p.slash.length > 0 &&
        p.slash.map((s, i) => (
          <button
            type="button"
            key={s.cmd}
            role="option"
            aria-selected={i === 0}
            className={`palette-item ${i === 0 ? "on" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => p.onCommand(s.cmd)}
          >
            <span className="pi-icon"><Icon name={s.icon} size={16} /></span>
            <span className="pi-main">
              <b>{s.usage}</b>
              <small>{s.hint}</small>
            </span>
          </button>
        ))}
      {p.slash.length === 0 &&
        p.bots.map((b, i) => (
          <button
            type="button"
            key={b.id}
            role="option"
            aria-selected={i === 0}
            className={`palette-item ${i === 0 ? "on" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => p.onPickBot(b.name)}
          >
            <span className="pi-icon"><BotSigil name={b.name} size={26} /></span>
            <span className="pi-main">
              <b>{b.name}</b>
              <small>{b.model} · {b.mode}{b.enabled === false ? " · off" : ""}</small>
            </span>
          </button>
        ))}
    </div>
  );
}
