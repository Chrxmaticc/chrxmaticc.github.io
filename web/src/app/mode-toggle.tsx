"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icons";
import { THEMES, themeInfo, type ThemeKey } from "@/lib/themes";
import { applyLook, ensureLookAttrs, paintLook, readLook, THEME_EVENT, type FontKey, type LookState } from "./theme";

const SLOT_ID = "sky-look-slot";

type PanelStyle = { top?: number; bottom?: number; left: number; width: number; maxHeight: number };

/** Theme + font + card picker. Floats in the corner, or sits tilted inside the "what's inside" card on the landing page. */
export function ModeToggle() {
  const [look, setLook] = useState<LookState>({ theme: "skylight", font: "serif", cards: true });
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [panelStyle, setPanelStyle] = useState<PanelStyle | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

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

    // Put theme attributes on .app / .land / .lock when they mount or change, and follow the card slot.
    const sync = () => {
      ensureLookAttrs();
      const el = document.getElementById(SLOT_ID);
      setSlot((prev) => (prev === el ? prev : el));
    };
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.body, { childList: true, subtree: true });

    return () => {
      window.removeEventListener(THEME_EVENT, onTheme);
      window.removeEventListener("keydown", onKey);
      obs.disconnect();
    };
  }, []);

  // The in-card panel is a body portal, so it always fits the viewport and stays upright.
  const placePanel = useCallback(() => {
    const b = btnRef.current?.getBoundingClientRect();
    if (!b) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 10;
    const width = Math.min(310, vw - margin * 2);
    const left = Math.max(margin, Math.min(vw - margin - width, b.right - width));
    const above = b.top - gap - margin;
    const below = vh - b.bottom - gap - margin;
    if (above >= below) {
      setPanelStyle({ bottom: Math.round(vh - b.top + gap), left: Math.round(left), width, maxHeight: Math.max(160, Math.min(560, Math.floor(above))) });
    } else {
      setPanelStyle({ top: Math.round(b.bottom + gap), left: Math.round(left), width, maxHeight: Math.max(160, Math.min(560, Math.floor(below))) });
    }
  }, []);

  useEffect(() => {
    if (!open || !slot) {
      setPanelStyle(null);
      return;
    }
    placePanel();
    const onResize = () => placePanel();
    const onScroll = () => placePanel();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    const land = document.querySelector(".land");
    land?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      land?.removeEventListener("scroll", onScroll);
    };
  }, [open, slot, placePanel]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (wrapRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const info = themeInfo(look.theme);
  const pick = (theme: ThemeKey) => applyLook({ theme }, { sync: true });
  const pickFont = (font: FontKey) => applyLook({ font });
  const pickCards = (cards: boolean) => applyLook({ cards });
  const inCard = Boolean(slot);

  const fab = (
    <button
      ref={btnRef}
      type="button"
      className={inCard ? "look-fab in-card" : "look-fab"}
      onClick={() => setOpen((v) => !v)}
      aria-expanded={open}
      aria-haspopup="dialog"
      title="Theme, font and cards"
    >
      <span className="look-fab-dot" style={{ background: info.swatch }} />
      <span>{info.label}</span>
      <Icon name={open ? "chevronDown" : "sparkles"} size={13} />
    </button>
  );

  const panelBody = (
    <>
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
    </>
  );

  if (inCard && slot) {
    return (
      <>
        {createPortal(
          <div ref={wrapRef} className="look-wrap in-card">
            {fab}
          </div>,
          slot
        )}
        {open &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              ref={panelRef}
              className="look-panel in-card free"
              style={panelStyle ?? { left: 12, bottom: 60, width: 310, maxHeight: 400 }}
              role="dialog"
              aria-label="Appearance"
            >
              {panelBody}
            </div>,
            document.body
          )}
      </>
    );
  }

  return (
    <div ref={wrapRef} className="look-wrap">
      {fab}
      {open && (
        <div ref={panelRef} className="look-panel" role="dialog" aria-label="Appearance">
          {panelBody}
        </div>
      )}
    </div>
  );
}
