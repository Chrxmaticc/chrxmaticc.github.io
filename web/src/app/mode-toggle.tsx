"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { THEMES, themeInfo, type ThemeKey } from "@/lib/themes";
import { applyLook, ensureLookAttrs, paintLook, readLook, THEME_EVENT, type FontKey, type LookState } from "./theme";

/** Floating appearance picker. Works on the landing page, the app and the lock screen. */
export function ModeToggle() {
  const [look, setLook] = useState<LookState>({ theme: "skylight", font: "serif", cards: true });
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const st = readLook();
    paintLook(st, false);
    setLook(st);

    const onTheme = (e: Event) => {
      const d = (e as CustomEvent<LookState>).detail;
      if (d?.theme) setLook(d);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener(THEME_EVENT, onTheme);
    window.addEventListener("keydown", onKey);

    // Put the theme attributes on .app / .land / .lock whenever they mount or change.
    const obs = new MutationObserver(() => ensureLookAttrs());
    obs.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.removeEventListener(THEME_EVENT, onTheme);
      window.removeEventListener("keydown", onKey);
      obs.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const info = themeInfo(look.theme);
  const pick = (theme: ThemeKey) => applyLook({ theme }, { sync: true });
  const pickFont = (font: FontKey) => applyLook({ font });
  const pickCards = (cards: boolean) => applyLook({ cards });

  return (
    <div ref={wrapRef}>
      <button
        type="button"
        className="look-fab"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Theme, font and cards"
      >
        <span className="look-fab-dot" style={{ background: info.swatch }} />
        <span>{info.label}</span>
        <Icon name={open ? "chevronDown" : "sparkles"} size={13} />
      </button>

      {open && (
        <div className="look-panel" role="dialog" aria-label="Appearance">
          <div className="look-hd">
            <div>
              <b>appearance</b>
              <small>calm themes. pick what fits the light.</small>
            </div>
            <button type="button" className="look-close" onClick={() => setOpen(false)} aria-label="Close appearance">
              <Icon name="x" size={14} />
            </button>
          </div>

          <div className="look-grid">
            {THEMES.map((t) => (
              <button
                key={t.key}
                type="button"
                className={`look-opt ${look.theme === t.key ? "on" : ""}`}
                onClick={() => pick(t.key)}
                aria-pressed={look.theme === t.key}
                title={t.blurb}
              >
                <span className="look-dot" style={{ background: t.swatch }} />
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          <div className="look-row">
            <div>
              <b>font</b>
              <small>{look.theme === "skylight" ? "serif is the Skylight look" : "serif titles or clean sans"}</small>
            </div>
            <div className="look-seg" role="group" aria-label="Font">
              <button type="button" className={look.font === "serif" ? "on" : ""} onClick={() => pickFont("serif")} aria-pressed={look.font === "serif"}>
                serif
              </button>
              <button type="button" className={look.font === "sans" ? "on" : ""} onClick={() => pickFont("sans")} aria-pressed={look.font === "sans"}>
                sans
              </button>
            </div>
          </div>

          {look.theme === "skylight" && (
            <div className="look-row">
              <div>
                <b>start cards</b>
                <small>the orange and white paper notes on the landing page</small>
              </div>
              <div className="look-seg" role="group" aria-label="Start cards">
                <button type="button" className={look.cards ? "on" : ""} onClick={() => pickCards(true)} aria-pressed={look.cards}>
                  on
                </button>
                <button type="button" className={!look.cards ? "on" : ""} onClick={() => pickCards(false)} aria-pressed={!look.cards}>
                  off
                </button>
              </div>
            </div>
          )}

          <p className="look-note">
            Saved in this browser{look.theme !== "skylight" ? "" : " · clouds drift behind the whole Skylight theme"}. In the app, the theme is also saved to your account.
          </p>
        </div>
      )}
    </div>
  );
}
