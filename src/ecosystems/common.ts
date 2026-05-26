import type {
  DependencyEdge,
  PackageNode,
  PackageRef,
  ScanSummary,
  SuspiciousPackage,
} from "../types.js";
import type { EcosystemDetection, SupportedFeatures } from "./types.js";

/**
 * Shared helpers for the experimental Python/Rust/Go scanners.
 *
 * These scanners share a structural shape — manifest + (optional)
 * lockfile + flat list of packages — so factoring this here keeps each
 * scanner small and focused on its file format.
 */

const SUSPICIOUS_WORDS = [
  "test",
  "tmp",
  "debug",
  "leftpad",
  "fork",
  "mirror",
  "crypto",
  "wallet",
  "token",
  "proxy",
];

export function detectSuspiciousReasons(name: string): string[] {
  const reasons: string[] = [];
  const lower = name.toLowerCase();
  for (const word of SUSPICIOUS_WORDS) {
    if (lower.includes(word)) {
      reasons.push(`contains the word "${word}"`);
      break;
    }
  }
  if (/^[0-9_-]+$/.test(name)) {
    reasons.push("name is composed only of digits or punctuation");
  }
  if (name.length <= 2) {
    reasons.push("name is suspiciously short");
  }
  return reasons;
}

/**
 * Build an empty summary that can be fleshed in by each scanner.
 * Keeps optional fields stable so JSON output is identical-shaped
 * across ecosystems.
 */
export function emptySummary(lockfileSize = 0): ScanSummary {
  return {
    directCount: 0,
    devCount: 0,
    optionalCount: 0,
    peerCount: 0,
    totalUniquePackages: 0,
    transitiveCount: 0,
    totalNodes: 0,
    duplicates: [],
    maxDepth: 0,
    heaviestBranches: [],
    installScriptPackages: [],
    gitSourcePackages: [],
    tarballSourcePackages: [],
    fileSourcePackages: [],
    suspiciousPackages: [],
    staleHeuristic: [],
    tersePackages: [],
    licenseSummary: {},
    unknownLicenseCount: 0,
    lockfileSize,
  };
}

export interface BuildFromFlatListInput {
  rootName: string;
  rootVersion?: string;
  directDeps: Array<{
    name: string;
    version: string;
    kind: "prod" | "dev" | "optional" | "peer";
    isGit?: boolean;
    isFile?: boolean;
    isTarball?: boolean;
  }>;
  /** All packages discovered (direct + transitives where available). */
  packages: Array<{
    name: string;
    version: string;
    isGit?: boolean;
    isFile?: boolean;
    isTarball?: boolean;
    license?: string;
  }>;
  /**
   * Optional edges (parent -> child). When available the scanner sets
   * `supportedFeatures.dependencyGraph = true`; otherwise leave empty.
   */
  edges?: Array<{
    from: { name: string; version: string };
    to: { name: string; version: string };
    kind: "prod" | "dev" | "optional" | "peer";
  }>;
  lockfileSize: number;
  supportedFeatures: SupportedFeatures;
}

export interface BuildFromFlatListOutput {
  packages: PackageNode[];
  edges: DependencyEdge[];
  rootDirectDeps: Array<{
    name: string;
    version: string;
    kind: "prod" | "dev" | "optional" | "peer";
  }>;
  summary: ScanSummary;
}

/**
 * Given a flat list of (name, version) entries plus a direct-deps list,
 * build a {@link PackageNode}/{@link DependencyEdge} graph compatible
 * with the JavaScript scanner's output shape.
 *
 * Paths are synthetic (`pkg:<name>@<version>`) since non-JS ecosystems
 * don't have npm-style hoisting; consumers of the graph (renderers,
 * `why`) treat path as an opaque key.
 */
