import type { HorrorClassification } from "../types.js";

/**
 * Visual identity system for collectible badges.
 *
 * Every classification has a unique title and a unique score; this
 * module is the single source of truth for what those classifications
 * actually *look* like as 1200x300 SVG posters/stickers.
 *
 * A {@link FilmTheme} is the enriched record demanded by the spec
 * ("each classification entry must include badgeSlug, title, score,
 * description, visualThemeId, motif, palette, icon, layout"). Rather
 * than bloat the classification table with 101 hand-tuned visual
 * blocks, we *derive* the theme deterministically:
 *
 *   1. Specific landmark classifications get bespoke themes (Cornetto
 *      tier, Infection Detected, You Opened It, No Recovery Plan, etc.).
 *   2. Everything else falls back to a "visual family" rule derived
 *      from the classification palette and score band.
 *   3. The score within each family seeds palette rotation, distress
 *      intensity, pattern density and icon variation so that no two
 *      neighbouring badges look identical.
 *
 * The compositor in {@link ./badgeCompositor.ts} consumes a FilmTheme
 * and never reaches back into the classification table — making the
 * relationship one-way and testable.
 */

/** Identifier of a reusable SVG composition strategy. */
export type VisualThemeId =
  | "crt-terminal"
  | "police-evidence"
  | "pub-sign-neon"
  | "vhs-rental-sticker"
  | "bbfc-certificate"
  | "crimson-poster"
  | "folk-parchment"
  | "infection-warning"
  | "cosmic-void"
  | "public-information"
  | "industrial-failure-plate"
  | "nuclear-warning"
  | "battered-tape-spine"
  | "military-ration"
  | "puzzle-box"
  | "cave-map";

/** Identifier for the foreground motif drawn in the art panel. */
export type MotifId =
  | "zombie-hand"
  | "police-chevron"
  | "glowing-pint"
  | "biohazard"
  | "wolf-and-moon"
  | "puzzle-cube"
  | "wicker-sun"
  | "gravitational-ring"
  | "cave-headlamp"
  | "nuclear-trefoil"
  | "stamped-refused"
  | "vhs-reels"
  | "candelabra"
  | "broken-television"
  | "watchtower"
  | "crow-and-spire"
  | "petri-dish"
  | "scarecrow"
  | "monolith"
  | "fallout-shelter"
  | "rusted-gear"
  | "haunted-doll"
  | "tape-spine"
  | "bbfc-stamp";

/** Layout strategy for the 1200x300 frame. */
export type LayoutId =
  | "art-left-cinematic"
  | "evidence-strip"
  | "certificate-card"
  | "warning-tape"
  | "parchment-scroll"
  | "spine-label"
  | "control-room";

/** Concrete palette as resolved colours for the compositor. */
export interface ResolvedPalette {
  /** Page-fill colour. */
  background: string;
  /** Secondary panel surface (art panel, evidence card, etc.). */
  surface: string;
  /** Primary accent — title underline, stripes. */
  accent: string;
  /** Warning / score colour. */
  danger: string;
  /** Headline/text colour. */
  text: string;
  /** Muted text colour. */
  muted: string;
  /** Stamp / mark colour. */
  stamp: string;
}

/** Enriched, compositor-ready description of a single classification. */
export interface FilmTheme {
  /** Stable kebab-case slug from the classification (e.g. `score-000-cornetto-clean`). */
  badgeSlug: string;
  /** Film title. */
  title: string;
  /** Score (0..100 for normal, 101 for Beyond Repair). */
  score: number;
  /** Short description; rendered in the title block when it fits. */
  description: string;
  /** Subtitle / tagline. */
  subtitle: string;
  /** Which SVG composition strategy to use. */
  visualThemeId: VisualThemeId;
  /** Foreground motif drawn in the art panel. */
  motif: MotifId;
  /** Resolved palette (colours). */
  palette: ResolvedPalette;
  /** Emoji icon (kept for terminal fallback / gallery cards). */
  icon: string;
  /** Layout strategy. */
  layout: LayoutId;
  /** BBFC-style certificate label rendered on the badge. */
  certificate: string;
  /** Rarity tier carried over from the classification. */
  rarity: HorrorClassification["rarity"];
  /** 0..100 — how distressed/dirty the badge should look. */
  distress: number;
  /** Background pattern density 0..100 (scanlines, grain, halftone). */
  patternDensity: number;
  /** Optional stamp string overlaid on the art panel. */
  stamp?: string;
}

/**
 * Map specific known classifications to bespoke themes. Lookups are by
 * either the classification's `badgeSlug` or normalised title.
 *
 * The Cornetto tier (Cornetto Clean / Greater Good / Last Orders) MUST
 * get unique `visualThemeId`s — see test.
 */
