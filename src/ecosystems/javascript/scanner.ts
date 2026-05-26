import path from "node:path";
import { pathExists, statSafe } from "../../utils/fs.js";
import {
  buildGraph,
  findDuplicates,
  heaviestBranches,
  maxDepthFromRoots,
} from "../../scanner/graph.js";
import {
  parsePackageLock,
  readManifestSafe,
  readPackageLock,
  type ParsedPackageLock,
} from "../../scanner/packageLock.js";
import { readPnpmLock } from "../../scanner/pnpmLock.js";
import { dirSize } from "../../utils/size.js";
import type {
  PackageManagerName,
  PackageRef,
  ScanResult,
  ScanSummary,
  SuspiciousPackage,
} from "../../types.js";
import type {
  EcosystemDetection,
  EcosystemScanner,
  SupportedFeatures,
} from "../types.js";

/**
 * JavaScript / TypeScript scanner.
 *
 * Reads npm `package-lock.json`, `npm-shrinkwrap.json`, or
 * `pnpm-lock.yaml`. Yarn lockfiles are detected and flagged but not
 * yet parsed. This is the only scanner shipping full-confidence
 * support in v2.
 */

const JS_SUPPORTED_FULL: SupportedFeatures = {
  directDependencies: true,
  devDependencies: true,
  transitiveDependencies: true,
  dependencyGraph: true,
  installScripts: true,
  licenseInfo: true,
  exoticSources: true,
  duplicateDetection: true,
  maxDepth: true,
  installDirSize: true,
};

const JS_SUPPORTED_PARTIAL: SupportedFeatures = {
  ...JS_SUPPORTED_FULL,
  transitiveDependencies: false,
  dependencyGraph: false,
  duplicateDetection: false,
  maxDepth: false,
  installScripts: false,
};

/**
 * Tokens that must match a *complete* dash-separated path segment to be
 * flagged. We deliberately removed broad noise words like "test" and
 * "debug" — they fire on every legitimate vitest/eslint/jest sub-package
 * and drown the real signal.
 *
 * Each entry pairs the token with a short human reason.
 */
const SUSPICIOUS_TOKENS: Array<{ token: string; reason: string }> = [
  { token: "leftpad", reason: 'name token "leftpad" matches a known retired package' },
  { token: "tmp", reason: 'name token "tmp" looks like a placeholder' },
  { token: "mirror", reason: 'name token "mirror" implies an unofficial mirror' },
  { token: "wallet", reason: 'name token "wallet" — high-risk surface area' },
  { token: "token", reason: 'name token "token" — high-risk surface area' },
  { token: "fork", reason: 'name token "fork" implies an unofficial fork' },
  { token: "proxy", reason: 'name token "proxy" — high-risk surface area' },
  { token: "crypto", reason: 'name token "crypto" — high-risk surface area' },
];

/**
 * Scope names whose packages are known dev-tooling that we should NOT
 * flag for containing words like "test". Avoids spamming the report
 * with "@vitest/utils contains test".
 */
const TRUSTED_TOOL_SCOPES = new Set<string>([
  "vitest",
  "jest",
  "playwright",
  "testing-library",
  "babel",
  "typescript-eslint",
  "eslint",
  "rollup",
  "storybook",
  "swc",
  "vue",
  "nuxt",
  "angular",
  "nestjs",
  "remix-run",
  "sveltejs",
  "next",
  "tanstack",
  "trpc",
]);

const STALE_NAMES = new Set<string>([
  "request",
  "request-promise",
  "request-promise-native",
  "request-promise-core",
  "node-uuid",
  "left-pad",
  "gulp-util",
  "tslint",
  "typescript-eslint-parser",
  "node-sass",
  "circular-json",
  "coffee-script",
  "bower",
  "har-validator",
  "querystring",
  "urix",
  "resolve-url",
  "source-map-resolve",
  "source-map-url",
  "extend-shallow",
]);

