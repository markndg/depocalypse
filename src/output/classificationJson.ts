import type { HorrorClassification, HorrorScore } from "../types.js";

export interface ClassificationJsonPayload {
  schemaVersion: 2;
  rawScore: number;
  roundedScore: number;
  classification: HorrorClassification;
  nextBetterClassification: HorrorClassification | null;
  nextWorseClassification: HorrorClassification | null;
  /** Distance in score points from the current classification to score 0. */
  distanceToCornettoTier: number;
  /** True if the rounded score is 0, 1, or 2. */
  isCornettoTier: boolean;
  /** True only if the rounded score is exactly 0 (Cornetto Clean). */
  isPerfectCornetto: boolean;
  /** How trustworthy the score inputs are (from the scan). */
  scoreConfidence: HorrorScore["confidence"];
  /** True if score was raised because the scan was not high-confidence. */
  floorApplied: boolean;
}

/**
 * Build the v2 classification.json payload. Stable, deterministic JSON
 * intended to be committed in CI artifacts and consumed by dashboards
 * and badge gallery tooling.
 */
export function buildClassificationJson(score: HorrorScore): ClassificationJsonPayload {
  return {
    schemaVersion: 2,
    rawScore: score.rawTotal,
    roundedScore: score.total,
    classification: score.classification,
    nextBetterClassification: score.nextBetter,
    nextWorseClassification: score.nextWorse,
    distanceToCornettoTier: score.distanceToCornetto,
    isCornettoTier: score.isCornettoTier,
    isPerfectCornetto: score.isPerfectCornetto,
    scoreConfidence: score.confidence,
    floorApplied: score.floorApplied,
  };
}

export function renderClassificationJson(score: HorrorScore): string {
  return `${JSON.stringify(buildClassificationJson(score), null, 2)}\n`;
}
