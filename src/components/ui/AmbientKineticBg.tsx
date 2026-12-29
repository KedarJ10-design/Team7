'use client';

import React from 'react';

/**
 * AmbientKineticBg
 * Subtle, ultra-lightweight GPU-composited Flowing Kinetic Aero / Orbital Contour Lines
 * mounted fixed behind the entire application.
 *
 * Uses CSS variables (--kinetic-primary, --kinetic-bright, --kinetic-secondary) so it adapts
 * instantaneously between Light Mode (Emerald-Mint + Warm Copper) and Dark Mode
 * (Mercedes-AMG Petronas Turquoise + INEOS Crimson whisper), and pauses cleanly under
 * @media (prefers-reduced-motion: reduce).
 */
export function AmbientKineticBg() {
  return (
    <div
      className="ambient-kinetic-bg"
      aria-hidden="true"
      suppressHydrationWarning
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 0,
        overflow: 'hidden',
        backgroundImage: 'var(--mesh-bg)',
      }}
    >
      {/* Desktop Landscape Kinetic Aero SVG (> 768px) */}
      <svg
        className="kinetic-svg-desktop"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        suppressHydrationWarning
        style={{
          width: '100%',
          height: '100%',
        }}
      >
        <defs suppressHydrationWarning>
          <linearGradient
            id="kinetic-pulse-primary"
            x1="0%"
            y1="0%"
            x2="100%"
            y2="0%"
            suppressHydrationWarning
          >
            <stop offset="0%" stopColor="var(--kinetic-bright)" stopOpacity="0" suppressHydrationWarning />
            <stop offset="45%" stopColor="var(--kinetic-bright)" stopOpacity="0.62" suppressHydrationWarning />
            <stop offset="100%" stopColor="var(--kinetic-bright)" stopOpacity="0" suppressHydrationWarning />
          </linearGradient>
          <linearGradient
            id="kinetic-pulse-secondary"
            x1="0%"
            y1="100%"
            x2="100%"
            y2="0%"
            suppressHydrationWarning
          >
            <stop offset="0%" stopColor="var(--kinetic-secondary)" stopOpacity="0" suppressHydrationWarning />
            <stop offset="50%" stopColor="var(--kinetic-secondary)" stopOpacity="0.85" suppressHydrationWarning />
            <stop offset="100%" stopColor="var(--kinetic-secondary)" stopOpacity="0" suppressHydrationWarning />
          </linearGradient>
        </defs>

        {/* Faint concentric open orbital guide arcs in corners (echoing 3D astrolabe geometry) */}
        <g stroke="var(--kinetic-primary)" fill="none" suppressHydrationWarning>
          {/* Top-left corner orbital guide pair */}
          <path
            d="M 310 -35 A 345 345 0 0 1 -35 310"
            strokeWidth="1.15"
            opacity="0.12"
            suppressHydrationWarning
          />
          <path
            d="M 225 -35 A 260 260 0 0 1 -35 225"
            strokeWidth="1.05"
            strokeDasharray="6 11"
            opacity="0.09"
            suppressHydrationWarning
          />

          {/* Bottom-right corner orbital guide pair */}
          <path
            d="M 1100 935 A 375 375 0 0 1 1475 560"
            strokeWidth="1.15"
            opacity="0.12"
            suppressHydrationWarning
          />
          <path
            d="M 1190 935 A 285 285 0 0 1 1475 650"
            strokeWidth="1.05"
            strokeDasharray="5 10"
            opacity="0.09"
            suppressHydrationWarning
          />
        </g>

        {/* 7 graceful sweeping architectural Bezier curves / open orbital aero contours */}
        <g stroke="var(--kinetic-primary)" fill="none" suppressHydrationWarning>
          {/* Curve 1: Upper sweeping aero contour */}
          <path
            d="M -120 155 C 240 60, 560 245, 920 140 C 1180 65, 1340 120, 1560 72"
            strokeWidth="1.3"
            opacity="0.15"
            suppressHydrationWarning
          />
          {/* Curve 2: Mid-upper laminar ribbon */}
          <path
            d="M -140 285 C 210 185, 520 350, 890 250 C 1150 180, 1330 240, 1560 190"
            strokeWidth="1.15"
            opacity="0.12"
            suppressHydrationWarning
          />
          {/* Curve 3: Central horizon streamline */}
          <path
            d="M -100 445 C 290 340, 610 535, 980 415 C 1220 338, 1370 390, 1560 345"
            strokeWidth="1.4"
            opacity="0.16"
            suppressHydrationWarning
          />
          {/* Curve 4: Harmonic mid-lower flow */}
          <path
            d="M -120 570 C 260 475, 570 645, 940 535 C 1210 455, 1360 515, 1560 470"
            strokeWidth="1.1"
            opacity="0.11"
            suppressHydrationWarning
          />
          {/* Curve 5: Lower aero contour */}
          <path
            d="M -130 715 C 240 620, 580 790, 960 685 C 1230 610, 1380 665, 1560 620"
            strokeWidth="1.25"
            opacity="0.14"
            suppressHydrationWarning
          />
          {/* Curve 6: Ascending architectural orbital chord */}
          <path
            d="M -80 860 C 310 660, 740 460, 1540 240"
            strokeWidth="1.2"
            opacity="0.13"
            suppressHydrationWarning
          />
          {/* Curve 7: Opposing upper-to-lower orbital arc */}
          <path
            d="M 140 -60 C 480 180, 880 510, 1540 760"
            strokeWidth="1.15"
            opacity="0.11"
            suppressHydrationWarning
          />
        </g>

        {/* 3 slow drifting luminous primary energy pulse trails (20s, 26s, 32s) */}
        <g fill="none" strokeLinecap="round" suppressHydrationWarning>
          <path
            d="M -120 155 C 240 60, 560 245, 920 140 C 1180 65, 1340 120, 1560 72"
            pathLength={1000}
            stroke="url(#kinetic-pulse-primary)"
            strokeWidth="1.8"
            strokeDasharray="150 850"
            opacity="0.46"
            className="kinetic-pulse-path"
            style={{ animationDuration: '20s', animationDelay: '-4s' }}
            suppressHydrationWarning
          />
          <path
            d="M -100 445 C 290 340, 610 535, 980 415 C 1220 338, 1370 390, 1560 345"
            pathLength={1000}
            stroke="url(#kinetic-pulse-primary)"
            strokeWidth="2"
            strokeDasharray="170 830"
            opacity="0.48"
            className="kinetic-pulse-path"
            style={{ animationDuration: '26s', animationDelay: '-11s' }}
            suppressHydrationWarning
          />
          <path
            d="M -130 715 C 240 620, 580 790, 960 685 C 1230 610, 1380 665, 1560 620"
            pathLength={1000}
            stroke="url(#kinetic-pulse-primary)"
            strokeWidth="1.65"
            strokeDasharray="135 865"
            opacity="0.42"
            className="kinetic-pulse-path"
            style={{ animationDuration: '32s', animationDelay: '-19s' }}
            suppressHydrationWarning
          />

          {/* 1 ultra-delicate secondary pulse (warm copper in Light / INEOS crimson whisper in Dark) */}
          <path
            d="M -80 860 C 310 660, 740 460, 1540 240"
            pathLength={1000}
            stroke="url(#kinetic-pulse-secondary)"
            strokeWidth="1.5"
            strokeDasharray="115 885"
            opacity="0.24"
            className="kinetic-pulse-path"
            style={{ animationDuration: '28s', animationDelay: '-8s' }}
            suppressHydrationWarning
          />
        </g>
      </svg>

      {/* Mobile Portrait Kinetic Aero SVG (<= 768px) — framed for 5.3"–6.7" portrait phones */}
      <svg
        className="kinetic-svg-mobile"
        viewBox="0 0 430 932"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        suppressHydrationWarning
        style={{
          width: '100%',
          height: '100%',
        }}
      >
        <defs suppressHydrationWarning>
          <linearGradient
            id="kinetic-pulse-primary-m"
            x1="0%"
            y1="0%"
            x2="100%"
            y2="100%"
            suppressHydrationWarning
          >
            <stop offset="0%" stopColor="var(--kinetic-bright)" stopOpacity="0" suppressHydrationWarning />
            <stop offset="50%" stopColor="var(--kinetic-bright)" stopOpacity="0.82" suppressHydrationWarning />
            <stop offset="100%" stopColor="var(--kinetic-bright)" stopOpacity="0" suppressHydrationWarning />
          </linearGradient>
          <linearGradient
            id="kinetic-pulse-secondary-m"
            x1="0%"
            y1="100%"
            x2="100%"
            y2="0%"
            suppressHydrationWarning
          >
            <stop offset="0%" stopColor="var(--kinetic-secondary)" stopOpacity="0" suppressHydrationWarning />
            <stop offset="50%" stopColor="var(--kinetic-secondary)" stopOpacity="0.88" suppressHydrationWarning />
            <stop offset="100%" stopColor="var(--kinetic-secondary)" stopOpacity="0" suppressHydrationWarning />
          </linearGradient>
        </defs>

        {/* Portrait top-left & bottom-right orbital guide arcs (visible inside 430x932 frame) */}
        <g stroke="var(--kinetic-primary)" fill="none" suppressHydrationWarning>
          <path
            d="M 215 -18 A 232 232 0 0 1 -18 215"
            strokeWidth="1.4"
            opacity="0.24"
            suppressHydrationWarning
          />
          <path
            d="M 155 -18 A 172 172 0 0 1 -18 155"
            strokeWidth="1.2"
            strokeDasharray="6 10"
            opacity="0.20"
            suppressHydrationWarning
          />
          <path
            d="M 215 950 A 232 232 0 0 1 448 717"
            strokeWidth="1.4"
            opacity="0.24"
            suppressHydrationWarning
          />
          <path
            d="M 275 950 A 172 172 0 0 1 448 777"
            strokeWidth="1.2"
            strokeDasharray="5 9"
            opacity="0.20"
            suppressHydrationWarning
          />
        </g>

        {/* 5 portrait-framed sweeping aero contour curves */}
        <g stroke="var(--kinetic-primary)" fill="none" suppressHydrationWarning>
          <path
            d="M -40 165 C 110 95, 255 245, 470 140"
            strokeWidth="1.45"
            opacity="0.24"
            suppressHydrationWarning
          />
          <path
            d="M -40 355 C 130 275, 280 435, 470 325"
            strokeWidth="1.5"
            opacity="0.26"
            suppressHydrationWarning
          />
          <path
            d="M -40 545 C 120 470, 275 630, 470 520"
            strokeWidth="1.4"
            opacity="0.23"
            suppressHydrationWarning
          />
          <path
            d="M -40 745 C 130 675, 290 815, 470 715"
            strokeWidth="1.45"
            opacity="0.24"
            suppressHydrationWarning
          />
          <path
            d="M -25 880 C 125 650, 265 390, 455 110"
            strokeWidth="1.35"
            opacity="0.22"
            suppressHydrationWarning
          />
        </g>

        {/* 3 animated luminous mobile pulse trails */}
        <g fill="none" strokeLinecap="round" suppressHydrationWarning>
          <path
            d="M -40 165 C 110 95, 255 245, 470 140"
            pathLength={1000}
            stroke="url(#kinetic-pulse-primary-m)"
            strokeWidth="2.1"
            strokeDasharray="175 825"
            opacity="0.65"
            className="kinetic-pulse-path"
            style={{ animationDuration: '18s', animationDelay: '-3s' }}
            suppressHydrationWarning
          />
          <path
            d="M -40 545 C 120 470, 275 630, 470 520"
            pathLength={1000}
            stroke="url(#kinetic-pulse-primary-m)"
            strokeWidth="2.1"
            strokeDasharray="190 810"
            opacity="0.65"
            className="kinetic-pulse-path"
            style={{ animationDuration: '24s', animationDelay: '-10s' }}
            suppressHydrationWarning
          />
          <path
            d="M -25 880 C 125 650, 265 390, 455 110"
            pathLength={1000}
            stroke="url(#kinetic-pulse-secondary-m)"
            strokeWidth="1.9"
            strokeDasharray="150 850"
            opacity="0.46"
            className="kinetic-pulse-path"
            style={{ animationDuration: '28s', animationDelay: '-14s' }}
            suppressHydrationWarning
          />
        </g>
      </svg>
    </div>
  );
}