const POPULAR_NAMES = [
  "lodash",
  "react",
  "express",
  "axios",
  "chalk",
  "debug",
  "commander",
  "eslint",
  "typescript",
  "webpack",
  "vue",
  "moment",
  "next",
  "babel",
  "jest",
  "mocha",
];

function levenshtein(a: string, b: string, limit = 2): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const aLen = a.length;
  const bLen = b.length;
  const prev = new Array<number>(bLen + 1);
  const curr = new Array<number>(bLen + 1);
  for (let j = 0; j <= bLen; j++) prev[j] = j;
  for (let i = 1; i <= aLen; i++) {
    curr[0] = i;
    let rowMin = curr[0]!;
    for (let j = 1; j <= bLen; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1]! + 1, prev[j]! + 1, prev[j - 1]! + cost);
      if (curr[j]! < rowMin) rowMin = curr[j]!;
    }
    if (rowMin > limit) return limit + 1;
    for (let j = 0; j <= bLen; j++) prev[j] = curr[j]!;
  }
  return prev[bLen]!;
}

function isTypoLike(name: string): string | null {
  for (const target of POPULAR_NAMES) {
    if (name === target) return null;
    if (levenshtein(name, target, 1) === 1 && name.length >= 4) return target;
  }
  return null;
}

/**
 * Detect suspicious package names with low false-positive rate.
 *
 * The scanner used to flag anything containing "test" or "debug" —
 * which fired on every `@vitest/*`, `eslint-plugin-jest`, and so on.
 * The new heuristic is token-based and trust-aware:
 *
 *   - Split the name into segments on `-` and `/`, drop the scope.
 *   - Match each {@link SUSPICIOUS_TOKENS} entry against an exact
 *     token rather than a substring.
 *   - Skip the token check for packages under a {@link TRUSTED_TOOL_SCOPES}
 *     namespace (dev tools the user clearly opted in to).
 *   - Keep the typo-squat (Levenshtein) and structural checks, which
 *     are already specific.
 */
