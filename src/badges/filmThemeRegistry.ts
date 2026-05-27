import type { HorrorClassification } from "../types.js";

/**
 * Authoritative theme registry for the new badge system.
 *
 * The original `filmThemes.ts` was wired into the legacy 1200×300
 * compositor. This new registry is consumed by both the compact
 * 420×120 README badge and the cinematic 1200×300 poster, so we
 * keep it intentionally small and predictable.
 *
 * Mapping rules:
 *
 *   - The Cornetto trilogy and other landmarks each get a bespoke
 *     entry.
 *   - Every other score lives in a family (`ghost-story`,
 *     `crimson-gothic`, `infection`, …) and varies by motif, accent,
 *     and distress level — but never deviates from the family's
 *     base aesthetic.
 *   - Beyond Repair (raw > 100) lives in `industrial-failure`
 *     with the `REFUSED` stamp.
 */

export type FilmBadgeFamily =
  | "cornetto-clean"
  | "police-evidence"
  | "pub-alien"
  | "ghost-story"
  | "crimson-gothic"
  | "infection"
  | "folk-horror"
  | "cosmic"
  | "cave"
  | "public-information"
  | "industrial-failure";

export type FilmBadgeTexture =
  | "clean"
  | "vhs"
  | "paper"
  | "grain"
  | "crt"
  | "rust"
  | "nuclear";

export type FilmBadgeCertificateStyle =
  | "bbfc"
  | "case-file"
  | "pub-sign"
  | "warning"
  | "classified"
  | "rental";

export type FilmBadgeTypography =
  | "terminal"
  | "poster"
  | "government"
  | "slasher"
  | "folk"
  | "sci-fi";

export interface FilmBadgePalette {
  /** Outer background colour. */
  bg: string;
  /** Primary text colour. */
  fg: string;
  /** Main accent — score colour, motif highlight. */
  accent: string;
  /** Secondary accent — chips, stripes. */
  accent2: string;
  /** Used for stamps and warnings. */
  danger: string;
  /** Muted body / footnote text. */
  muted: string;
}

export interface FilmBadgeTheme {
  id: string;
  family: FilmBadgeFamily;
  palette: FilmBadgePalette;
  texture: FilmBadgeTexture;
  motif: string;
  icon: string;
  certificateStyle: FilmBadgeCertificateStyle;
  typography: FilmBadgeTypography;
  /**
   * 0..100 — how distressed/grungy the badge feels. Drives grain
   * opacity and stamp roughness.
   */
  distress: number;
  /** Small phrase shown as a stamp/sticker on the badge. */
  stamp: string;
  /** Cornetto / catastrophic markers. Optional. */
  rarityMarker?: string;
}

// ── Bespoke landmarks ───────────────────────────────────────────────────

const CORNETTO_CLEAN: FilmBadgeTheme = {
  id: "cornetto-clean",
  family: "cornetto-clean",
  palette: {
    bg: "#0a1a12",
    fg: "#dafbe1",
    accent: "#7dffb0",
    accent2: "#ff6a6a",
    danger: "#ff3a3a",
    muted: "#3a8a5a",
  },
  texture: "crt",
  motif: "zombie-hand",
  icon: "🍦",
  certificateStyle: "bbfc",
  typography: "terminal",
  distress: 12,
  stamp: "GOLD STANDARD",
  rarityMarker: "CORNETTO CLEAN",
};

const GREATER_GOOD: FilmBadgeTheme = {
  id: "greater-good",
  family: "police-evidence",
  palette: {
    bg: "#0b1426",
    fg: "#e8edff",
    accent: "#3a82ff",
    accent2: "#ff3a3a",
    danger: "#ff3a3a",
    muted: "#4a6a90",
  },
  texture: "paper",
  motif: "police-chevron",
  icon: "🚔",
  certificateStyle: "case-file",
  typography: "government",
  distress: 18,
  stamp: "PARISH WATCH",
  rarityMarker: "CORNETTO CLEAN",
};

