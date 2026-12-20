"use client";

// Hero art for the landing page. One big animated monochrome SVG with pointer parallax.

import React, { useCallback, useRef, useState } from "react";

export function HeroCore() {
  const ref = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const onMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width - 0.5) * 2;
    const y = ((e.clientY - r.top) / r.height - 0.5) * 2;
    setTilt({ x, y });
  }, []);

  const onLeave = useCallback(() => setTilt({ x: 0, y: 0 }), []);
  const tx = (m: number) => (tilt.x * m).toFixed(2);
  const ty = (m: number) => (tilt.y * m).toFixed(2);

  return (
    <div className="land-core" ref={ref} onPointerMove={onMove} onPointerLeave={onLeave} aria-hidden="true">
      <svg viewBox="0 0 640 640" className="land-core-svg" role="presentation">
        <defs>
          <radialGradient id="hc-bg" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#2a2a2a" stopOpacity="0.85" />
            <stop offset="55%" stopColor="#111111" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#050505" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="hc-sphere" cx="34%" cy="28%" r="78%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="18%" stopColor="#dedede" />
            <stop offset="42%" stopColor="#8a8a8a" />
            <stop offset="64%" stopColor="#2c2c2c" />
            <stop offset="84%" stopColor="#101010" />
            <stop offset="100%" stopColor="#4a4a4a" />
          </radialGradient>
          <radialGradient id="hc-hole" cx="42%" cy="36%" r="70%">
            <stop offset="0%" stopColor="#303030" />
            <stop offset="60%" stopColor="#0a0a0a" />
            <stop offset="100%" stopColor="#000000" />
          </radialGradient>
          <linearGradient id="hc-chrome" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="30%" stopColor="#7b7b7b" />
            <stop offset="55%" stopColor="#f2f2f2" />
            <stop offset="78%" stopColor="#4d4d4d" />
            <stop offset="100%" stopColor="#ffffff" />
          </linearGradient>
          <linearGradient id="hc-fade" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <filter id="hc-soft" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="12" />
          </filter>
          <filter id="hc-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
            <feComponentTransfer>
              <feFuncA type="linear" slope="0.18" />
            </feComponentTransfer>
          </filter>
          <path id="hc-ring-text" d="M 320,320 m -268,0 a 268,268 0 1,1 536,0 a 268,268 0 1,1 -536,0" />
        </defs>

        <circle cx="320" cy="320" r="300" fill="url(#hc-bg)" />

        {/* dotted globe */}
        <g transform={`translate(${tx(-6)} ${ty(-6)})`}>
          <circle cx="320" cy="320" r="248" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
          <ellipse cx="320" cy="320" rx="248" ry="84" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
          <ellipse cx="320" cy="320" rx="248" ry="168" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
          <ellipse cx="320" cy="320" rx="84" ry="248" fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="1" />
          <ellipse cx="320" cy="320" rx="168" ry="248" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
          <path d="M72 320h496M320 72v496" stroke="rgba(255,255,255,0.07)" strokeWidth="1" />
        </g>

        {/* rotating text ring */}
        <g className="hc-spin-slow" style={{ transformOrigin: "320px 320px" }}>
          <text fill="rgba(255,255,255,0.55)" fontSize="11" fontFamily="'JetBrains Mono', ui-monospace, monospace" letterSpacing="5.2">
            <textPath href="#hc-ring-text" startOffset="0">
              CHROMED AI · UNLIMITED · NO TIERS · NO LEASH · BETA · CHROMED AI · UNLIMITED · NO TIERS · NO LEASH · BETA ·
            </textPath>
          </text>
        </g>

        {/* tick ring */}
        <g className="hc-spin-rev" style={{ transformOrigin: "320px 320px" }}>
          <circle cx="320" cy="320" r="232" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="10" strokeDasharray="1.5 13.05" />
        </g>

        {/* orbit arcs */}
        <g transform={`translate(${tx(14)} ${ty(14)})`}>
          <g className="hc-spin-mid">
            <circle cx="320" cy="320" r="204" fill="none" stroke="url(#hc-chrome)" strokeWidth="2.5" strokeDasharray="310 170" strokeLinecap="round" />
            <circle cx="320" cy="320" r="204" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1" strokeDasharray="6 10" />
          </g>
        </g>

        {/* floating orbits */}
        <g transform={`translate(${tx(20)} ${ty(20)})`}>
          <g className="hc-orbit-a" style={{ transformOrigin: "320px 320px" }}>
            <circle cx="320" cy="116" r="6" fill="#fafafa" />
            <circle cx="320" cy="116" r="14" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
          </g>
          <g className="hc-orbit-b" style={{ transformOrigin: "320px 320px" }}>
            <rect x="112" y="312" width="16" height="16" rx="3" fill="none" stroke="#fafafa" strokeWidth="2" transform="rotate(45 120 320)" />
          </g>
          <g className="hc-orbit-c" style={{ transformOrigin: "320px 320px" }}>
            <circle cx="520" cy="320" r="3.5" fill="#d4d4d4" />
          </g>
        </g>

        {/* chrome sphere */}
        <g transform={`translate(${tx(10)} ${ty(10)})`}>
          <ellipse cx="320" cy="530" rx="150" ry="18" fill="#000" opacity="0.7" filter="url(#hc-soft)" />
          <circle cx="320" cy="320" r="150" fill="url(#hc-sphere)" />
          {/* horizon bands */}
          <path d="M175 300c40 26 80 38 145 38s105-12 145-38" fill="none" stroke="rgba(0,0,0,0.55)" strokeWidth="10" />
          <path d="M188 338c38 30 76 44 132 44s94-14 132-44" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="3" />
          <path d="M204 378c34 22 72 32 116 32s82-10 116-32" fill="none" stroke="rgba(0,0,0,0.5)" strokeWidth="8" />
          {/* inner eye */}
          <circle cx="320" cy="312" r="82" fill="url(#hc-hole)" stroke="url(#hc-chrome)" strokeWidth="7" />
          <circle cx="320" cy="312" r="62" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1" strokeDasharray="4 7" />
          <path d="M270 312a50 50 0 0 1 100 0" fill="none" stroke="url(#hc-chrome)" strokeWidth="9" strokeLinecap="round" />
          <circle cx="320" cy="332" r="14" fill="#f5f5f5" />
          <circle cx="320" cy="332" r="26" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
          {/* specular highlights */}
          <ellipse cx="262" cy="238" rx="42" ry="20" fill="#ffffff" opacity="0.2" transform="rotate(-32 262 238)" />
          <ellipse cx="252" cy="222" rx="12" ry="5" fill="#ffffff" opacity="0.7" transform="rotate(-32 252 222)" />
          <path d="M198 402a150 150 0 0 0 244 0" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="2" />
        </g>

        {/* crosshair marks */}
        <g stroke="rgba(255,255,255,0.4)" strokeWidth="1">
          <path d="M36 320h22M582 320h22M320 36v22M320 582v22" />
        </g>
        <circle cx="320" cy="320" r="300" fill="transparent" filter="url(#hc-grain)" opacity="0.5" />

        {/* corner labels */}
        <g fill="rgba(255,255,255,0.5)" fontFamily="'JetBrains Mono', ui-monospace, monospace" fontSize="10.5" letterSpacing="1.5">
          <text x="30" y="42">SYS.CHROMED / 001</text>
          <text x="610" y="42" textAnchor="end">BETA</text>
          <text x="30" y="608">NO TIERS</text>
          <text x="610" y="608" textAnchor="end">UNLIMITED</text>
        </g>
      </svg>
    </div>
  );
}