function detectSuspicious(name: string): string[] {
  const reasons: string[] = [];
  const lower = name.toLowerCase();
  const scope = lower.startsWith("@") ? lower.slice(1).split("/")[0] ?? "" : "";
  const trustedScope = TRUSTED_TOOL_SCOPES.has(scope);

  if (!trustedScope) {
    const segments = lower
      .replace(/^@[^/]+\//, "")
      .split(/[-/]/g)
      .filter(Boolean);
    const seen = new Set<string>();
    for (const { token, reason } of SUSPICIOUS_TOKENS) {
      if (seen.has(token)) continue;
      // Allow the exact token, or as a clear suffix (e.g. "node-fork")
      // — but not embedded inside another word.
      if (segments.includes(token)) {
        reasons.push(reason);
        seen.add(token);
      }
    }
  }

  const typoOf = isTypoLike(lower);
  if (typoOf) {
    reasons.push(`name is one edit away from the popular package "${typoOf}"`);
  }
  if (/^[0-9_-]+$/.test(name)) {
    reasons.push("name is composed only of digits or punctuation");
  }
  // Note: short-name detection ("ms", "mz") has been moved out of this
  // function. Short names are a curiosity, not a security signal, and
  // were producing dozens of low-value findings per scan. They are now
  // surfaced separately via `ScanSummary.tersePackages` and excluded
  // from the suspicious-name score factor.
  return reasons;
}

/**
 * Detect "oddly terse" package names — single- or two-character names
 * that are technically a curiosity but rarely an actual risk. We
 * collect them as informational data only; they do not contribute to
 * the suspicious-name score factor.
 */
function isTerseName(name: string): boolean {
  const lower = name.toLowerCase();
  if (lower.length > 2) return false;
  // Scoped names like `@a/b` would never trip the substring length check
  // anyway; this guard is purely for clarity.
  if (lower.startsWith("@")) return false;
  // Allow legitimate short standard-library or runtime names.
  if (POPULAR_NAMES.includes(lower)) return false;
  if (lower === "fs" || lower === "os" || lower === "io") return false;
  return true;
}

/**
 * Collapse multiple version entries of the same package into one
 * `SuspiciousPackage` record. Reasons depend only on the name, so we
 * keep the first hit's version+path and append `(also at vN, vM…)`
 * to the trailing reason if the package was installed at multiple
 * versions.
 */
function dedupeSuspicious(
  findings: Array<{ name: string; version: string; path: string; reasons: string[] }>
): SuspiciousPackage[] {
  const byName = new Map<string, { entry: SuspiciousPackage; versions: Set<string> }>();
  for (const f of findings) {
    const existing = byName.get(f.name);
    if (existing) {
      existing.versions.add(f.version);
      continue;
    }
    byName.set(f.name, {
      entry: { name: f.name, version: f.version, path: f.path, reasons: [...f.reasons] },
      versions: new Set([f.version]),
    });
  }
  const out: SuspiciousPackage[] = [];
  for (const { entry, versions } of byName.values()) {
    if (versions.size > 1) {
      const others = [...versions].filter((v) => v !== entry.version).sort();
      entry.reasons.push(`installed at ${versions.size} versions (also ${others.join(", ")})`);
    }
    out.push(entry);
  }
  return out;
}

function detectStale(name: string, version: string): boolean {
  if (STALE_NAMES.has(name)) return true;
  if (STALE_NAMES.has(`${name}@${version.split(".")[0]}`)) return true;
  return false;
}

export const javascriptScanner: EcosystemScanner = {
  id: "javascript",
  displayName: "JavaScript / TypeScript",

  async detect(cwd: string): Promise<EcosystemDetection | null> {
    const files: string[] = [];
    let confidence: EcosystemDetection["confidence"] = "low";
    let supportedFeatures: SupportedFeatures = JS_SUPPORTED_PARTIAL;

    const pkg = await statSafe(path.join(cwd, "package.json"));
    if (pkg && !pkg.isDir) files.push("package.json");

    const npmLock = await statSafe(path.join(cwd, "package-lock.json"));
    const shrink = await statSafe(path.join(cwd, "npm-shrinkwrap.json"));
    const pnpm = await statSafe(path.join(cwd, "pnpm-lock.yaml"));
    const yarn = await statSafe(path.join(cwd, "yarn.lock"));

    if (npmLock && !npmLock.isDir) {
      files.push("package-lock.json");
      confidence = "high";
      supportedFeatures = JS_SUPPORTED_FULL;
    } else if (shrink && !shrink.isDir) {
      files.push("npm-shrinkwrap.json");
      confidence = "high";
      supportedFeatures = JS_SUPPORTED_FULL;
    } else if (pnpm && !pnpm.isDir) {
      files.push("pnpm-lock.yaml");
      confidence = "medium";
      supportedFeatures = JS_SUPPORTED_FULL;
    } else if (yarn && !yarn.isDir) {
      files.push("yarn.lock");
      confidence = "low";
    } else if (files.length === 0) {
      // No JS evidence at all.
      return null;
    }

    return {
      id: "javascript",
      displayName: "JavaScript / TypeScript",
      confidence,
      files,
      rootPath: cwd,
      additionalRoots: [],
      supportedFeatures,
    };
  },

  async scan(cwd: string, detection: EcosystemDetection): Promise<ScanResult> {
    return scanJavaScript(cwd, detection);
  },
};

interface LoadedLockfile {
  parsed: ParsedPackageLock;
  packageManager: PackageManagerName;
  lockfileName?: string;
  lockfileSize: number;
}

async function loadLockfile(cwd: string): Promise<LoadedLockfile | null> {
  const npm = await readPackageLock(cwd);
  if (npm) return { ...npm, packageManager: "npm" };
  const pnpm = await readPnpmLock(cwd);
  if (pnpm) return { ...pnpm, packageManager: "pnpm" };
  return null;
}

/**
 * Build a {@link ScanResult} for the JavaScript ecosystem.
 *
 * Extracted from the original `src/scanner/index.ts:scan()` so the
 * top-level dispatcher can be ecosystem-agnostic.
 */
export async function scanJavaScript(
  cwd: string,
  detection: EcosystemDetection,
  options: { measureNodeModules?: boolean; now?: string } = {}
): Promise<ScanResult> {
  const warnings: string[] = [];
  const missingSignals: string[] = [];
  const generatedAt = options.now ?? new Date().toISOString();

  const manifest = await readManifestSafe(cwd);
  if (!manifest) {
    warnings.push("No package.json found in the project root.");
    missingSignals.push("no package.json");
  }

  let loaded = await loadLockfile(cwd);
  let packageManager: PackageManagerName = "unknown";
  let lockfileName: string | undefined;
  let lockfileSize = 0;
  let supportedFeatures: SupportedFeatures = JS_SUPPORTED_FULL;
  let confidence = detection.confidence;

  if (loaded) {
    packageManager = loaded.packageManager;
    lockfileName = loaded.lockfileName;
    lockfileSize = loaded.lockfileSize;
  } else {
    // No npm/pnpm lock — check yarn before falling back to manifest-only.
    const yarn = await statSafe(path.join(cwd, "yarn.lock"));
    if (yarn && !yarn.isDir) {
      warnings.push(
        "Detected yarn.lock; full Yarn support is on the roadmap. Falling back to manifest-only scan."
      );
      missingSignals.push("yarn.lock not fully parsed");
    } else {
      warnings.push(
        "No lockfile found. Run `npm install` (or `pnpm install`) for full results."
      );
      missingSignals.push("no lockfile present");
    }
    confidence = "low";
    supportedFeatures = JS_SUPPORTED_PARTIAL;
    loaded = {
      parsed: synthesizeFromManifest(manifest),
      packageManager: "unknown",
      lockfileName: undefined,
      lockfileSize: 0,
    };
  }

  const parsed = loaded.parsed;
  warnings.push(...parsed.warnings);

  const graph = buildGraph(parsed.packages, parsed.edges);
  const rootPaths = parsed.packages
    .filter((p) => p.isRoot || p.isWorkspace)
    .map((p) => p.path);

  const duplicates = findDuplicates(parsed.packages);
  const maxDepth = maxDepthFromRoots(graph, rootPaths);
  const branches = heaviestBranches(
    graph,
    parsed.rootDirectDeps.filter((d) => d.kind === "prod" || d.kind === "dev"),
    "",
    10
  );

  const realPackages = parsed.packages.filter((p) => !p.isRoot && !p.isWorkspace);
  const uniqueKeys = new Set(realPackages.map((p) => `${p.name}@${p.version}`));
  const totalUniquePackages = uniqueKeys.size;
  const directNames = new Set(parsed.rootDirectDeps.map((d) => d.name));
  const transitiveCount = [...uniqueKeys].filter((key) => {
    const name = key.split("@").slice(0, -1).join("@") || key;
    return !directNames.has(name);
  }).length;

  const directCount = parsed.rootDirectDeps.filter((d) => d.kind === "prod").length;
  const devCount = parsed.rootDirectDeps.filter((d) => d.kind === "dev").length;
  const optionalCount = parsed.rootDirectDeps.filter((d) => d.kind === "optional").length;
  const peerCount = parsed.rootDirectDeps.filter((d) => d.kind === "peer").length;

  const installScriptPackages: PackageRef[] = realPackages
    .filter((p) => p.hasInstallScript)
    .map(toRef);
  const gitSourcePackages = realPackages.filter((p) => p.isGitSource).map(toRef);
  const tarballSourcePackages = realPackages
    .filter((p) => p.isTarballSource)
    .map(toRef);
  const fileSourcePackages = realPackages.filter((p) => p.isFileSource).map(toRef);

  const rawSuspicious: Array<{ name: string; version: string; path: string; reasons: string[] }> = [];
  const rawStale: Array<{ name: string; version: string; path: string; reasons: string[] }> = [];
  const rawTerse: Array<{ name: string; version: string; path: string; reasons: string[] }> = [];
  for (const p of realPackages) {
    const reasons = detectSuspicious(p.name);
    if (reasons.length > 0) {
      rawSuspicious.push({ name: p.name, version: p.version, path: p.path, reasons });
    }
    if (detectStale(p.name, p.version)) {
      rawStale.push({
        name: p.name,
        version: p.version,
        path: p.path,
        reasons: ["matches a known deprecated/retired package"],
      });
    }
    if (isTerseName(p.name)) {
      rawTerse.push({
        name: p.name,
        version: p.version,
        path: p.path,
        reasons: ["name is one or two characters long"],
      });
    }
  }
  const suspicious = dedupeSuspicious(rawSuspicious);
  const stale = dedupeSuspicious(rawStale);
  const terse = dedupeSuspicious(rawTerse);

  const licenseSummary: Record<string, number> = {};
  let unknownLicenseCount = 0;
  for (const key of uniqueKeys) {
    const node = realPackages.find((p) => `${p.name}@${p.version}` === key);
    const lic = (node?.license ?? "").trim() || "UNKNOWN";
    if (lic === "UNKNOWN") unknownLicenseCount++;
    licenseSummary[lic] = (licenseSummary[lic] ?? 0) + 1;
  }

  let nodeModulesSize: number | undefined;
  if (options.measureNodeModules) {
    const nm = path.join(cwd, "node_modules");
    if (await pathExists(nm)) {
      nodeModulesSize = await dirSize(nm);
    }
  }

  const summary: ScanSummary = {
    directCount,
    devCount,
    optionalCount,
    peerCount,
    totalUniquePackages,
    transitiveCount,
    totalNodes: realPackages.length,
    duplicates,
    maxDepth,
    heaviestBranches: branches,
    installScriptPackages: installScriptPackages.sort(byNameVersion),
    gitSourcePackages: gitSourcePackages.sort(byNameVersion),
    tarballSourcePackages: tarballSourcePackages.sort(byNameVersion),
    fileSourcePackages: fileSourcePackages.sort(byNameVersion),
    suspiciousPackages: suspicious.sort(byNameVersion),
    staleHeuristic: stale.sort(byNameVersion),
    tersePackages: terse.sort(byNameVersion),
    licenseSummary,
    unknownLicenseCount,
    nodeModulesSize,
    lockfileSize,
  };

  return {
    cwd,
    packageManager,
    ecosystem: "javascript",
    ecosystemDisplayName: "JavaScript / TypeScript",
    confidence,
    supportedFeatures,
    missingSignals,
    detectedEcosystems: [detection],
    lockfileName,
    lockfileVersion: parsed.lockfileVersion,
    rootName: parsed.rootName ?? manifest?.name,
    rootVersion: parsed.rootVersion ?? manifest?.version,
    workspaces: parsed.workspaces,
    packages: parsed.packages,
    edges: parsed.edges,
    rootDirectDeps: parsed.rootDirectDeps,
    summary,
    warnings,
    generatedAt,
  };
}

function toRef(p: { name: string; version: string; path: string }): PackageRef {
  return { name: p.name, version: p.version, path: p.path };
}

function byNameVersion(
  a: { name: string; version: string },
  b: { name: string; version: string }
): number {
  return a.name.localeCompare(b.name) || a.version.localeCompare(b.version);
}

function synthesizeFromManifest(
  manifest: {
    name?: string;
    version?: string;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
  } | null
): ParsedPackageLock {
  if (!manifest) {
    return parsePackageLock({ lockfileVersion: 3, packages: { "": {} } });
  }
  return parsePackageLock({
    name: manifest.name,
    version: manifest.version,
    lockfileVersion: 3,
    packages: {
      "": {
        name: manifest.name,
        version: manifest.version,
        dependencies: manifest.dependencies,
        devDependencies: manifest.devDependencies,
        peerDependencies: manifest.peerDependencies,
        optionalDependencies: manifest.optionalDependencies,
      },
    },
  });
}
