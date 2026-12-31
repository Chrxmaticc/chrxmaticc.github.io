import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./extra.css";
import "./polish.css";
import "./theme.css";
import "./ultracode.css";
import "./fresh.css";
import "./remake.css";
import { ModeToggle } from "./mode-toggle";

export const metadata: Metadata = {
  title: "chromed — make it your own",
  description: "chromed is a free, unlimited ai with a real personality. run a squad of bots at once, sync with GitHub, send email, search the web, make images. invite-only beta, no tiers.",
};

export const viewport: Viewport = {
  themeColor: "#070707",
  colorScheme: "dark light",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Geist:wght@300..900&family=Geist+Mono:wght@400..700&family=Plus+Jakarta+Sans:ital,wght@0,300..800;1,300..800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        {children}
        <ModeToggle />
      </body>
    </html>
  );
}
