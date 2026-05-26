import type { HorrorScore, ScanResult } from "../types.js";
import { composeBadge } from "./badgeCompositor.js";
import type { FilmTheme, VisualThemeId } from "./filmThemes.js";
import { renderAchievementReadmeBadge } from "./readmeBadge.js";
import { ACHIEVEMENT_RULES, type AchievementRule } from "./achievementRules.js";

/**
 * Achievement badge layer.
 *
 * Independent from the per-score collectible: achievements are awarded
 * based on actual scan metrics, not the score itself. They live in
 * `badges/achievement-*.svg` alongside the classification badges.
 *
 * Achievements are deterministic: same scan → same set of achievements,
 * same order, same SVG bytes. Each rule receives the {@link ScanResult}
 * and {@link HorrorScore} and either returns a populated
 * {@link AchievementBadge} or `null`.
 */

export type AchievementRarity =
  | "common"
  | "uncommon"
  | "rare"
  | "cursed"
  | "legendary"
  | "illegal-after-watershed";

export interface AchievementBadge {
  /** Stable kebab-case id, used as filename stem (`achievement-${id}`). */
  id: string;
  title: string;
  rarity: AchievementRarity;
  description: string;
  /** One-line "why this was earned" derived from actual metrics. */
  reason: string;
  /** The numeric/boolean facts that triggered the rule. */
  triggerMetrics: Record<string, unknown>;
  /** True only when the rule fired for this scan. */
  earned: boolean;
  /** Relative path to the achievement's SVG, set when written. */
  svgPath?: string;
  /** Visual identity used by the compositor (purely cosmetic). */
  visualThemeId: VisualThemeId;
  /** Emoji for terminal renderers and gallery cards. */
  emoji: string;
}

/**
 * Run every rule, returning earned and unearned achievements. The
 * caller decides what to do with the unearned ones (gallery shows
 * them locked; `badges.json` includes them with `earned: false`).
 */
export function computeAchievements(
  result: ScanResult,
  score: HorrorScore
): AchievementBadge[] {
  const out: AchievementBadge[] = [];
  for (const rule of ACHIEVEMENT_RULES) {
    out.push(applyRule(rule, result, score));
  }
  // Stable order: earned first (by rarity weight), then unearned (alphabetical).
  out.sort((a, b) => {
    if (a.earned !== b.earned) return a.earned ? -1 : 1;
    if (a.earned) {
      const rA = rarityWeight(a.rarity);
      const rB = rarityWeight(b.rarity);
      if (rA !== rB) return rB - rA;
    }
    return a.id.localeCompare(b.id);
  });
  return out;
}

function applyRule(
  rule: AchievementRule,
  result: ScanResult,
  score: HorrorScore
): AchievementBadge {
  const hit = rule.evaluate(result, score);
  if (hit) {
    return {
      id: rule.id,
      title: rule.title,
      rarity: rule.rarity,
      description: rule.description,
      reason: hit.reason,
      triggerMetrics: hit.metrics,
      earned: true,
      visualThemeId: rule.visualThemeId,
      emoji: rule.emoji,
    };
  }
  return {
    id: rule.id,
    title: rule.title,
    rarity: rule.rarity,
    description: rule.description,
    reason: "Not earned in this scan.",
    triggerMetrics: {},
    earned: false,
    visualThemeId: rule.visualThemeId,
    emoji: rule.emoji,
  };
}

function rarityWeight(r: AchievementRarity): number {
  switch (r) {
    case "common":
      return 1;
    case "uncommon":
      return 2;
    case "rare":
      return 3;
    case "cursed":
      return 4;
    case "legendary":
      return 5;
    case "illegal-after-watershed":
      return 6;
  }
}

const ACHIEVEMENT_RARITY_PALETTE: Record<AchievementRarity, FilmTheme["palette"]> = {
  common: {
    background: "#0a1416",
    surface: "#0f1f22",
    accent: "#7ad1c2",
    danger: "#ff6a6a",
    text: "#d6f0ec",
    muted: "#3a6068",
    stamp: "#7ad1c2",
  },
  uncommon: {
    background: "#0a1024",
    surface: "#101a36",
    accent: "#9aa6ff",
    danger: "#ffd24a",
    text: "#dfe4ff",
    muted: "#4a5478",
    stamp: "#ffd24a",
  },
  rare: {
    background: "#160a26",
    surface: "#221230",
    accent: "#c39bff",
    danger: "#ff66cc",
    text: "#f0e2ff",
    muted: "#6a4a8a",
    stamp: "#ff66cc",
  },
  cursed: {
    background: "#1a0808",
    surface: "#2a0a10",
    accent: "#ff9b3a",
    danger: "#ff3a3a",
    text: "#fde0d4",
    muted: "#6a3a18",
    stamp: "#ff3a3a",
  },
  legendary: {
    background: "#16100a",
    surface: "#241a0c",
    accent: "#ffd24a",
    danger: "#ff6a3a",
    text: "#fff0c2",
    muted: "#7a5a18",
    stamp: "#ffd24a",
  },
  "illegal-after-watershed": {
    background: "#040404",
    surface: "#0a0a0a",
    accent: "#ff2d2d",
    danger: "#ff2d2d",
    text: "#ffe6e6",
    muted: "#5a1a1a",
    stamp: "#ff2d2d",
  },
};

