import type { ThemeName } from "../types.js";

export interface Theme {
  name: ThemeName;
  /** Pretty label used in titles. */
  label: string;
  /** Page background. */
  background: string;
  /** Primary text. */
  text: string;
  /** Muted text. */
  muted: string;
  /** Card background. */
  surface: string;
  /** Accent (primary). */
  accent: string;
  /** Secondary accent (danger / dramatic). */
  danger: string;
  /** Heading font family. */
  headingFont: string;
  /** Body font family. */
  bodyFont: string;
  /** Optional extra CSS appended after base. */
  extraCss?: string;
  /** Background gradient for the score gauge. */
  gaugeGradient: string;
  /** Tagline shown under the title. */
  tagline: string;
}

/** CRT scanlines + film grain overlay shared across themes. */
const GRAIN_OVERLAY = `
  body::before {
    content: "";
    position: fixed; inset: 0; pointer-events: none;
    background:
      repeating-linear-gradient(0deg, rgba(0,0,0,0.18) 0 1px, transparent 1px 3px),
      radial-gradient(ellipse at center, transparent 60%, rgba(0,0,0,0.45) 100%);
    mix-blend-mode: multiply;
    z-index: 9999;
  }
  body::after {
    content: "";
    position: fixed; inset: 0; pointer-events: none;
    background-image: radial-gradient(rgba(255,255,255,0.04) 1px, transparent 1.2px);
    background-size: 3px 3px;
    opacity: 0.5;
    mix-blend-mode: overlay;
    z-index: 9998;
  }
`;

const THEMES: Record<ThemeName, Theme> = {
  /**
   * Terminal: CRT-green public-information aesthetic. Think NHS warning
   * pamphlet rendered on a VT100.
   */
  terminal: {
    name: "terminal",
    label: "TERMINAL",
    background: "#06140a",
    text: "#9bff8d",
    muted: "#3f7a3a",
    surface: "#08200d",
    accent: "#9bff8d",
    danger: "#ff5f5f",
    headingFont: "'IBM Plex Mono', 'Menlo', 'Consolas', monospace",
    bodyFont: "'IBM Plex Mono', 'Menlo', 'Consolas', monospace",
    extraCss: `${GRAIN_OVERLAY}
      h1 { text-shadow: 0 0 12px rgba(155,255,141,0.55); }
      .film-name { text-shadow: 0 0 18px rgba(155,255,141,0.35); }
    `,
    gaugeGradient: "linear-gradient(90deg,#1e4a1e,#9bff8d,#ff5f5f)",
    tagline: "// THIS IS A PUBLIC INFORMATION FILM • DO NOT PANIC",
  },

  /**
   * VHS: rental-shop trailer card. Magenta/cyan chroma bleed.
   */
  vhs: {
    name: "vhs",
    label: "VHS",
    background: "#0a0014",
    text: "#f1c0ff",
    muted: "#7f4fa3",
    surface: "#150029",
    accent: "#ff6ad5",
    danger: "#ffe16a",
    headingFont: "'Press Start 2P', 'Courier New', monospace",
    bodyFont: "'Courier New', monospace",
    extraCss: `${GRAIN_OVERLAY}
      h1 { text-shadow: 2px 0 #ff6ad5, -2px 0 #6affff, 0 0 10px rgba(255,106,213,0.6); }
      .film-name { text-shadow: 3px 0 #6affff, -3px 0 #ff6ad5, 0 0 14px rgba(255,106,213,0.5); }
      .cert-rating { background: #ffe16a; }
    `,
    gaugeGradient: "linear-gradient(90deg,#6affff,#ff6ad5,#ffe16a)",
    tagline: "PLEASE • BE • KIND • REWIND",
  },

  /**
   * Cosmic: folk-horror / Strange Rituals — burnt orange ritual aesthetic with
   * starless dark. Less American-cosmic, more rural-English-cosmic.
   */
  cosmic: {
    name: "cosmic",
    label: "PARISH",
    background: "#0b0606",
    text: "#f3dcc1",
    muted: "#8a6a52",
    surface: "#170b08",
    accent: "#ffb262",
    danger: "#ff7a3a",
    headingFont: "'Cinzel', 'Times New Roman', serif",
    bodyFont: "'Inter', system-ui, sans-serif",
    extraCss: `${GRAIN_OVERLAY}
      h1 { letter-spacing: 0.18em; text-transform: uppercase; }
      .film-name { font-style: normal; }
      body { background-image: radial-gradient(rgba(255,178,98,0.05) 1px, transparent 1.5px); background-size: 80px 80px; }
    `,
    gaugeGradient: "linear-gradient(90deg,#3a1a08,#ffb262,#ff7a3a)",
    tagline: "Summer's almost gone. So is the maintainer.",
  },

  /**
   * Slasher: crimson gothic studio horror — deep crimson velvet, gold
   * trim, gothic serif. Original homage to British studio horror
   * aesthetics, no franchise branding.
   */
  slasher: {
    name: "slasher",
    label: "CRIMSON",
    background: "#0c0303",
    text: "#fff0ec",
    muted: "#a06262",
    surface: "#1c0707",
    accent: "#ff2d2d",
    danger: "#ffd24a",
    headingFont: "'Cinzel', 'Times New Roman', serif",
    bodyFont: "'Inter', system-ui, sans-serif",
    extraCss: `${GRAIN_OVERLAY}
      h1 { font-weight: 400; letter-spacing: 0.05em; text-shadow: 0 0 12px rgba(255,45,45,0.7); }
      .film-name { font-weight: 700; }
      .title-card { box-shadow: inset 0 0 60px rgba(120,0,0,0.6); }
    `,
    gaugeGradient: "linear-gradient(90deg,#3a0606,#ff2d2d,#ffd24a)",
    tagline: "Crimson Studios presents — a Dependency in Velvet.",
  },
};

export function getTheme(name: ThemeName | string | undefined): Theme {
  if (!name) return THEMES.terminal;
  if ((THEMES as Record<string, Theme>)[name]) return (THEMES as Record<string, Theme>)[name]!;
  return THEMES.terminal;
}

export function listThemes(): ThemeName[] {
  return Object.keys(THEMES) as ThemeName[];
}
