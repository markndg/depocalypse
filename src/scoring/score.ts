import type { HorrorScore, ScanResult, ScoreFactor } from "../types.js";
import {
  classifyByScore,
  nextBetter,
  nextWorse,
} from "./classificationTable.js";
import type { SupportedFeatures } from "../ecosystems/types.js";

export interface ScoreOptions {
  /** Score above which `--strict` exits non-zero. */
  threshold: number;
}

/**
 * Compute the horror score from a {@link ScanResult}. Deterministic:
 * same input produces the same output.
 *
 * v2.1: each factor is keyed to a {@link SupportedFeatures} flag. If the
 * scanner does not support that signal the factor contributes zero and
 * its detail explains why. This stops experimental scanners (Python /
 * Rust / Go) from awarding free points for absent data.
 *
 * Confidence floor: when {@link ScanResult.confidence} is not `"high"`
 * the clamped total is raised to at least `11`. This protects the
 * Cornetto Trilogy (0–2) from being earned on partial information —
 * the legendary-clean tier is reserved for full-confidence scans.
 *
 * The original calibration intent is preserved for JavaScript:
 *   - ≤ 10 unique packages
 *   - transitive ≤ direct + dev (ratio ≤ 1.0)
 *   - no duplicates, install scripts, suspicious names, exotic sources
 *   - no unknown licences, no deprecated heuristic matches
 *   - maximum depth ≤ 5
 *   - (when measured) node_modules ≤ ~50 MB
 */
export function computeScore(result: ScanResult, options: ScoreOptions): HorrorScore {
  const s = result.summary;
  const feats = result.supportedFeatures;
  const factors: ScoreFactor[] = [];

  const directTotal = s.directCount + s.devCount;

  factors.push(
    gated(
      "total-deps",
      "Total unique packages",
      feats.directDependencies,
      s.totalUniquePackages,
      () => smoothCurve(s.totalUniquePackages, 10, 0.01, 25),
      25,
      `${s.totalUniquePackages} unique packages installed`
    )
  );

  const ratio = directTotal === 0 ? 0 : s.transitiveCount / Math.max(directTotal, 1);
  factors.push(
    gated(
      "transitive-ratio",
      "Transitive bloat ratio",
      feats.transitiveDependencies,
      ratio,
      () => smoothCurve(ratio, 1, 0.3, 15),
      15,
      `${ratio.toFixed(1)}x transitive packages per direct dependency`
    )
  );

  factors.push(
    gated(
      "duplicates",
      "Duplicate installs",
      feats.duplicateDetection,
      s.duplicates.length,
      () => Math.min(s.duplicates.length * 1.2, 15),
      15,
      `${s.duplicates.length} package${s.duplicates.length === 1 ? "" : "s"} installed at multiple versions`
    )
  );

  const installScripts = s.installScriptPackages.length;
  factors.push(
    gated(
      "install-scripts",
      "Packages with install scripts",
      feats.installScripts,
      installScripts,
      () => Math.min(installScripts * 1.5, 10),
      10,
      `${installScripts} package${installScripts === 1 ? "" : "s"} run scripts on install`
    )
  );

  const exotic =
    s.gitSourcePackages.length + s.tarballSourcePackages.length + s.fileSourcePackages.length;
  factors.push(
    gated(
      "exotic-sources",
      "Git, tarball, or file-sourced packages",
      feats.exoticSources,
      exotic,
      () => Math.min(exotic * 3, 12),
      12,
      `${exotic} package${exotic === 1 ? "" : "s"} not from the registry`
    )
  );

  // Stale heuristic only fires for ecosystems whose scanner curates a list.
  // We piggyback on directDependencies as the gate so non-JS scanners
  // (which currently produce empty staleHeuristic arrays) contribute zero.
  factors.push(
    gated(
      "stale",
      "Known deprecated / retired packages",
      feats.directDependencies,
      s.staleHeuristic.length,
      () => Math.min(s.staleHeuristic.length * 4, 12),
      12,
      `${s.staleHeuristic.length} package${s.staleHeuristic.length === 1 ? "" : "s"} match retired-name heuristics`
    )
  );

  factors.push(
    gated(
      "depth",
      "Maximum dependency depth",
      feats.maxDepth,
      s.maxDepth,
      () => Math.min(Math.max(0, s.maxDepth - 5) * 1.5, 10),
      10,
      `nested up to ${s.maxDepth} levels deep`
    )
  );

  const nmMB =
    s.nodeModulesSize !== undefined ? s.nodeModulesSize / (1024 * 1024) : 0;
  factors.push(
    gated(
      "node-modules-size",
      "Install directory size on disk",
      feats.installDirSize && s.nodeModulesSize !== undefined,
      Math.round(nmMB),
      () => smoothCurve(nmMB, 50, 0.01, 10),
      10,
      s.nodeModulesSize === undefined
        ? "install directory not measured"
        : `${nmMB.toFixed(1)} MB on disk`
    )
  );

  factors.push(
    gated(
      "unknown-licenses",
      "Packages with no declared license",
      feats.licenseInfo,
      s.unknownLicenseCount,
      () => smoothCurve(s.unknownLicenseCount, 0, 0.05, 8),
      8,
      `${s.unknownLicenseCount} package${s.unknownLicenseCount === 1 ? "" : "s"} declare no license`
    )
  );

  factors.push(
    gated(
      "suspicious",
      "Suspicious package names",
      feats.directDependencies,
      s.suspiciousPackages.length,
      () => Math.min(s.suspiciousPackages.length * 1.5, 8),
      8,
      `${s.suspiciousPackages.length} name${s.suspiciousPackages.length === 1 ? "" : "s"} matched typo / risky-word heuristics`
    )
  );

  const rawTotal = round2(factors.reduce((sum, f) => sum + f.contribution, 0));
  let total = clampScore(rawTotal);

  // Confidence floor: only `high` confidence scans can earn Cornetto.
  let floorApplied = false;
  const FLOOR_MIN = 11;
  if (result.confidence !== "high" && total < FLOOR_MIN && rawTotal <= 100) {
    total = FLOOR_MIN;
    floorApplied = true;
  }

  // Beyond Repair (rawTotal > 100) is always honoured regardless of floor.
  const classification = classifyByScore(rawTotal > 100 ? rawTotal : total);
  const better = nextBetter(total);
  const worse = nextWorse(total);

  return {
    total,
    rawTotal,
    classification,
    nextBetter: better,
    nextWorse: worse,
    distanceToCornetto: classification.score > 100 ? 101 : total,
    isCornettoTier: total <= 2 && classification.score <= 2,
    isPerfectCornetto: total === 0 && classification.score === 0,
    factors,
    threshold: options.threshold,
    passed: total <= options.threshold,
    confidence: result.confidence,
    floorApplied,
  };
}