/** Small animated node graph used inside the bento grid. */
export function SquadGraph() {
  return (
    <svg viewBox="0 0 360 192" className="land-mini-svg" aria-hidden="true">
      <defs>
        <linearGradient id="sg-line" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="rgba(255,255,255,0.15)" />
          <stop offset="50%" stopColor="rgba(255,255,255,0.85)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0.15)" />
        </linearGradient>
      </defs>
      <g stroke="rgba(255,255,255,0.16)" strokeWidth="1">
        <path d="M40 22h280M40 48h280M40 74h280M40 100h280M40 126h280M40 152h280" strokeDasharray="2 7" />
      </g>
      {[22, 48, 74, 100, 126, 152].map((y, i) => (
        <g key={y}>
          <path
            d={`M74 90 C 130 90, 130 ${y}, 176 ${y}`}
            fill="none"
            stroke="url(#sg-line)"
            strokeWidth="1.6"
            className="sg-flow"
            style={{ animationDelay: `${i * 0.22}s` }}
          />
          <circle cx="56" cy={y} r="7" fill="#0a0a0a" stroke="#fafafa" strokeWidth="1.5" className="sg-node" style={{ animationDelay: `${i * 0.22}s` }} />
        </g>
      ))}
      <rect x="176" y="66" width="56" height="48" rx="12" fill="#fafafa" />
      <text x="204" y="95" textAnchor="middle" fontSize="14" fontWeight="800" fill="#050505" fontFamily="'JetBrains Mono', monospace">
        AI
      </text>
      <path d="M232 90h50" stroke="#fafafa" strokeWidth="2" strokeDasharray="5 5" className="sg-dash" />
      <rect x="282" y="60" width="60" height="60" rx="16" fill="#0a0a0a" stroke="#fafafa" strokeWidth="1.5" />
      <path d="M296 90l10 10 22-24" fill="none" stroke="#fafafa" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <text x="18" y="184" fontSize="9" letterSpacing="1.2" fill="rgba(255,255,255,0.5)" fontFamily="'JetBrains Mono', monospace">
        SIX BOTS · ONE PROMPT
      </text>
    </svg>
  );
}