const LAST_ORDERS: FilmBadgeTheme = {
  id: "last-orders",
  family: "pub-alien",
  palette: {
    bg: "#0a1822",
    fg: "#d4f0ff",
    accent: "#4ad7ff",
    accent2: "#b88dff",
    danger: "#ff7a3a",
    muted: "#3a6a82",
  },
  texture: "vhs",
  motif: "glowing-pint",
  icon: "🍺",
  certificateStyle: "pub-sign",
  typography: "poster",
  distress: 22,
  stamp: "LAST ORDERS",
  rarityMarker: "CORNETTO CLEAN",
};

const INFECTION_DETECTED: FilmBadgeTheme = {
  id: "infection-detected",
  family: "infection",
  palette: {
    bg: "#181004",
    fg: "#fde9c2",
    accent: "#ffd24a",
    accent2: "#ff3a3a",
    danger: "#ff3a3a",
    muted: "#7a5a18",
  },
  texture: "grain",
  motif: "biohazard",
  icon: "☣",
  certificateStyle: "warning",
  typography: "government",
  distress: 58,
  stamp: "QUARANTINE",
};

const HUNTED: FilmBadgeTheme = {
  id: "hunted",
  family: "infection",
  palette: {
    bg: "#0e140a",
    fg: "#d8e0c8",
    accent: "#8aa050",
    accent2: "#ff3a3a",
    danger: "#ff3a3a",
    muted: "#4a5a30",
  },
  texture: "grain",
  motif: "wolf-and-moon",
  icon: "🐺",
  certificateStyle: "warning",
  typography: "government",
  distress: 50,
  stamp: "FIELD KIT",
};

const YOU_OPENED_IT: FilmBadgeTheme = {
  id: "you-opened-it",
  family: "crimson-gothic",
  palette: {
    bg: "#100404",
    fg: "#f0d8b0",
    accent: "#ffd24a",
    accent2: "#ff2d2d",
    danger: "#ff2d2d",
    muted: "#7a4a18",
  },
  texture: "grain",
  motif: "puzzle-cube",
  icon: "⛓",
  certificateStyle: "classified",
  typography: "slasher",
  distress: 62,
  stamp: "OPEN THE BOX",
};

const STRANGE_RITUALS: FilmBadgeTheme = {
  id: "strange-rituals",
  family: "folk-horror",
  palette: {
    bg: "#1c1408",
    fg: "#3a2a10",
    accent: "#d8a64a",
    accent2: "#7a3a18",
    danger: "#7a3a18",
    muted: "#7a5a2a",
  },
  texture: "paper",
  motif: "wicker-sun",
  icon: "🌾",
  certificateStyle: "warning",
  typography: "folk",
  distress: 44,
  stamp: "PARISH NOTICE",
};

const SEEN_THINGS: FilmBadgeTheme = {
  id: "seen-things",
  family: "cosmic",
  palette: {
    bg: "#040208",
    fg: "#d8ccff",
    accent: "#ff3a3a",
    accent2: "#7a5aff",
    danger: "#ff3a3a",
    muted: "#3a2a5a",
  },
  texture: "grain",
  motif: "gravity-ring",
  icon: "✦",
  certificateStyle: "classified",
  typography: "sci-fi",
  distress: 66,
  stamp: "BEYOND HELP",
};

const TOO_DEEP: FilmBadgeTheme = {
  id: "too-deep",
  family: "cave",
  palette: {
    bg: "#0a0e14",
    fg: "#d8dce4",
    accent: "#ff8a3a",
    accent2: "#ff3a3a",
    danger: "#ff3a3a",
    muted: "#3a4258",
  },
  texture: "grain",
  motif: "cave-headlamp",
  icon: "⛏",
  certificateStyle: "warning",
  typography: "poster",
  distress: 70,
  stamp: "NO WAY OUT",
};

const NO_RECOVERY_PLAN: FilmBadgeTheme = {
  id: "no-recovery-plan",
  family: "public-information",
  palette: {
    bg: "#1a1408",
    fg: "#e8d8a8",
    accent: "#ff2d2d",
    accent2: "#e8d8a8",
    danger: "#ff2d2d",
    muted: "#7a5a2a",
  },
  texture: "nuclear",
  motif: "nuclear-trefoil",
  icon: "☢",
  certificateStyle: "classified",
  typography: "government",
  distress: 92,
  stamp: "NO RECOVERY PLAN",
};

