import type { Certificate, HorrorClassification } from "../types.js";
import {
  BRITISH_LEYLAND,
  CLASSIFICATION_TABLE,
  allClassifications,
  classifyByScore,
  nextBetter,
  nextWorse,
} from "./classificationTable.js";

export {
  BRITISH_LEYLAND,
  CLASSIFICATION_TABLE,
  allClassifications,
  classifyByScore,
  nextBetter,
  nextWorse,
};

/**
 * All public (non-hidden) classifications, ordered by score 0..100.
 * Provided for convenience; identical to {@link allClassifications}.
 */
export const CLASSIFICATIONS: HorrorClassification[] = allClassifications();

/**
 * Map a clamped 0–100 score and (optionally) a raw unclamped score to a
 * classification. If `rawScore` is provided and exceeds 100, the hidden
 * Beyond Repair tier is returned.
 *
 * v2: this now performs an exact-integer lookup against the 101-entry
 * table instead of a 10-tier banded match.
 */
export function classify(
  clampedScore: number,
  rawScore?: number
): HorrorClassification {
  return classifyByScore(rawScore ?? clampedScore);
}

/**
 * @deprecated The new HorrorClassification carries its certificate
 * directly. Kept as a small shim for any external callers that still
 * use the previous shape.
 */
export function certificateFor(
  classification: HorrorClassification
): { rating: Certificate; note: string } {
  return { rating: classification.certificate, note: noteFor(classification) };
}

function noteFor(c: HorrorClassification): string {
  switch (c.rarity) {
    case "legendary-clean":
      return "Clean code required. Probably unnatural.";
    case "clean":
      return "A modest tree. Tea remains available.";
    case "mild":
      return "Mildly unsettling. Suitable with biscuits.";
    case "unsettling":
      return "Cause for concern. Lights on.";
    case "grim":
      return "Things are getting worse.";
    case "cursed":
      return "Cursed code. Recommend a second opinion.";
    case "catastrophic":
      return c.score > 100
        ? "Not classified for public distribution. Print room only."
        : "Catastrophic. There is no recovery plan.";
  }
}
