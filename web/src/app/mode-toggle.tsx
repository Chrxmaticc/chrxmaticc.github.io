"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Mode = "dark" | "light";

const FAB: React.CSSProperties = {
  position: "fixed",
  right: 18,
  bottom: 18,
  zIndex: 70,
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
  height: 36,
  padding: "0 13px",
  borderRadius: 999,
  border: "1px solid var(--border-2)",
  background: "var(--panel)",
  color: "var(--text)",
  font: "600 12px/1 var(--sans)",
  cursor: "pointer",
  boxShadow: "0 10px 26px -14px rgba(48, 40, 30, 0.35)",
};

/** Floating light/dark switch. Saves the choice in this browser and sets data-mode on the app shell. */
export function ModeToggle() {
  const [mode, setMode] = useState<Mode>("light");
  const modeRef = useRef<Mode>("light");
  const [host, setHost] = useState<Element | null>(null);

  useEffect(() => {
    let cur: Mode = "light";
    try {
      const v = localStorage.getItem("chromed.mode");
      if (v === "light" || v === "dark") cur = v;
    } catch {}
    modeRef.current = cur;
    setMode(cur);
    const apply = () => {
      const app = document.querySelector(".app");
      if (app) app.setAttribute("data-mode", modeRef.current);
      setHost((prev) => (prev === app ? prev : app));
    };
    apply();
    const obs = new MutationObserver(apply);
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, []);

  function toggle() {
    const next: Mode = mode === "light" ? "dark" : "light";
    modeRef.current = next;
    setMode(next);
    try {
      localStorage.setItem("chromed.mode", next);
    } catch {}
    const app = document.querySelector(".app");
    if (app) app.setAttribute("data-mode", next);
  }

  if (!host) return null;
  return createPortal(
    <button
      type="button"
      className="mode-fab"
      style={FAB}
      onClick={toggle}
      title={mode === "light" ? "Switch to dark mode" : "Switch to light mode"}
      aria-label="Switch light or dark mode"
    >
      {mode === "light" ? (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      ) : (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2" />
          <path d="M12 20v2" />
          <path d="M4.93 4.93l1.41 1.41" />
          <path d="M17.66 17.66l1.41 1.41" />
          <path d="M2 12h2" />
          <path d="M20 12h2" />
          <path d="M6.34 17.66l-1.41 1.41" />
          <path d="M19.07 4.93l-1.41 1.41" />
        </svg>
      )}
      <span>{mode === "light" ? "dark" : "light"}</span>
    </button>,
    host
  );
}