const BEYOND_REPAIR_THEME: FilmBadgeTheme = {
  id: "beyond-repair",
  family: "industrial-failure",
  palette: {
    bg: "#1a0e08",
    fg: "#f0c890",
    accent: "#d8a04a",
    accent2: "#ff2d2d",
    danger: "#ff2d2d",
    muted: "#7a4a1a",
  },
  texture: "rust",
  motif: "broken-gear",
  icon: "⚙",
  certificateStyle: "classified",
  typography: "government",
  distress: 95,
  stamp: "REFUSED",
};

// ── Bespoke score map ───────────────────────────────────────────────────

const BESPOKE_BY_SCORE: Record<number, FilmBadgeTheme> = {
  0: CORNETTO_CLEAN,
  1: GREATER_GOOD,
  2: LAST_ORDERS,
  31: INFECTION_DETECTED,
  33: HUNTED,
  51: YOU_OPENED_IT,
  61: STRANGE_RITUALS,
  71: SEEN_THINGS,
  81: TOO_DEEP,
  100: NO_RECOVERY_PLAN,
};

// ── Family templates ────────────────────────────────────────────────────

interface FamilyTemplate {
  family: FilmBadgeFamily;
  palette: FilmBadgePalette;
  texture: FilmBadgeTexture;
  motifs: string[];
  certificateStyle: FilmBadgeCertificateStyle;
  typography: FilmBadgeTypography;
  /** Scores in this band fall into this family. */
  band: [number, number];
}

const FAMILY_TEMPLATES: FamilyTemplate[] = [
  {
    family: "cornetto-clean",
    palette: {
      bg: "#0a1a12",
      fg: "#dafbe1",
      accent: "#7dffb0",
      accent2: "#4ad7ff",
      danger: "#ff6a6a",
      muted: "#3a8a5a",
    },
    texture: "crt",
    motifs: ["zombie-hand", "police-chevron", "glowing-pint"],
    certificateStyle: "bbfc",
    typography: "terminal",
    band: [3, 10],
  },
  {
    family: "ghost-story",
    palette: {
      bg: "#0c0a18",
      fg: "#dad6f0",
      accent: "#9aa6ff",
      accent2: "#ff9bd4",
      danger: "#ff3a6a",
      muted: "#4a3a7a",
    },
    texture: "vhs",
    motifs: ["ghost", "candelabra", "crow-and-spire"],
    certificateStyle: "bbfc",
    typography: "poster",
    band: [11, 30],
  },
  {
    family: "infection",
    palette: {
      bg: "#181004",
      fg: "#fde9c2",
      accent: "#ffd24a",
      accent2: "#ff3a3a",
      danger: "#ff3a3a",
      muted: "#7a5a18",
    },
    texture: "grain",
    motifs: ["biohazard", "wolf-and-moon"],
    certificateStyle: "warning",
    typography: "government",
    band: [31, 50],
  },
  {
    family: "crimson-gothic",
    palette: {
      bg: "#100404",
      fg: "#f0d8b0",
      accent: "#ffd24a",
      accent2: "#ff2d2d",
      danger: "#ff2d2d",
      muted: "#7a4a18",
    },
    texture: "grain",
    motifs: ["puzzle-cube", "candelabra", "ghost"],
    certificateStyle: "classified",
    typography: "slasher",
    band: [51, 60],
  },
  {
    family: "folk-horror",
    palette: {
      bg: "#1c1408",
      fg: "#f0d8a4",
      accent: "#d8a64a",
      accent2: "#7a3a18",
      danger: "#7a3a18",
      muted: "#7a5a2a",
    },
    texture: "paper",
    motifs: ["wicker-sun", "crow-and-spire"],
    certificateStyle: "warning",
    typography: "folk",
    band: [61, 70],
  },
  {
    family: "cosmic",
    palette: {
      bg: "#040208",
      fg: "#d8ccff",
      accent: "#ff3a3a",
      accent2: "#7a5aff",
      danger: "#ff3a3a",
      muted: "#3a2a5a",
    },
    texture: "grain",
    motifs: ["gravity-ring", "puzzle-cube"],
    certificateStyle: "classified",
    typography: "sci-fi",
    band: [71, 80],
  },
  {
    family: "cave",
    palette: {
      bg: "#0a0e14",
      fg: "#d8dce4",
      accent: "#ff8a3a",
      accent2: "#ff3a3a",
      danger: "#ff3a3a",
      muted: "#3a4258",
    },
    texture: "grain",
    motifs: ["cave-headlamp", "wolf-and-moon"],
    certificateStyle: "warning",
    typography: "poster",
    band: [81, 90],
  },
  {
    family: "public-information",
    palette: {
      bg: "#1a1408",
      fg: "#e8d8a8",
      accent: "#ff2d2d",
      accent2: "#e8d8a8",
      danger: "#ff2d2d",
      muted: "#7a5a2a",
    },
    texture: "nuclear",
    motifs: ["nuclear-trefoil", "biohazard"],
    certificateStyle: "classified",
    typography: "government",
    band: [91, 100],
  },
];

