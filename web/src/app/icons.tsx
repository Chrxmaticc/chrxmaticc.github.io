// Monochrome SVG icon set. No emoji, no raster images.

import React from "react";
import { PFP_BRAILLE_ROWS } from "./portrait";

export type IconName =
  | "plus"
  | "chat"
  | "users"
  | "bot"
  | "shield"
  | "activity"
  | "gitBranch"
  | "github"
  | "mail"
  | "brain"
  | "sliders"
  | "lock"
  | "menu"
  | "x"
  | "arrowUp"
  | "arrowRight"
  | "square"
  | "copy"
  | "refresh"
  | "paperclip"
  | "search"
  | "image"
  | "sparkles"
  | "chevronDown"
  | "chevronRight"
  | "trash"
  | "edit"
  | "play"
  | "external"
  | "terminal"
  | "command"
  | "check"
  | "alert"
  | "clock"
  | "key"
  | "zap"
  | "globe"
  | "file"
  | "layers"
  | "cpu"
  | "thumbsUp"
  | "thumbsDown"
  | "pause"
  | "skip"
  | "back"
  | "music"
  | "hash"
  | "volume"
  | "shuffle"
  | "repeat";

const PATHS: Record<IconName, React.ReactNode> = {
  plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
  chat: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  users: <><circle cx="9" cy="7" r="3" /><path d="M3 21v-2a6 6 0 0 1 12 0v2" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /><path d="M21 21v-2a4 4 0 0 0-3-3.85" /></>,
  bot: <><rect x="4" y="8" width="16" height="12" rx="2" /><path d="M12 8V4" /><circle cx="12" cy="2.5" r="1" /><path d="M8 14h.01" /><path d="M16 14h.01" /><path d="M9 17h6" /></>,
  shield: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M9 12l2 2 4-4" /></>,
  activity: <path d="M22 12h-4l-3 9L9 3l-3 9H2" />,
  gitBranch: <><circle cx="6" cy="5" r="2.5" /><circle cx="6" cy="19" r="2.5" /><circle cx="18" cy="8" r="2.5" /><path d="M6 7.5v9" /><path d="M18 10.5c0 4-4 4-6 4H6" /></>,
  github: (
    <path
      fill="currentColor"
      stroke="none"
      d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56v-2.01c-3.2.7-3.87-1.36-3.87-1.36-.53-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.38-5.25 5.67.41.35.78 1.05.78 2.12v3.14c0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"
    />
  ),
  mail: <><rect x="2" y="4" width="20" height="16" rx="2" /><path d="M22 7l-10 6L2 7" /></>,
  brain: <><path d="M12 2l9 5-9 5-9-5 9-5z" /><path d="M3 12l9 5 9-5" /><path d="M3 17l9 5 9-5" /></>,
  sliders: <><path d="M4 21v-7" /><path d="M4 10V3" /><path d="M12 21v-9" /><path d="M12 8V3" /><path d="M20 21v-5" /><path d="M20 12V3" /><path d="M1 14h6" /><path d="M9 8h6" /><path d="M17 16h6" /></>,
  lock: <><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></>,
  menu: <><path d="M3 6h18" /><path d="M3 12h18" /><path d="M3 18h18" /></>,
  x: <><path d="M18 6L6 18" /><path d="M6 6l12 12" /></>,
  arrowUp: <><path d="M12 19V5" /><path d="M5 12l7-7 7 7" /></>,
  arrowRight: <><path d="M5 12h14" /><path d="M12 5l7 7-7 7" /></>,
  square: <rect x="6" y="6" width="12" height="12" rx="2" />,
  copy: <><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>,
  refresh: <><path d="M23 4v6h-6" /><path d="M1 20v-6h6" /><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10" /><path d="M1 14l4.64 4.36A9 9 0 0 0 20.49 15" /></>,
  paperclip: <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />,
  search: <><circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" /></>,
  image: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></>,
  sparkles: <><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z" /><path d="M19 3v4" /><path d="M17 5h4" /></>,
  chevronDown: <path d="M6 9l6 6 6-6" />,
  chevronRight: <path d="M9 18l6-6-6-6" />,
  trash: <><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></>,
  edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" /></>,
  play: <path d="M5 3l14 9-14 9V3z" />,
  external: <><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><path d="M15 3h6v6" /><path d="M10 14L21 3" /></>,
  terminal: <><path d="M4 17l6-6-6-6" /><path d="M12 19h8" /></>,
  command: <path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z" />,
  check: <path d="M20 6L9 17l-5-5" />,
  alert: <><circle cx="12" cy="12" r="10" /><path d="M12 8v4" /><path d="M12 16h.01" /></>,
  clock: <><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></>,
  key: <><circle cx="7.5" cy="15.5" r="5.5" /><path d="M21 2l-9.6 9.6" /><path d="M15.5 7.5l3 3L22 7l-3-3" /></>,
  zap: <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />,
  globe: <><circle cx="12" cy="12" r="10" /><path d="M2 12h20" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></>,
  layers: <><path d="M12 2l10 5-10 5L2 7l10-5z" /><path d="M2 12l10 5 10-5" /><path d="M2 17l10 5 10-5" /></>,
  cpu: <><rect x="5" y="5" width="14" height="14" rx="2" /><rect x="9" y="9" width="6" height="6" /><path d="M9 1v4" /><path d="M15 1v4" /><path d="M9 19v4" /><path d="M15 19v4" /><path d="M1 9h4" /><path d="M1 15h4" /><path d="M19 9h4" /><path d="M19 15h4" /></>,
  thumbsUp: <><path d="M7 10v12" /><path d="M15 5.88L14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88z" /></>,
  thumbsDown: <><path d="M17 14V2" /><path d="M9 18.12L10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88z" /></>,
  pause: <><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></>,
  skip: <><path d="M5 4l10 8-10 8V4z" /><path d="M19 5v14" /></>,
  back: <><path d="M19 20L9 12l10-8v16z" /><path d="M5 19V5" /></>,
  music: <><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></>,
  hash: <><path d="M4 9h16" /><path d="M4 15h16" /><path d="M10 3L8 21" /><path d="M16 3l-2 18" /></>,
  volume: <><path d="M11 5L6 9H2v6h4l5 4V5z" /><path d="M15.54 8.46a5 5 0 0 1 0 7.07" /><path d="M19.07 4.93a10 10 0 0 1 0 14.14" /></>,
  shuffle: <><path d="M16 3h5v5" /><path d="M4 20L21 3" /><path d="M21 16v5h-5" /><path d="M15 15l6 6" /><path d="M4 4l5 5" /></>,
  repeat: <><path d="M17 1l4 4-4 4" /><path d="M3 11V9a4 4 0 0 1 4-4h14" /><path d="M7 23l-4-4 4-4" /><path d="M21 13v2a4 4 0 0 1-4 4H3" /></>,
};

