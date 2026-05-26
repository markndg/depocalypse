import type { ScanResult } from "../types.js";

/**
 * Stable identifier for a programming-language ecosystem. New entries
 * should be lowercase and short; treat them as enum keys at API
 * boundaries.
 */
export type EcosystemId = "javascript" | "python" | "rust" | "go" | "unknown";

/**
 * How confident a scanner is in the data it produced. Drives the score
 * floor (low/medium scans cannot earn the Cornetto Trilogy) and the
 * "Scanner confidence" panel in the report.
 *
 * - high   — full lockfile parse, complete dependency graph.
 * - medium — lockfile parsed but missing key signals (e.g. install scripts).
 * - low    — manifest-only or very partial; counts may be reasonable but graph is not.
 */
export type ScanConfidence = "high" | "medium" | "low";

/**
 * Capability matrix per ecosystem. Renderers use this to decide whether
 * to show a section ("Install scripts" is meaningless for Go) and the
 * scorer uses it to avoid penalising signals a scanner cannot see.
 *
 * Default for a field is "not supported". Each scanner sets what it
 * actually computes.
 */
export interface SupportedFeatures {
  directDependencies: boolean;
  devDependencies: boolean;
  transitiveDependencies: boolean;
  dependencyGraph: boolean;
  installScripts: boolean;
  licenseInfo: boolean;
  exoticSources: boolean;
  duplicateDetection: boolean;
  maxDepth: boolean;
  /** node_modules / .venv / target / GOPATH-style on-disk size. */
  installDirSize: boolean;
}

export const NO_SUPPORTED_FEATURES: SupportedFeatures = {
  directDependencies: false,
  devDependencies: false,
  transitiveDependencies: false,
  dependencyGraph: false,
  installScripts: false,
  licenseInfo: false,
  exoticSources: false,
  duplicateDetection: false,
  maxDepth: false,
  installDirSize: false,
};

/**
 * Result of {@link EcosystemScanner.detect}: enough information to
 * choose a primary scanner and to list candidates in the report.
 *
 * `files` lists the discovered manifest/lockfile paths (project-relative)
 * so the report can tell users exactly what was parsed. `additionalRoots`
 * is used by the monorepo path: each entry is a sub-directory that also
 * contains a manifest for this ecosystem.
 */
export interface EcosystemDetection {
  id: EcosystemId;
  displayName: string;
  /** Detection-time confidence (becomes the scan's initial confidence). */
  confidence: ScanConfidence;
  files: string[];
  rootPath: string;
  /** Other sub-roots discovered for the same ecosystem (monorepo). */
  additionalRoots: string[];
  /** Features this scanner will populate. */
  supportedFeatures: SupportedFeatures;
}

/**
 * A scan result, with ecosystem-aware metadata attached.
 *
 * Structurally identical to {@link ScanResult} so all existing
 * downstream renderers continue to work; in practice every
 * scanner produces one of these via {@link EcosystemScanner.scan}.
 */
export type EcosystemScanResult = ScanResult;

/**
 * Plugin-style scanner. Each language ecosystem ships one of these.
 * Scanners are pure and side-effect-free apart from filesystem reads.
 */
export interface EcosystemScanner {
  id: EcosystemId;
  displayName: string;
  /** Probe the working directory. Return null if not applicable. */
  detect(cwd: string): Promise<EcosystemDetection | null>;
  /** Produce a scan result. Should never throw for partial data; surface gaps via `missingSignals`. */
  scan(cwd: string, detection: EcosystemDetection): Promise<EcosystemScanResult>;
}