const FAMILY_BY_ID: Record<FilmBadgeFamily, FamilyTemplate> = FAMILY_TEMPLATES.reduce(
  (acc, t) => ({ ...acc, [t.family]: t }),
  {} as Record<FilmBadgeFamily, FamilyTemplate>
);

// ── Lookup ──────────────────────────────────────────────────────────────

/**
 * Resolve the visual theme for any classification. Bespoke entries
 * win; everything else is derived from the score band's family
 * template, with the motif rotated by score so neighbouring scores
 * always pick different motifs.
 */
export function getBadgeTheme(cls: HorrorClassification): FilmBadgeTheme {
  if (cls.score > 100) return BEYOND_REPAIR_THEME;
  const bespoke = BESPOKE_BY_SCORE[cls.score];
  if (bespoke) return bespoke;

  const template = templateForScore(cls.score);
  const motifIdx = cls.score % template.motifs.length;
  const motif = template.motifs[motifIdx]!;

  // Distress climbs with the band. We map the score's position inside
  // the band to a 20..90 distress range.
  const bandSize = template.band[1] - template.band[0] || 1;
  const bandPos = (cls.score - template.band[0]) / bandSize;
  const distress = Math.round(20 + bandPos * 70);

  const stamp = familyStamp(template.family, cls.score);

  return {
    id: `family-${template.family}-${cls.score}`,
    family: template.family,
    palette: { ...template.palette },
    texture: template.texture,
    motif,
    icon: cls.emoji,
    certificateStyle: template.certificateStyle,
    typography: template.typography,
    distress,
    stamp,
    rarityMarker: rarityMarker(cls.rarity),
  };
}

/**
 * Public accessor for the family configuration. Used by tests and by
 * the gallery to render family filters.
 */
export function familyForScore(score: number): FamilyTemplate {
  return templateForScore(score);
}

function templateForScore(score: number): FamilyTemplate {
  for (const t of FAMILY_TEMPLATES) {
    if (score >= t.band[0] && score <= t.band[1]) return t;
  }
  // Fallback for scores at boundary or beyond — public information.
  return FAMILY_BY_ID["public-information"];
}

function familyStamp(family: FilmBadgeFamily, score: number): string {
  switch (family) {
    case "cornetto-clean":
      return "CORNETTO ADJACENT";
    case "ghost-story":
      return "UNSETTLED";
    case "infection":
      return "QUARANTINE";
    case "crimson-gothic":
      return "CURSED";
    case "folk-horror":
      return "PARISH NOTICE";
    case "cosmic":
      return "EVENT HORIZON";
    case "cave":
      return "NO WAY OUT";
    case "public-information":
      return score >= 95 ? "NO RECOVERY PLAN" : "WARNING";
    case "police-evidence":
      return "FOR THE GREATER GOOD";
    case "pub-alien":
      return "LAST ORDERS";
    case "industrial-failure":
      return "REFUSED";
  }
}

