import type { HorrorClassification } from "../types.js";
import {
  composeBadge,
  BADGE_WIDTH,
  BADGE_HEIGHT,
} from "./badgeCompositor.js";
import { getFilmTheme } from "./filmThemes.js";

/**
 * Cinematic 1200×300 collectible poster.
 *
 * The poster is the "collector card" — too large for README embeds
 * but designed to look impressive in galleries, releases, and the
 * full HTML report. It reuses the existing 1200×300 compositor from
 * `badgeCompositor.ts`; this module is the public entry point and
 * stays decoupled from any callers that historically reached for
 * `renderBadge` to mean "the big one".
 */

export const POSTER_BADGE_WIDTH = BADGE_WIDTH; // 1200
export const POSTER_BADGE_HEIGHT = BADGE_HEIGHT; // 300

export interface PosterBadgeInput {
  classification: HorrorClassification;
  /** Numeric score displayed on the badge — handles raw > 100 overflow. */
  scoreShown: number;
  /** True when the badge represents an unearned classification. */
  locked?: boolean;
  /** Optional override for the small brand label at the foot. */
  brandLabel?: string;
}

export function renderPosterBadge(input: PosterBadgeInput): string {
  const theme = getFilmTheme(input.classification);
  return composeBadge(theme, {
    brandLabel: input.brandLabel ?? "depocalypse · lower is better",
    displayScore: input.scoreShown,
    locked: input.locked ?? false,
  });
}
