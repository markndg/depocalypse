import type { Chastisement, HorrorScore, ScanResult } from "../types.js";

export interface JsonOutput {
  /** Stable schema version for downstream consumers. */
  schemaVersion: 1;
  scan: ScanResult;
  score: HorrorScore;
  chastisement: Chastisement;
}

/**
 * Serialize the scan into a stable JSON shape. The output is deterministic
 * for a given scan/score/chastisement input, suitable for CI and SBOM-like
 * downstream tooling.
 */
export function renderJson(
  result: ScanResult,
  score: HorrorScore,
  chast: Chastisement,
  pretty = true
): string {
  const payload: JsonOutput = {
    schemaVersion: 1,
    scan: result,
    score,
    chastisement: chast,
  };
  return pretty ? `${JSON.stringify(payload, null, 2)}\n` : `${JSON.stringify(payload)}\n`;
}