function rarityMarker(
  rarity: "legendary-clean" | "clean" | "mild" | "unsettling" | "grim" | "cursed" | "catastrophic"
): string {
  switch (rarity) {
    case "legendary-clean":
      return "CORNETTO CLEAN";
    case "clean":
      return "CLEAN";
    case "mild":
      return "MILD";
    case "unsettling":
      return "UNSETTLING";
    case "grim":
      return "GRIM";
    case "cursed":
      return "CURSED";
    case "catastrophic":
      return "CATASTROPHIC";
  }
}

// ── Achievement helper themes ───────────────────────────────────────────

/**
 * Map an achievement rarity into a `FilmBadgeTheme`-shaped object so
 * the same compositor can render achievement badges. Achievements
 * never claim to be a real classification, so they always get a
 * neutral palette with the rarity printed as the stamp.
 */
export function themeForAchievementRarity(
  rarity:
    | "common"
    | "uncommon"
    | "rare"
    | "cursed"
    | "legendary"
    | "illegal-after-watershed"
): FilmBadgeTheme {
  switch (rarity) {
    case "common":
      return {
        id: `achievement-${rarity}`,
        family: "ghost-story",
        palette: {
          bg: "#0a1416",
          fg: "#d6f0ec",
          accent: "#7ad1c2",
          accent2: "#ff6a6a",
          danger: "#ff6a6a",
          muted: "#3a6068",
        },
        texture: "vhs",
        motif: "ghost",
        icon: "✦",
        certificateStyle: "bbfc",
        typography: "poster",
        distress: 18,
        stamp: "COMMON",
      };
    case "uncommon":
      return {
        id: `achievement-${rarity}`,
        family: "ghost-story",
        palette: {
          bg: "#0a1024",
          fg: "#dfe4ff",
          accent: "#9aa6ff",
          accent2: "#ffd24a",
          danger: "#ffd24a",
          muted: "#4a5478",
        },
        texture: "vhs",
        motif: "candelabra",
        icon: "✦",
        certificateStyle: "bbfc",
        typography: "poster",
        distress: 24,
        stamp: "UNCOMMON",
      };
    case "rare":
      return {
        id: `achievement-${rarity}`,
        family: "crimson-gothic",
        palette: {
          bg: "#160a26",
          fg: "#f0e2ff",
          accent: "#c39bff",
          accent2: "#ff66cc",
          danger: "#ff66cc",
          muted: "#6a4a8a",
        },
        texture: "grain",
        motif: "puzzle-cube",
        icon: "★",
        certificateStyle: "classified",
        typography: "slasher",
        distress: 36,
        stamp: "RARE",
      };
    case "cursed":
      return {
        id: `achievement-${rarity}`,
        family: "infection",
        palette: {
          bg: "#1a0808",
          fg: "#fde0d4",
          accent: "#ff9b3a",
          accent2: "#ff3a3a",
          danger: "#ff3a3a",
          muted: "#6a3a18",
        },
        texture: "grain",
        motif: "biohazard",
        icon: "☣",
        certificateStyle: "warning",
        typography: "government",
        distress: 60,
        stamp: "CURSED",
      };
    case "legendary":
      return {
        id: `achievement-${rarity}`,
        family: "cornetto-clean",
        palette: {
          bg: "#16100a",
          fg: "#fff0c2",
          accent: "#ffd24a",
          accent2: "#ff6a3a",
          danger: "#ff6a3a",
          muted: "#7a5a18",
        },
        texture: "crt",
        motif: "wicker-sun",
        icon: "🍦",
        certificateStyle: "bbfc",
        typography: "terminal",
        distress: 14,
        stamp: "LEGENDARY",
      };
    case "illegal-after-watershed":
      return {
        id: `achievement-${rarity}`,
        family: "public-information",
        palette: {
          bg: "#040404",
          fg: "#ffe6e6",
          accent: "#ff2d2d",
          accent2: "#ff2d2d",
          danger: "#ff2d2d",
          muted: "#5a1a1a",
        },
        texture: "nuclear",
        motif: "nuclear-trefoil",
        icon: "⚠",
        certificateStyle: "classified",
        typography: "government",
        distress: 90,
        stamp: "ILLEGAL AFTER WATERSHED",
      };
  }
}
