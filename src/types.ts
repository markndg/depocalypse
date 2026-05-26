/**
 * Shared types for Depocalypse.
 *
 * All scan output is plain data: scanners produce a ScanResult, renderers
 * (terminal/json/html/badge) consume it. This keeps things deterministic
 * and easy to test.
 */

export type PackageManagerName =
  | "npm"
  | "pnpm"
  | "yarn"
  | "pip"
  | "poetry"
  | "uv"
  | "cargo"
  | "go"
  | "unknown";

export type DependencyKind = "prod" | "dev" | "optional" | "peer";

export type ThemeName = "terminal" | "vhs" | "cosmic" | "slasher";

export interface ScanOptions {
  cwd: string;
  noFun: boolean;
  measureNodeModules: boolean;
  /** ISO timestamp override. Useful for deterministic tests. */
  now?: string;
  /** Force a specific ecosystem instead of auto-picking the primary. */
  ecosystem?: import("./ecosystems/types.js").EcosystemId;
}

export interface PackageManifest {
  name?: string;
  version?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
  workspaces?: string[] | { packages?: string[] };
  license?: string | { type?: string };
}

export interface PackageNode {
  /** Lockfile path key, e.g. "node_modules/foo" or "node_modules/a/node_modules/b". "" is the root project. */
  path: string;
  name: string;
  version: string;
  resolved?: string;
  integrity?: string;
  isDev: boolean;
  isOptional: boolean;
  isPeer: boolean;
  isRoot: boolean;
  isWorkspace: boolean;
  hasInstallScript: boolean;
  isGitSource: boolean;
  isFileSource: boolean;
  isTarballSource: boolean;
  license?: string;
  /** Declared dependencies (name -> range). Used for graph edges. */
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
  peerDependencies: Record<string, string>;
  optionalDependencies: Record<string, string>;
}

export interface DependencyEdge {
  fromPath: string;
  toPath: string;
  depName: string;
  kind: DependencyKind;
}

export interface DuplicateGroup {
  name: string;
  versions: string[];
  count: number;
}

export interface BranchSummary {
  rootDependency: string;
  rootVersion: string;
  /** Count of unique transitive packages reachable from this direct dep (excluding itself). */
  size: number;
  topPackages: string[];
}

export interface PackageRef {
  name: string;
  version: string;
  path: string;
}

export interface SuspiciousPackage extends PackageRef {
  reasons: string[];
}

export interface ScanSummary {
  directCount: number;
  devCount: number;
  optionalCount: number;
  peerCount: number;
  /** Unique by name+version, excluding the project root and its workspace roots. */
  totalUniquePackages: number;
  /** Same but excluding direct dependencies. */
  transitiveCount: number;
  /** Includes duplicate installs (the raw node count). */
  totalNodes: number;
  duplicates: DuplicateGroup[];
  maxDepth: number;
  heaviestBranches: BranchSummary[];
  installScriptPackages: PackageRef[];
  gitSourcePackages: PackageRef[];
  tarballSourcePackages: PackageRef[];
  fileSourcePackages: PackageRef[];
  suspiciousPackages: SuspiciousPackage[];
  staleHeuristic: SuspiciousPackage[];
  /**
   * Informational only. Packages whose name is just one or two
   * characters (e.g. `ms`, `mz`). Useful curiosity, but not a real
   * risk signal in isolation — the scoring engine ignores this list.
   */
  tersePackages: SuspiciousPackage[];
  licenseSummary: Record<string, number>;
  unknownLicenseCount: number;
  /** Bytes. Only set when node_modules exists and measurement is enabled. */
  nodeModulesSize?: number;
  /** Bytes. */
  lockfileSize: number;
}

