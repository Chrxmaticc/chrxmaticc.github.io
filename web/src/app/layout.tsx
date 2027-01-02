import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./extra.css";
import "./polish.css";
import "./theme.css";
import "./ultracode.css";
import "./fresh.css";
import "./remake.css";
import "./themes.css";
import { ModeToggle } from "./mode-toggle";

export const metadata: Metadata = {
  title: "chromed — make it your own",
  description: "chromed is a free, unlimited ai with a real personality. run a squad of bots at once, sync with GitHub, send email, search the web, make images. invite-only beta, no tiers.",
};

export const viewport: Viewport = {
  themeColor: "#cfd2ee",
  colorScheme: "dark light",
  width: "device-width",
  initialScale: 1,
};

/** Pick the saved theme before first paint so the page does not flash the wrong look. */
const BOOT_THEME = `(function(){try{
var KEYS=["skylight","oled","dark","lightwhite","dusk","sage","sand"],LEG={gold:"dark",mono:"lightwhite",white:"lightwhite",black:"oled"};
var raw=localStorage.getItem("chromed.theme.v3");
var t=(raw&&KEYS.indexOf(raw)>=0)?raw:(raw&&LEG[raw])||"skylight";
var mode=(t==="skylight"||t==="lightwhite"||t==="sage"||t==="sand")?"light":"dark";
var f=localStorage.getItem("chromed.font.v1")==="sans"?"sans":"serif";
var c=localStorage.getItem("chromed.cards.v1")==="off"?"off":"on";
var d=document.documentElement;d.dataset.theme=t;d.dataset.mode=mode;d.dataset.font=f;d.dataset.cards=c;
}catch(e){var d=document.documentElement;d.dataset.theme="skylight";d.dataset.mode="light";d.dataset.font="serif";d.dataset.cards="on";}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="skylight" data-mode="light" data-font="serif" data-cards="on" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Geist:wght@300..900&family=Geist+Mono:wght@400..700&family=Newsreader:ital,opsz,wght@0,6..72,300..600;1,6..72,300..600&family=Plus+Jakarta+Sans:ital,wght@0,300..800;1,300..800&display=swap"
          rel="stylesheet"
        />
        <script dangerouslySetInnerHTML={{ __html: BOOT_THEME }} />
      </head>
      <body>
        <div className="sky-layer" aria-hidden="true">
          <div className="sky-glow" />
          <span className="cloud c1" />
          <span className="cloud c2" />
          <span className="cloud c3" />
          <span className="cloud c4" />
          <span className="cloud c5" />
          <span className="cloud c6" />
        </div>
        {children}
        <ModeToggle />
      </body>
    </html>
  );
}