const BESPOKE: Record<string, Partial<FilmTheme> & { visualThemeId: VisualThemeId }> = {
  "cornetto-clean": {
    visualThemeId: "crt-terminal",
    motif: "zombie-hand",
    layout: "control-room",
    palette: makePalette({
      background: "#031a08",
      surface: "#062612",
      accent: "#7dff8a",
      danger: "#ff4848",
      text: "#cfffcf",
      muted: "#3a8a55",
      stamp: "#ff4848",
    }),
    stamp: "GOLD STANDARD",
  },
  "greater-good": {
    visualThemeId: "police-evidence",
    motif: "police-chevron",
    layout: "evidence-strip",
    palette: makePalette({
      background: "#0a1a3a",
      surface: "#f5efe1",
      accent: "#1e3a8a",
      danger: "#c8102e",
      text: "#0a0a14",
      muted: "#5c5c70",
      stamp: "#c8102e",
    }),
    stamp: "PARISH WATCH",
  },
  "last-orders": {
    visualThemeId: "pub-sign-neon",
    motif: "glowing-pint",
    layout: "art-left-cinematic",
    palette: makePalette({
      background: "#0c0820",
      surface: "#160a36",
      accent: "#6affff",
      danger: "#ff6ad5",
      text: "#f5ecff",
      muted: "#6a6a90",
      stamp: "#ffe16a",
    }),
    stamp: "REPLACED",
  },
  "infection-detected": {
    visualThemeId: "infection-warning",
    motif: "biohazard",
    layout: "warning-tape",
    palette: makePalette({
      background: "#1a0d05",
      surface: "#f5c800",
      accent: "#0a0a0a",
      danger: "#c8102e",
      text: "#0a0a0a",
      muted: "#3a2a18",
      stamp: "#c8102e",
    }),
    stamp: "QUARANTINE",
  },
  hunted: {
    visualThemeId: "military-ration",
    motif: "wolf-and-moon",
    layout: "evidence-strip",
    palette: makePalette({
      background: "#0c180c",
      surface: "#1b2a16",
      accent: "#9bd17b",
      danger: "#d0a060",
      text: "#e6f0d8",
      muted: "#4c6042",
      stamp: "#d8d2b8",
    }),
    stamp: "FIELD ISSUE",
  },
  "you-opened-it": {
    visualThemeId: "puzzle-box",
    motif: "puzzle-cube",
    layout: "art-left-cinematic",
    palette: makePalette({
      background: "#0a0606",
      surface: "#16100a",
      accent: "#d4a017",
      danger: "#9c1414",
      text: "#f3e3b8",
      muted: "#6a4a18",
      stamp: "#d4a017",
    }),
    stamp: "OPEN THE BOX",
  },
  "strange-rituals": {
    visualThemeId: "folk-parchment",
    motif: "wicker-sun",
    layout: "parchment-scroll",
    palette: makePalette({
      background: "#1a1208",
      surface: "#e9d8a8",
      accent: "#8a3a18",
      danger: "#c8102e",
      text: "#2a1a08",
      muted: "#8a6a3a",
      stamp: "#7a2410",
    }),
    stamp: "PARISH NOTICE",
  },
  "seen-things": {
    visualThemeId: "cosmic-void",
    motif: "gravitational-ring",
    layout: "art-left-cinematic",
    palette: makePalette({
      background: "#02010a",
      surface: "#0a0418",
      accent: "#ff3a3a",
      danger: "#ff3a3a",
      text: "#ead8ff",
      muted: "#3a2a55",
      stamp: "#ff3a3a",
    }),
    stamp: "BEYOND HELP",
  },
  "too-deep": {
    visualThemeId: "cave-map",
    motif: "cave-headlamp",
    layout: "art-left-cinematic",
    palette: makePalette({
      background: "#0a0a10",
      surface: "#15151c",
      accent: "#ffd24a",
      danger: "#a01010",
      text: "#e8e4d8",
      muted: "#4a4a55",
      stamp: "#ffd24a",
    }),
    stamp: "NO SURFACE",
  },
  "no-recovery-plan": {
    visualThemeId: "nuclear-warning",
    motif: "nuclear-trefoil",
    layout: "certificate-card",
    palette: makePalette({
      background: "#160a05",
      surface: "#d8c8a8",
      accent: "#000000",
      danger: "#c8102e",
      text: "#0a0a0a",
      muted: "#4a3a2a",
      stamp: "#c8102e",
    }),
    stamp: "NO RECOVERY",
  },
  "beyond-repair": {
    visualThemeId: "industrial-failure-plate",
    motif: "stamped-refused",
    layout: "evidence-strip",
    palette: makePalette({
      background: "#0a0808",
      surface: "#2a201a",
      accent: "#b8762a",
      danger: "#c0392b",
      text: "#e6dccc",
      muted: "#6a584a",
      stamp: "#c0392b",
    }),
    stamp: "CANNOT BE REPAIRED",
  },
};