export function Icon({
  name,
  size = 18,
  className,
  strokeWidth = 1.75,
}: {
  name: IconName;
  size?: number;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}

/** Chromed pfp. Dark tile with the profile picture drawn in white braille text. */
export function ChromedMark({ size = 32, className }: { size?: number; className?: string }) {
  const rows = PFP_BRAILLE_ROWS.length;
  const fontSize = 9.6;
  const lineHeight = 10.4;
  const startY = (64 - rows * lineHeight) / 2 + fontSize * 0.8;
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect x="2" y="2" width="60" height="60" rx="15" fill="#0d0d10" stroke="rgba(255,255,255,0.24)" strokeWidth="1.4" />
      <text
        x="32"
        y={startY}
        textAnchor="middle"
        fill="#f7f3ea"
        stroke="#f7f3ea"
        strokeWidth="0.55"
        strokeLinejoin="round"
        fontSize={fontSize}
        fontWeight="400"
        fontFamily="'DejaVu Sans Mono', 'Apple Braille', 'Segoe UI Symbol', 'Noto Sans Symbols 2', monospace"
        style={{ whiteSpace: "pre" }}
      >
        {PFP_BRAILLE_ROWS.map((row, i) => (
          <tspan key={i} x="32" dy={i === 0 ? 0 : lineHeight}>
            {row}
          </tspan>
        ))}
      </text>
    </svg>
  );
}

/** Deterministic SVG sigil for a bot. The default chromed bot uses the text pfp; others use the first letter. */
export function BotSigil({ name, size = 32, className }: { name?: string; size?: number; className?: string }) {
  const clean = (name || "chromed").trim();
  if (!clean || clean.toLowerCase() === "chromed") return <ChromedMark size={size} className={className} />;
  const label = (clean.charAt(0) || "C").toUpperCase();
  const seed = [...clean].reduce((a, c) => a + c.charCodeAt(0), 0);
  const rot = (seed % 6) * 60;
  const dash = `${3 + (seed % 4)} ${4 + (seed % 3)}`;
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="38" height="38" rx="10" fill="#0f0f0f" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
      <g transform={`rotate(${rot} 20 20)`} stroke="rgba(255,255,255,0.32)" strokeWidth="1" fill="none">
        <circle cx="20" cy="20" r="14.5" strokeDasharray={dash} />
        <path d="M20 3.5v4M20 32.5v4M3.5 20h4M32.5 20h4" />
      </g>
      <text
        x="20"
        y="25.6"
        textAnchor="middle"
        fontSize="16"
        fontWeight="800"
        fill="#fafafa"
        fontFamily="'Geist Mono', ui-monospace, monospace"
      >
        {label}
      </text>
    </svg>
  );
}