export function buildFromFlatList(input: BuildFromFlatListInput): BuildFromFlatListOutput {
  const rootPath = "";
  const rootNode: PackageNode = {
    path: rootPath,
    name: input.rootName,
    version: input.rootVersion ?? "0.0.0",
    isDev: false,
    isOptional: false,
    isPeer: false,
    isRoot: true,
    isWorkspace: false,
    hasInstallScript: false,
    isGitSource: false,
    isFileSource: false,
    isTarballSource: false,
    dependencies: {},
    devDependencies: {},
    peerDependencies: {},
    optionalDependencies: {},
  };
  for (const d of input.directDeps) {
    const bucket =
      d.kind === "dev"
        ? rootNode.devDependencies
        : d.kind === "peer"
        ? rootNode.peerDependencies
        : d.kind === "optional"
        ? rootNode.optionalDependencies
        : rootNode.dependencies;
    bucket[d.name] = d.version;
  }

  // Deduplicate flat list by name@version.
  const byKey = new Map<string, PackageNode>();
  byKey.set("__root__", rootNode);
  for (const p of input.packages) {
    const key = `${p.name}@${p.version}`;
    if (byKey.has(key)) continue;
    byKey.set(key, {
      path: `pkg:${key}`,
      name: p.name,
      version: p.version,
      isDev: false,
      isOptional: false,
      isPeer: false,
      isRoot: false,
      isWorkspace: false,
      hasInstallScript: false,
      isGitSource: Boolean(p.isGit),
      isFileSource: Boolean(p.isFile),
      isTarballSource: Boolean(p.isTarball),
      license: p.license,
      dependencies: {},
      devDependencies: {},
      peerDependencies: {},
      optionalDependencies: {},
    });
  }

  // Direct-dep nodes (override flat-list isGit/isFile flags from direct dep info).
  for (const d of input.directDeps) {
    const key = `${d.name}@${d.version}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        path: `pkg:${key}`,
        name: d.name,
        version: d.version,
        isDev: d.kind === "dev",
        isOptional: d.kind === "optional",
        isPeer: d.kind === "peer",
        isRoot: false,
        isWorkspace: false,
        hasInstallScript: false,
        isGitSource: Boolean(d.isGit),
        isFileSource: Boolean(d.isFile),
        isTarballSource: Boolean(d.isTarball),
        dependencies: {},
        devDependencies: {},
        peerDependencies: {},
        optionalDependencies: {},
      });
    } else {
      // Merge source flags from direct dep into the existing node.
      existing.isGitSource = existing.isGitSource || Boolean(d.isGit);
      existing.isFileSource = existing.isFileSource || Boolean(d.isFile);
      existing.isTarballSource = existing.isTarballSource || Boolean(d.isTarball);
      existing.isDev = existing.isDev || d.kind === "dev";
      existing.isOptional = existing.isOptional || d.kind === "optional";
      existing.isPeer = existing.isPeer || d.kind === "peer";
    }
  }

  const packages = [...byKey.values()];

  // Edges: from root to its direct deps, plus any supplied transitive edges.
  const edges: DependencyEdge[] = [];
  for (const d of input.directDeps) {
    edges.push({
      fromPath: rootPath,
      toPath: `pkg:${d.name}@${d.version}`,
      depName: d.name,
      kind: d.kind,
    });
  }
  for (const e of input.edges ?? []) {
    edges.push({
      fromPath: `pkg:${e.from.name}@${e.from.version}`,
      toPath: `pkg:${e.to.name}@${e.to.version}`,
      depName: e.to.name,
      kind: e.kind,
    });
  }

  // Summary.
  const directCount = input.directDeps.filter((d) => d.kind === "prod").length;
  const devCount = input.directDeps.filter((d) => d.kind === "dev").length;
  const optionalCount = input.directDeps.filter((d) => d.kind === "optional").length;
  const peerCount = input.directDeps.filter((d) => d.kind === "peer").length;

  const realPackages = packages.filter((p) => !p.isRoot);
  const uniqueKeys = new Set(realPackages.map((p) => `${p.name}@${p.version}`));
  const directNames = new Set(input.directDeps.map((d) => d.name));
  const transitiveCount = [...uniqueKeys].filter((k) => {
    const name = k.split("@").slice(0, -1).join("@") || k;
    return !directNames.has(name);
  }).length;

  // Duplicates (same name, different versions) only meaningful when transitives exist.
  const dupGroups = new Map<string, Set<string>>();
  for (const p of realPackages) {
    const set = dupGroups.get(p.name);
    if (set) set.add(p.version);
    else dupGroups.set(p.name, new Set([p.version]));
  }
  const duplicates = input.supportedFeatures.duplicateDetection
    ? [...dupGroups.entries()]
        .filter(([, v]) => v.size > 1)
        .map(([name, v]) => ({ name, versions: [...v].sort(), count: v.size }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    : [];

  const gitRefs = realPackages.filter((p) => p.isGitSource).map(toRef).sort(byNameVersion);
  const tarballRefs = realPackages
    .filter((p) => p.isTarballSource)
    .map(toRef)
    .sort(byNameVersion);
  const fileRefs = realPackages.filter((p) => p.isFileSource).map(toRef).sort(byNameVersion);

  const suspicious: SuspiciousPackage[] = [];
  for (const p of realPackages) {
    const reasons = detectSuspiciousReasons(p.name);
    if (reasons.length > 0) {
      suspicious.push({ name: p.name, version: p.version, path: p.path, reasons });
    }
  }

  const licenseSummary: Record<string, number> = {};
  let unknownLicenseCount = 0;
  for (const key of uniqueKeys) {
    const node = realPackages.find((p) => `${p.name}@${p.version}` === key);
    const lic = (node?.license ?? "").trim() || "UNKNOWN";
    if (lic === "UNKNOWN") unknownLicenseCount++;
    licenseSummary[lic] = (licenseSummary[lic] ?? 0) + 1;
  }

  const summary: ScanSummary = {
    directCount,
    devCount,
    optionalCount,
    peerCount,
    totalUniquePackages: uniqueKeys.size,
    transitiveCount,
    totalNodes: realPackages.length,
    duplicates,
    // maxDepth is best-effort; without a proper graph treat as 1 when we
    // have at least direct deps, 0 otherwise.
    maxDepth: input.supportedFeatures.maxDepth ? (edges.length > 0 ? 2 : 1) : input.directDeps.length > 0 ? 1 : 0,
    heaviestBranches: [],
    installScriptPackages: [],
    gitSourcePackages: gitRefs,
    tarballSourcePackages: tarballRefs,
    fileSourcePackages: fileRefs,
    suspiciousPackages: suspicious.sort(byNameVersion),
    staleHeuristic: [],
    tersePackages: [],
    licenseSummary: input.supportedFeatures.licenseInfo ? licenseSummary : {},
    unknownLicenseCount: input.supportedFeatures.licenseInfo ? unknownLicenseCount : 0,
    lockfileSize: input.lockfileSize,
  };

  return {
    packages,
    edges,
    rootDirectDeps: input.directDeps.map((d) => ({
      name: d.name,
      version: d.version,
      kind: d.kind,
    })),
    summary,
  };
}

function toRef(p: PackageNode): PackageRef {
  return { name: p.name, version: p.version, path: p.path };
}

function byNameVersion(a: PackageRef, b: PackageRef): number {
  return a.name.localeCompare(b.name) || a.version.localeCompare(b.version);
}

/**
 * Convenience: assemble a ScanResult from the shared shape.
 */
export function makeScanResult(args: {
  cwd: string;
  ecosystem: import("../types.js").ScanResult["ecosystem"];
  ecosystemDisplayName: string;
  packageManager: import("../types.js").PackageManagerName;
  confidence: import("./types.js").ScanConfidence;
  supportedFeatures: SupportedFeatures;
  missingSignals: string[];
  detection: EcosystemDetection;
  rootName?: string;
  rootVersion?: string;
  lockfileName?: string;
  lockfileSize: number;
  built: BuildFromFlatListOutput;
  warnings: string[];
  generatedAt: string;
}): import("../types.js").ScanResult {
  return {
    cwd: args.cwd,
    packageManager: args.packageManager,
    ecosystem: args.ecosystem,
    ecosystemDisplayName: args.ecosystemDisplayName,
    confidence: args.confidence,
    supportedFeatures: args.supportedFeatures,
    missingSignals: args.missingSignals,
    detectedEcosystems: [args.detection],
    lockfileName: args.lockfileName,
    rootName: args.rootName,
    rootVersion: args.rootVersion,
    workspaces: [],
    packages: args.built.packages,
    edges: args.built.edges,
    rootDirectDeps: args.built.rootDirectDeps,
    summary: args.built.summary,
    warnings: args.warnings,
    generatedAt: args.generatedAt,
  };
}
