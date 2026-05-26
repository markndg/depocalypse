import path from "node:path";
import { parse as parseToml } from "smol-toml";
import { pathExists, readTextFile, statSafe } from "../../utils/fs.js";
import type { ScanResult } from "../../types.js";
import { buildFromFlatList, makeScanResult } from "../common.js";
import {
  type EcosystemDetection,
  type EcosystemScanner,
  type SupportedFeatures,
  NO_SUPPORTED_FEATURES,
} from "../types.js";

/**
 * Rust scanner (experimental).
 *
 * Parses Cargo.toml for direct dependencies and Cargo.lock (TOML) for
 * the full set of resolved crates. Cargo's feature graph and target
 * filtering are not yet modelled.
 */

const RS_SUPPORTED_BASE: SupportedFeatures = {
  ...NO_SUPPORTED_FEATURES,
  directDependencies: true,
  devDependencies: true,
  exoticSources: true,
};

const RS_SUPPORTED_WITH_LOCK: SupportedFeatures = {
  ...RS_SUPPORTED_BASE,
  transitiveDependencies: true,
  dependencyGraph: true,
  duplicateDetection: true,
  maxDepth: true,
};

type CargoDepValue =
  | string
  | {
      version?: string;
      git?: string;
      path?: string;
      tag?: string;
      branch?: string;
      rev?: string;
    };

interface CargoToml {
  package?: { name?: string; version?: string };
  workspace?: {
    members?: string[];
    dependencies?: Record<string, CargoDepValue>;
  };
  dependencies?: Record<string, CargoDepValue>;
  "dev-dependencies"?: Record<string, CargoDepValue>;
  "build-dependencies"?: Record<string, CargoDepValue>;
}

interface CargoLockPackage {
  name?: string;
  version?: string;
  source?: string;
  dependencies?: string[];
}

interface CargoLock {
  package?: CargoLockPackage[];
}

export const rustScanner: EcosystemScanner = {
  id: "rust",
  displayName: "Rust",

  async detect(cwd: string): Promise<EcosystemDetection | null> {
    const toml = await statSafe(path.join(cwd, "Cargo.toml"));
    const lock = await statSafe(path.join(cwd, "Cargo.lock"));
    if (!toml && !lock) return null;
    const files: string[] = [];
    if (toml && !toml.isDir) files.push("Cargo.toml");
    if (lock && !lock.isDir) files.push("Cargo.lock");
    const hasLock = Boolean(lock && !lock.isDir);
    return {
      id: "rust",
      displayName: "Rust",
      confidence: hasLock ? "medium" : "low",
      files,
      rootPath: cwd,
      additionalRoots: [],
      supportedFeatures: hasLock ? RS_SUPPORTED_WITH_LOCK : RS_SUPPORTED_BASE,
    };
  },

  async scan(cwd: string, detection: EcosystemDetection): Promise<ScanResult> {
    return scanRust(cwd, detection);
  },
};

