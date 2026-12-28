import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./extra.css";
import "./polish.css";
import "./theme.css";
import "./ultracode.css";
import "./fresh.css";
import { ModeToggle } from "./mode-toggle";

export const metadata: Metadata = {
  title: "chromed — ai, unlimited",
  description: "chromed is a free, unlimited ai with a real personality. many bots at once, GitHub sync, email, images. beta, no tiers.",
};

export const viewport: Viewport = {
  themeColor: "#f6f4ef",
  colorScheme: "light dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,800,900&display=swap" rel="stylesheet" />
        <link
          href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&family=Instrument+Serif:ital@0;1&display=swap"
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