/**
 * Build the cosmetic {@link FilmTheme} for an achievement badge. The
 * compositor doesn't care that it's an achievement vs a classification
 * — same primitives, same layout — so we synthesise a film theme on
 * the fly.
 */
export function achievementTheme(a: AchievementBadge): FilmTheme {
  return {
    badgeSlug: `achievement-${a.id}`,
    title: a.title,
    score: 0,
    description: a.description,
    subtitle: a.rarity.replace(/-/g, " ").toUpperCase(),
    visualThemeId: a.visualThemeId,
    motif: motifForRarity(a.rarity, a.id),
    palette: ACHIEVEMENT_RARITY_PALETTE[a.rarity],
    icon: a.emoji,
    layout: "art-left-cinematic",
    certificate: certificateForRarity(a.rarity),
    rarity: rarityToHorror(a.rarity),
    distress: distressForRarity(a.rarity),
    patternDensity: 35,
    stamp: a.earned ? "EARNED" : "LOCKED",
  };
}

function motifForRarity(r: AchievementRarity, id: string): FilmTheme["motif"] {
  // A handful of rules want a specific motif; the rest pick by rarity.
  const idMotifs: Record<string, FilmTheme["motif"]> = {
    "proper-little-project": "vhs-reels",
    "dependency-necromancer": "candelabra",
    "national-infrastructure": "watchtower",
    "video-nasty": "broken-television",
    "technical-sorcery": "puzzle-cube",
    "downloaded-from-a-forum": "haunted-doll",
    "install-script-summoner": "biohazard",
    "northern-line": "monolith",
    "stackoverflow-folk-archive": "scarecrow",
    "left-pad-memorial-edition": "candelabra",
    "vhs-rental": "vhs-reels",
    "critical-pub-discussion": "glowing-pint",
    "cursed-but-efficient": "puzzle-cube",
    "corporate-seance": "candelabra",
  };
  return idMotifs[id] ?? (r === "legendary" ? "wicker-sun" : "broken-television");
}

function certificateForRarity(r: AchievementRarity): string {
  switch (r) {
    case "common":
      return "U";
    case "uncommon":
      return "PG";
    case "rare":
      return "12";
    case "cursed":
      return "18";
    case "legendary":
      return "R18";
    case "illegal-after-watershed":
      return "REFUSED";
  }
}

function distressForRarity(r: AchievementRarity): number {
  switch (r) {
    case "common":
      return 18;
    case "uncommon":
      return 28;
    case "rare":
      return 38;
    case "cursed":
      return 64;
    case "legendary":
      return 22;
    case "illegal-after-watershed":
      return 92;
  }
}

function rarityToHorror(
  r: AchievementRarity
): FilmTheme["rarity"] {
  switch (r) {
    case "common":
      return "mild";
    case "uncommon":
      return "mild";
    case "rare":
      return "unsettling";
    case "cursed":
      return "cursed";
    case "legendary":
      return "legendary-clean";
    case "illegal-after-watershed":
      return "catastrophic";
  }
}

/**
 * Render the **README-size (420×120)** achievement badge.
 *
 * v4 makes the README badge the primary collectible. The poster
 * size remains available via {@link renderAchievementPosterBadge}
 * for galleries and reports.
 */
export function renderAchievementBadge(a: AchievementBadge): string {
  return renderAchievementReadmeBadge({
    id: a.id,
    title: a.title,
    description: a.description,
    rarity: a.rarity,
    emoji: a.emoji,
    earned: a.earned,
  });
}

/**
 * Render the cinematic 1200×300 achievement poster. Used by the
 * gallery and the HTML report's "Collector poster" panel.
 */
export function renderAchievementPosterBadge(a: AchievementBadge): string {
  return composeBadge(achievementTheme(a), {
    brandLabel: "depocalypse · achievement",
    locked: !a.earned,
  });
}

/**
 * Build the on-disk `badges.json` payload — a stable, machine-readable
 * record of which achievements were earned and why.
 */
export interface BadgesJsonPayload {
  schemaVersion: 1;
  generatedAt: string;
  classification: {
    score: number;
    title: string;
    rarity: string;
    badgeSlug: string;
  };
  achievements: Array<{
    id: string;
    title: string;
    rarity: AchievementRarity;
    description: string;
    reason: string;
    earned: boolean;
    triggerMetrics: Record<string, unknown>;
    svgPath?: string;
  }>;
}

export function buildBadgesJson(
  score: HorrorScore,
  generatedAt: string,
  achievements: AchievementBadge[]
): BadgesJsonPayload {
  return {
    schemaVersion: 1,
    generatedAt,
    classification: {
      score: score.classification.score,
      title: score.classification.title,
      rarity: score.classification.rarity,
      badgeSlug: score.classification.badgeSlug,
    },
    achievements: achievements.map((a) => ({
      id: a.id,
      title: a.title,
      rarity: a.rarity,
      description: a.description,
      reason: a.reason,
      earned: a.earned,
      triggerMetrics: a.triggerMetrics,
      svgPath: a.svgPath,
    })),
  };
}