/**
 * Visual families assigned by classification palette. Each family
 * picks a `visualThemeId`, a base palette and a motif; the score
 * within the family modulates accent rotation and distress.
 */
interface Family {
  visualThemeId: VisualThemeId;
  layout: LayoutId;
  motifs: MotifId[];
  base: ResolvedPalette;
  /** Score range used to compute distress (0..100 within the family). */
  band: [number, number];
}

const FAMILIES: Record<HorrorClassification["palette"], Family> = {
  cornetto: {
    visualThemeId: "crt-terminal",
    layout: "control-room",
    motifs: ["zombie-hand", "police-chevron", "glowing-pint"],
    base: makePalette({
      background: "#041208",
      surface: "#0a2014",
      accent: "#7dff8a",
      danger: "#ff5252",
      text: "#cfffcf",
      muted: "#3a8a55",
      stamp: "#ff5252",
    }),
    band: [0, 2],
  },
  village: {
    visualThemeId: "vhs-rental-sticker",
    layout: "art-left-cinematic",
    motifs: ["vhs-reels", "candelabra", "broken-television", "haunted-doll"],
    base: makePalette({
      background: "#0a0e1a",
      surface: "#1a2638",
      accent: "#ff6ad5",
      danger: "#ffe16a",
      text: "#f0e8ff",
      muted: "#5a6a8a",
      stamp: "#ff6ad5",
    }),
    band: [3, 15],
  },
  folk: {
    visualThemeId: "folk-parchment",
    layout: "parchment-scroll",
    motifs: ["wicker-sun", "scarecrow", "crow-and-spire", "candelabra"],
    base: makePalette({
      background: "#1a1208",
      surface: "#e0c890",
      accent: "#7a2410",
      danger: "#a82010",
      text: "#2a1a08",
      muted: "#7a5a30",
      stamp: "#7a2410",
    }),
    band: [16, 30],
  },
  infection: {
    visualThemeId: "infection-warning",
    layout: "warning-tape",
    motifs: ["biohazard", "petri-dish", "broken-television"],
    base: makePalette({
      background: "#1a0d05",
      surface: "#e0b400",
      accent: "#0a0a0a",
      danger: "#c8102e",
      text: "#0a0a0a",
      muted: "#3a2a18",
      stamp: "#c8102e",
    }),
    band: [31, 50],
  },
  cosmic: {
    visualThemeId: "cosmic-void",
    layout: "art-left-cinematic",
    motifs: ["gravitational-ring", "monolith", "puzzle-cube", "cave-headlamp"],
    base: makePalette({
      background: "#04020e",
      surface: "#0a0420",
      accent: "#ff3a3a",
      danger: "#ff3a3a",
      text: "#dccdff",
      muted: "#3a2a55",
      stamp: "#ff3a3a",
    }),
    band: [51, 80],
  },
  industrial: {
    visualThemeId: "industrial-failure-plate",
    layout: "evidence-strip",
    motifs: ["rusted-gear", "stamped-refused", "broken-television"],
    base: makePalette({
      background: "#0a0808",
      surface: "#2a201a",
      accent: "#b8762a",
      danger: "#c0392b",
      text: "#e6dccc",
      muted: "#6a584a",
      stamp: "#c0392b",
    }),
    band: [81, 93],
  },
  "public-information": {
    visualThemeId: "public-information",
    layout: "certificate-card",
    motifs: ["fallout-shelter", "nuclear-trefoil", "watchtower"],
    base: makePalette({
      background: "#160a05",
      surface: "#d8c8a8",
      accent: "#000000",
      danger: "#c8102e",
      text: "#0a0a0a",
      muted: "#4a3a2a",
      stamp: "#c8102e",
    }),
    band: [94, 100],
  },
};

/**
 * Resolve the full visual theme for any classification, including the
 * hidden Beyond Repair tier.
 *
 * Determinism: same classification → same FilmTheme, every time.
 */