export async function scanRust(
  cwd: string,
  detection: EcosystemDetection,
  options: { now?: string } = {}
): Promise<ScanResult> {
  const warnings: string[] = [];
  const missingSignals: string[] = [];
  const generatedAt = options.now ?? new Date().toISOString();

  let rootName = path.basename(cwd);
  let rootVersion: string | undefined;
  const directDeps: Array<{
    name: string;
    version: string;
    kind: "prod" | "dev" | "optional" | "peer";
    isGit?: boolean;
    isFile?: boolean;
  }> = [];

  const cargoToml = path.join(cwd, "Cargo.toml");
  if (await pathExists(cargoToml)) {
    try {
      const doc = parseToml(await readTextFile(cargoToml)) as CargoToml;
      rootName = doc.package?.name ?? rootName;
      rootVersion = doc.package?.version ?? rootVersion;
      for (const [name, spec] of Object.entries(doc.dependencies ?? {})) {
        directDeps.push(toCargoDep(name, spec, "prod"));
      }
      for (const [name, spec] of Object.entries(doc["dev-dependencies"] ?? {})) {
        directDeps.push(toCargoDep(name, spec, "dev"));
      }
      for (const [name, spec] of Object.entries(doc["build-dependencies"] ?? {})) {
        directDeps.push(toCargoDep(name, spec, "dev"));
      }
      for (const [name, spec] of Object.entries(doc.workspace?.dependencies ?? {})) {
        if (!directDeps.find((d) => d.name === name)) {
          directDeps.push(toCargoDep(name, spec, "prod"));
        }
      }
    } catch (err) {
      warnings.push(`Failed to parse Cargo.toml: ${(err as Error).message}`);
    }
  }

  const cargoLock = path.join(cwd, "Cargo.lock");
  const allPackages: Array<{ name: string; version: string; isGit?: boolean; isFile?: boolean }> = [];
  const lockEdges: Array<{
    from: { name: string; version: string };
    to: { name: string; version: string };
    kind: "prod";
  }> = [];
  let lockfileName: string | undefined;
  let lockfileSize = 0;
  let confidence = detection.confidence;
  let supportedFeatures = detection.supportedFeatures;

  if (await pathExists(cargoLock)) {
    try {
      const stat = await statSafe(cargoLock);
      lockfileName = "Cargo.lock";
      lockfileSize = stat?.size ?? 0;
      const doc = parseToml(await readTextFile(cargoLock)) as CargoLock;
      const byName = new Map<string, Array<{ name: string; version: string }>>();
      for (const p of doc.package ?? []) {
        if (!p.name || !p.version) continue;
        const isGit = (p.source ?? "").startsWith("git+");
        const isPath = !p.source; // path deps have no source field
        allPackages.push({ name: p.name, version: p.version, isGit, isFile: isPath });
        const list = byName.get(p.name) ?? [];
        list.push({ name: p.name, version: p.version });
        byName.set(p.name, list);
      }
      // Build edges (best-effort: Cargo.lock dep refs are "name" or "name version").
      for (const p of doc.package ?? []) {
        if (!p.name || !p.version || !p.dependencies) continue;
        for (const depRef of p.dependencies) {
          const parts = depRef.split(" ");
          const depName = parts[0]!;
          let target: { name: string; version: string } | undefined;
          if (parts.length >= 2 && parts[1]) {
            target = { name: depName, version: parts[1] };
          } else {
            const candidates = byName.get(depName);
            if (candidates && candidates.length === 1) target = candidates[0];
          }
          if (target) {
            lockEdges.push({
              from: { name: p.name, version: p.version },
              to: target,
              kind: "prod",
            });
          }
        }
      }
      confidence = "medium";
      supportedFeatures = RS_SUPPORTED_WITH_LOCK;
    } catch (err) {
      warnings.push(`Failed to parse Cargo.lock: ${(err as Error).message}`);
    }
  } else {
    missingSignals.push("no Cargo.lock; transitive crates not enumerated");
  }

  if (allPackages.length === 0) {
    for (const d of directDeps) {
      allPackages.push({ name: d.name, version: d.version, isGit: d.isGit, isFile: d.isFile });
    }
  }

  missingSignals.push("Cargo feature graph and target-specific deps not yet analysed");

  const built = buildFromFlatList({
    rootName,
    rootVersion,
    directDeps,
    packages: allPackages,
    edges: lockEdges,
    lockfileSize,
    supportedFeatures,
  });

  return makeScanResult({
    cwd,
    ecosystem: "rust",
    ecosystemDisplayName: "Rust",
    packageManager: "cargo",
    confidence,
    supportedFeatures,
    missingSignals,
    detection,
    rootName,
    rootVersion,
    lockfileName,
    lockfileSize,
    built,
    warnings,
    generatedAt,
  });
}

function toCargoDep(
  name: string,
  spec: CargoDepValue,
  kind: "prod" | "dev" | "optional" | "peer"
): {
  name: string;
  version: string;
  kind: "prod" | "dev" | "optional" | "peer";
  isGit?: boolean;
  isFile?: boolean;
} {
  if (typeof spec === "string") return { name, version: spec, kind };
  return {
    name,
    version: spec.version ?? "*",
    kind,
    isGit: Boolean(spec.git),
    isFile: Boolean(spec.path),
  };
}
