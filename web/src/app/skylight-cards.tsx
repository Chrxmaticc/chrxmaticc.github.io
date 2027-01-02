"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "./icons";
import { applyLook, readLook, THEME_EVENT, type LookState } from "./theme";

/** Orange + white paper cards on the landing hero. Shown only in Skylight while cards are on. */
export function SkylightCards() {
  const [look, setLook] = useState<LookState | null>(null);

  useEffect(() => {
    const sync = (e?: Event) => {
      const d = (e as CustomEvent<LookState> | undefined)?.detail;
      setLook(d?.theme ? d : readLook());
    };
    sync();
    const onTheme = (e: Event) => sync(e);
    window.addEventListener(THEME_EVENT, onTheme);
    return () => window.removeEventListener(THEME_EVENT, onTheme);
  }, []);

  if (!look || look.theme !== "skylight") return null;

  if (!look.cards) {
    return (
      <div className="sky-cards-off">
        <button type="button" className="sky-cards-on-btn" onClick={() => applyLook({ cards: true })}>
          <Icon name="sparkles" size={13} /> show start cards
        </button>
      </div>
    );
  }

  return (
    <div className="sky-cards">
      <article className="sky-card orange">
        <span className="sky-card-kicker">chromed · beta</span>
        <h3>one box. whole engine.</h3>
        <p>Bots, Spotify in the browser, and your Discord server commands, all in one calm place.</p>
        <div className="sky-card-act">
          <Link href="/app" className="sky-card-link">
            open chromed <Icon name="arrowRight" size={14} />
          </Link>
          <button type="button" className="sky-card-hide" onClick={() => applyLook({ cards: false })}>
            hide cards
          </button>
        </div>
      </article>

      <article className="sky-card paper">
        <span className="sky-card-kicker">what&apos;s inside</span>
        <h3>lock in.</h3>
        <ul>
          <li>Music in this tab, with Spotify commands in chat</li>
          <li>All 97 Discord bot commands and the agent, in a channel you pick</li>
          <li>Skylight, OLED, Dark, Light White, Dusk, Sage and Sand</li>
        </ul>
        <div className="sky-card-act">
          <a href="#features" className="sky-card-link">
            see what it does <Icon name="arrowRight" size={14} />
          </a>
          <div className="sky-card-look" id="sky-look-slot" />
        </div>
      </article>
    </div>
  );
}