export function getFilmTheme(c: HorrorClassification): FilmTheme {
  const bespoke = BESPOKE[c.badgeSlug] ?? BESPOKE[slugKey(c.title)] ?? null;
  if (bespoke && bespoke.palette) {
    return finalise(c, {
      visualThemeId: bespoke.visualThemeId,
      motif: bespoke.motif ?? "vhs-reels",
      layout: bespoke.layout ?? "art-left-cinematic",
      palette: bespoke.palette,
      stamp: bespoke.stamp,
    });
  }

  const family = FAMILIES[c.palette];
  const [low, high] = family.band;
  // Pick a motif by stable rotation across the band; same score always
  // picks the same motif, so the badge is deterministic.
  const motif = family.motifs[(c.score - low) % family.motifs.length] ?? family.motifs[0]!;
  const palette = rotatePalette(family.base, c.score, low, high);
  return finalise(c, {
    visualThemeId: family.visualThemeId,
    motif,
    layout: family.layout,
    palette,
  });
}

function finalise(
  c: HorrorClassification,
  parts: {
    visualThemeId: VisualThemeId;
    motif: MotifId;
    layout: LayoutId;
    palette: ResolvedPalette;
    stamp?: string;
  }
): FilmTheme {
  return {
    badgeSlug: c.badgeSlug,
    title: c.title,
    score: c.score,
    description: c.description,
    subtitle: c.subtitle,
    visualThemeId: parts.visualThemeId,
    motif: parts.motif,
    palette: parts.palette,
    icon: c.emoji,
    layout: parts.layout,
    certificate: c.certificate,
    rarity: c.rarity,
    distress: distressFor(c.score),
    patternDensity: patternDensityFor(c.score),
    stamp: parts.stamp ?? defaultStampFor(c),
  };
}

/** Distress (0..100) rises monotonically with score but resets across families. */
function distressFor(score: number): number {
  if (score <= 2) return 4;
  if (score <= 10) return 12;
  if (score <= 25) return 28;
  if (score <= 45) return 46;
  if (score <= 65) return 62;
  if (score <= 85) return 78;
  if (score <= 100) return 92;
  return 100;
}

function patternDensityFor(score: number): number {
  if (score <= 2) return 18;
  if (score <= 25) return 30;
  if (score <= 65) return 55;
  if (score <= 100) return 80;
  return 90;
}

function defaultStampFor(c: HorrorClassification): string {
  switch (c.certificate) {
    case "U":
      return "PASSED";
    case "PG":
      return "ADVISORY";
    case "12":
      return "PARENTAL";
    case "15":
      return "UNSETTLING";
    case "18":
      return "STRONG";
    case "R18":
      return "RESTRICTED";
    case "REFUSED":
      return "REFUSED";
  }
}

/**
 * Rotate the family's accent hue and shift its surface luminance based
 * on score-within-band. Guarantees neighbouring badges in the same
 * family are visibly different without losing the family feel.
 */
function rotatePalette(
  base: ResolvedPalette,
  score: number,
  low: number,
  high: number
): ResolvedPalette {
  const span = Math.max(1, high - low);
  const t = (score - low) / span; // 0..1 inside the band
  return {
    background: shiftLuminance(base.background, t * -0.15),
    surface: shiftLuminance(base.surface, t * -0.1),
    accent: rotateHue(base.accent, (score % 360) * 0.6),
    danger: shiftLuminance(base.danger, t * -0.05),
    text: base.text,
    muted: base.muted,
    stamp: rotateHue(base.stamp, ((score * 13) % 360) * 0.4),
  };
}

/** Compose a partial palette into the full record. */
function makePalette(p: ResolvedPalette): ResolvedPalette {
  return { ...p };
}

function slugKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/['']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// ── Colour helpers ────────────────────────────────────────────────────────

function shiftLuminance(hex: string, delta: number): string {
  const { r, g, b } = parseHex(hex);
  const factor = 1 + delta;
  return toHex({
    r: clamp255(Math.round(r * factor)),
    g: clamp255(Math.round(g * factor)),
    b: clamp255(Math.round(b * factor)),
  });
}

function rotateHue(hex: string, degrees: number): string {
  const { r, g, b } = parseHex(hex);
  const { h, s, l } = rgbToHsl(r, g, b);
  const newH = (h + degrees / 360 + 1) % 1;
  const { r: nr, g: ng, b: nb } = hslToRgb(newH, s, l);
  return toHex({
    r: clamp255(Math.round(nr * 255)),
    g: clamp255(Math.round(ng * 255)),
    b: clamp255(Math.round(nb * 255)),
  });
}

function parseHex(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace("#", "");
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

function toHex({ r, g, b }: { r: number; g: number; b: number }): string {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function clamp255(n: number): number {
  return Math.max(0, Math.min(255, n));
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
        break;
      case gn:
        h = ((bn - rn) / d + 2) / 6;
        break;
      case bn:
        h = ((rn - gn) / d + 4) / 6;
        break;
    }
  }
  return { h, s, l };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  if (s === 0) return { r: l, g: l, b: l };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return { r: f(h + 1 / 3), g: f(h), b: f(h - 1 / 3) };
}