export interface ScanResult {
  cwd: string;
  /** Tooling identifier (npm, pnpm, poetry, cargo, ...). */
  packageManager: PackageManagerName;
  /** Stable ecosystem id ("javascript", "python", "rust", "go", ...). */
  ecosystem: import("./ecosystems/types.js").EcosystemId;
  /** Human-friendly ecosystem label, e.g. "JavaScript / TypeScript". */
  ecosystemDisplayName: string;
  /** How much of the dependency picture the scanner could actually see. */
  confidence: import("./ecosystems/types.js").ScanConfidence;
  /** Capability matrix; lets renderers/scorer know what is available. */
  supportedFeatures: import("./ecosystems/types.js").SupportedFeatures;
  /** Human-friendly notes about gaps in the result (e.g. "no transitive graph for Go"). */
  missingSignals: string[];
  /** All ecosystems detected in this cwd. Useful for monorepos. */
  detectedEcosystems: import("./ecosystems/types.js").EcosystemDetection[];
  lockfileName?: string;
  lockfileVersion?: number;
  rootName?: string;
  rootVersion?: string;
  workspaces: string[];
  packages: PackageNode[];
  edges: DependencyEdge[];
  rootDirectDeps: Array<{ name: string; version: string; kind: DependencyKind }>;
  summary: ScanSummary;
  warnings: string[];
  generatedAt: string;
}

/**
 * Faux BBFC certificate ratings used on the cinematic title card.
 * `REFUSED` is reserved for the hidden Beyond Repair tier.
 */
export type Certificate = "U" | "PG" | "12" | "15" | "18" | "R18" | "REFUSED";

/**
 * Rarity bands across the 0–100 collectible classification table.
 * `legendary-clean` is reserved for the Cornetto Trilogy at scores 0/1/2;
 * `catastrophic` is shared by the worst-of-the-worst and the hidden tier.
 */
export type Rarity =
  | "legendary-clean"
  | "clean"
  | "mild"
  | "unsettling"
  | "grim"
  | "cursed"
  | "catastrophic";

/**
 * Visual palette key used by the badge and report renderers to pick a
 * coordinated colour scheme per classification.
 */
export type ClassificationPalette =
  | "cornetto"
  | "village"
  | "infection"
  | "folk"
  | "cosmic"
  | "industrial"
  | "public-information";

/**
 * A collectible classification entry. There is one per integer score from
 * 0 to 100, plus a hidden Beyond Repair entry for raw scores above 100.
 *
 * `score` is the exact integer this entry was earned at (or 101 for the
 * hidden tier). `badgeSlug` is the kebab-case filename stem used for the
 * per-score badge SVG (e.g. `score-047-eden-lake`).
 */
export interface HorrorClassification {
  score: number;
  title: string;
  subtitle: string;
  description: string;
  rarity: Rarity;
  emoji: string;
  palette: ClassificationPalette;
  certificate: Certificate;
  badgeSlug: string;
}

/**
 * @deprecated Use {@link HorrorClassification}. Kept as an alias so older
 * external imports continue to compile during the v2 transition.
 */
export type Classification = HorrorClassification;

export interface ScoreFactor {
  id: string;
  label: string;
  value: number;
  weight: number;
  contribution: number;
  detail?: string;
}

export interface HorrorScore {
  /** Clamped 0–100 score shown everywhere user-facing. */
  total: number;
  /** Unclamped sum of factor contributions. Surfaces the hidden Beyond Repair tier. */
  rawTotal: number;
  classification: HorrorClassification;
  /** Adjacent table entry one point cleaner, or null if already at 0. */
  nextBetter: HorrorClassification | null;
  /** Adjacent table entry one point worse, or null if already at 100/hidden. */
  nextWorse: HorrorClassification | null;
  /** Distance from the current classification to score 0 (Cornetto Clean). */
  distanceToCornetto: number;
  /** True if score rounds to 0, 1, or 2. */
  isCornettoTier: boolean;
  /** True iff total === 0 and classification.score === 0 (Cornetto Clean). */
  isPerfectCornetto: boolean;
  factors: ScoreFactor[];
  threshold: number;
  passed: boolean;
  /** Inherited from the scan: how trustworthy the score's inputs are. */
  confidence: import("./ecosystems/types.js").ScanConfidence;
  /** True if the score was raised to protect Cornetto from being earned on partial data. */
  floorApplied: boolean;
}

export interface MetricLine {
  label: string;
  value: string;
}

export interface Chastisement {
  headline: string;
  jokes: string[];
  remediation: string[];
  /**
   * Survival / fake-cinematic stats — derived deterministically from the
   * scan. Examples: certificate rating, survival probability, regret time,
   * recommended backup maintainers.
   */
  survivalStats: MetricLine[];
  /**
   * Funny themed metadata sections such as "Architectural Regret Forecast",
   * "Supply Chain Séance", etc. Each derived from real findings.
   */
  prophecies: MetricLine[];
}
