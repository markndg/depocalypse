import type { HorrorClassification, HorrorScore, ThemeName } from "../types.js";
import {
  renderReadmeBadge as renderReadmeBadgeImpl,
  renderAchievementReadmeBadge,
  README_BADGE_HEIGHT,
  README_BADGE_WIDTH,
} from "../badges/readmeBadge.js";
import {
  renderPosterBadge as renderPosterBadgeImpl,
  POSTER_BADGE_HEIGHT,
  POSTER_BADGE_WIDTH,
} from "../badges/posterBadge.js";

/**
 * Top-level report-side badge API.
 *
 * v4 introduces two collectible sizes:
 *
 *   - README badge   420 × 120  — the new primary, embeddable artefact.
 *   - Poster badge  1200 × 300  — collectible / gallery / report.
 *
 * Earlier versions had a single `renderBadge` that always returned
 * the 1200×300 image. We keep the name for compatibility but it now
 * returns the README size by default; callers that explicitly want
 * the poster should use `renderPosterBadge`.
 */

export interface BadgeOptions {
  theme: ThemeName;
  /** Optional label override for the score column microcopy. */
  label?: string;
}

export {
  README_BADGE_HEIGHT,
  README_BADGE_WIDTH,
  POSTER_BADGE_HEIGHT,
  POSTER_BADGE_WIDTH,
};

/**
 * Default badge entry point — returns the compact README badge for
 * the current scan's score.
 */
export function renderBadge(score: HorrorScore, options: BadgeOptions = { theme: "terminal" }): string {
  void options; // Theme is informational for downstream copy; visuals come from the classification.
  return renderReadmeBadgeImpl({
    classification: score.classification,
    scoreShown: score.total,
  });
}

/**
 * Explicit poster (1200×300) renderer for the current scan's score.
 */
export function renderPosterBadge(score: HorrorScore, options: BadgeOptions = { theme: "terminal" }): string {
  void options;
  return renderPosterBadgeImpl({
    classification: score.classification,
    scoreShown: score.total,
  });
}

/**
 * Render a README-size badge for any classification (used by the
 * gallery to draw every score in the canon).
 */
export function renderClassificationReadmeBadge(
  classification: HorrorClassification,
  displayScore: number
): string {
  return renderReadmeBadgeImpl({
    classification,
    scoreShown: displayScore,
  });
}

/**
 * Render a poster-size badge for any classification.
 */
export function renderClassificationPosterBadge(
  classification: HorrorClassification,
  displayScore: number
): string {
  return renderPosterBadgeImpl({
    classification,
    scoreShown: displayScore,
  });
}

/**
 * Locked variant of the README badge. Same composition, but with a
 * full-frame darkening overlay and a `[ LOCKED ]` watermark. Used for
 * gallery entries the user has not earned.
 */
export function renderLockedReadmeBadge(classification: HorrorClassification): string {
  return renderReadmeBadgeImpl({
    classification,
    scoreShown: classification.score,
    locked: true,
  });
}

/**
 * Locked variant of the poster badge.
 */
export function renderLockedPosterBadge(classification: HorrorClassification): string {
  return renderPosterBadgeImpl({
    classification,
    scoreShown: classification.score,
    locked: true,
  });
}

// ── Achievement badges ──────────────────────────────────────────────────

export interface AchievementRenderInput {
  id: string;
  title: string;
  description: string;
  rarity:
    | "common"
    | "uncommon"
    | "rare"
    | "cursed"
    | "legendary"
    | "illegal-after-watershed";
  emoji: string;
  earned: boolean;
}

/**
 * Render an achievement badge at README size. Earned badges get the
 * full treatment; locked badges get the darkened overlay + watermark.
 */
export function renderAchievementBadgeReadme(input: AchievementRenderInput): string {
  return renderAchievementReadmeBadge(input);
}

// ── Backwards-compatible aliases (legacy callers) ───────────────────────

/**
 * Legacy alias used by older callers that wanted "a badge of this
 * classification". Defaults to the README size now.
 */
export function renderClassificationBadge(
  classification: HorrorClassification,
  displayScore: number,
  options: BadgeOptions = { theme: "terminal" }
): string {
  void options;
  return renderClassificationReadmeBadge(classification, displayScore);
}

/**
 * Legacy alias for the older `renderLockedBadge` used by gallery code
 * to render unlocked entries before v4.
 */
export function renderLockedBadge(
  classification: HorrorClassification,
  options: BadgeOptions = { theme: "terminal" }
): string {
  void options;
  return renderLockedReadmeBadge(classification);
}