/**
 * Build a factor with feature-gating. When `supported` is false the
 * contribution is forced to zero and the detail line surfaces that
 * the signal was unavailable — never penalising the project for
 * something the scanner can't see.
 */
function gated(
  id: string,
  label: string,
  supported: boolean,
  value: number,
  compute: () => number,
  weight: number,
  detail: string
): ScoreFactor {
  if (!supported) {
    return {
      id,
      label,
      value,
      weight,
      contribution: 0,
      detail: "Not surfaced by this scanner (no penalty applied).",
    };
  }
  return {
    id,
    label,
    value,
    weight,
    contribution: Math.max(0, Math.min(weight, round2(compute()))),
    detail,
  };
}

/**
 * Compute the maximum points that could be earned given the supported
 * features. Useful for diagnostics and the "supported features" panel.
 */
export function maxScoreForFeatures(feats: SupportedFeatures): number {
  let max = 0;
  if (feats.directDependencies) max += 25 + 12 + 8; // total-deps, stale, suspicious
  if (feats.transitiveDependencies) max += 15;
  if (feats.duplicateDetection) max += 15;
  if (feats.installScripts) max += 10;
  if (feats.exoticSources) max += 12;
  if (feats.maxDepth) max += 10;
  if (feats.installDirSize) max += 10;
  if (feats.licenseInfo) max += 8;
  return max;
}

/**
 * Smooth, monotonic curve with an explicit free zone.
 *
 * - Returns 0 for `value <= min` (the "free zone": nothing wrong, no points).
 * - Approaches `weight` asymptotically as `value` grows above `min`.
 * - `k` controls how quickly contributions ramp up.
 */
function smoothCurve(value: number, min: number, k: number, weight: number): number {
  const x = value - min;
  if (x <= 0) return 0;
  const t = 1 - 1 / (1 + k * x);
  return Math.min(weight, t * weight);
}

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
