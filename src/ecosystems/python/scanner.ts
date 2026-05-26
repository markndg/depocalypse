import path from "node:path";
import { parse as parseToml } from "smol-toml";
import { pathExists, readTextFile, statSafe } from "../../utils/fs.js";
import type { PackageManagerName, ScanResult } from "../../types.js";
import { buildFromFlatList, makeScanResult } from "../common.js";
import {
  type EcosystemDetection,
  type EcosystemScanner,
  type SupportedFeatures,
  NO_SUPPORTED_FEATURES,
} from "../types.js";

/**
 * Python scanner (experimental).
 *
 * Detects:
 *   - pyproject.toml (PEP 621 + Poetry)
 *   - requirements.txt
 *   - poetry.lock, uv.lock
 *
 * v2 captures direct dependencies, dependency counts, suspicious names,
 * git/path-source deps, and lockfile presence. A true transitive graph
 * is not yet built — Poetry/uv parsing is on the roadmap.
 */

const PY_SUPPORTED_BASE: SupportedFeatures = {
  ...NO_SUPPORTED_FEATURES,
  directDependencies: true,
  devDependencies: true,
  exoticSources: true,
};

const PY_SUPPORTED_WITH_LOCK: SupportedFeatures = {
  ...PY_SUPPORTED_BASE,
  transitiveDependencies: true,
  licenseInfo: false, // Poetry/uv locks have license metadata, but parsing is roadmap.
};

interface PyprojectToml {
  project?: {
    name?: string;
    version?: string;
    dependencies?: string[];
    "optional-dependencies"?: Record<string, string[]>;
  };
  tool?: {
    poetry?: {
      name?: string;
      version?: string;
      dependencies?: Record<string, string | { version?: string; git?: string; path?: string }>;
      "dev-dependencies"?: Record<string, string | { version?: string; git?: string; path?: string }>;
      group?: Record<
        string,
        { dependencies?: Record<string, string | { version?: string; git?: string; path?: string }> }
      >;
    };
    uv?: {
      "dev-dependencies"?: string[];
    };
  };
  "dependency-groups"?: Record<string, string[]>;
}

interface PoetryLockPackage {
  name?: string;
  version?: string;
  category?: string;
  optional?: boolean;
  source?: { type?: string; url?: string };
}

interface PoetryLock {
  package?: PoetryLockPackage[];
}

interface UvLockPackage {
  name?: string;
  version?: string;
  source?: { registry?: string; git?: string; path?: string };
}

interface UvLock {
  package?: UvLockPackage[];
}

export const pythonScanner: EcosystemScanner = {
  id: "python",
  displayName: "Python",

  async detect(cwd: string): Promise<EcosystemDetection | null> {
    const candidates = [
      "pyproject.toml",
      "requirements.txt",
      "poetry.lock",
      "uv.lock",
      "Pipfile",
      "Pipfile.lock",
      "setup.cfg",
    ];
    const found: string[] = [];
    for (const c of candidates) {
      const s = await statSafe(path.join(cwd, c));
      if (s && !s.isDir) found.push(c);
    }
    if (found.length === 0) return null;
    const hasLock = found.some((f) => f === "poetry.lock" || f === "uv.lock" || f === "Pipfile.lock");
    return {
      id: "python",
      displayName: "Python",
      confidence: hasLock ? "medium" : "low",
      files: found,
      rootPath: cwd,
      additionalRoots: [],
      supportedFeatures: hasLock ? PY_SUPPORTED_WITH_LOCK : PY_SUPPORTED_BASE,
    };
  },

  async scan(cwd: string, detection: EcosystemDetection): Promise<ScanResult> {
    return scanPython(cwd, detection);
  },
};

export async function scanPython(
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
    isTarball?: boolean;
  }> = [];
  let packageManager: PackageManagerName = "pip";

  // pyproject.toml
  const pyproject = path.join(cwd, "pyproject.toml");
  if (await pathExists(pyproject)) {
    try {
      const raw = await readTextFile(pyproject);
      const doc = parseToml(raw) as PyprojectToml;
      rootName = doc.project?.name ?? doc.tool?.poetry?.name ?? rootName;
      rootVersion = doc.project?.version ?? doc.tool?.poetry?.version ?? rootVersion;
      // PEP 621 dependencies.
      for (const spec of doc.project?.dependencies ?? []) {
        const dep = parsePep508(spec);
        if (dep) directDeps.push({ ...dep, kind: "prod" });
      }
      for (const [, specs] of Object.entries(doc.project?.["optional-dependencies"] ?? {})) {
        for (const spec of specs) {
          const dep = parsePep508(spec);
          if (dep) directDeps.push({ ...dep, kind: "optional" });
        }
      }
      // PEP 735 dependency groups.
      for (const [group, specs] of Object.entries(doc["dependency-groups"] ?? {})) {
        const kind: "dev" | "optional" = group === "dev" ? "dev" : "optional";
        for (const spec of specs) {
          const dep = parsePep508(spec);
          if (dep) directDeps.push({ ...dep, kind });
        }
      }
      // Poetry.
      if (doc.tool?.poetry) {
        packageManager = "poetry";
        for (const [name, spec] of Object.entries(doc.tool.poetry.dependencies ?? {})) {
          if (name === "python") continue;
          directDeps.push(toDirectFromPoetry(name, spec, "prod"));
        }
        for (const [name, spec] of Object.entries(doc.tool.poetry["dev-dependencies"] ?? {})) {
          directDeps.push(toDirectFromPoetry(name, spec, "dev"));
        }
        for (const [groupName, group] of Object.entries(doc.tool.poetry.group ?? {})) {
          const kind: "dev" | "optional" = groupName === "dev" ? "dev" : "optional";
          for (const [name, spec] of Object.entries(group.dependencies ?? {})) {
            directDeps.push(toDirectFromPoetry(name, spec, kind));
          }
        }
      }
      // uv dev-dependencies.
      for (const spec of doc.tool?.uv?.["dev-dependencies"] ?? []) {
        const dep = parsePep508(spec);
        if (dep) directDeps.push({ ...dep, kind: "dev" });
      }
    } catch (err) {
      warnings.push(`Failed to parse pyproject.toml: ${(err as Error).message}`);
    }
  }

  // requirements.txt — adds anything not already captured.
  const requirements = path.join(cwd, "requirements.txt");
  if (await pathExists(requirements)) {
    const raw = await readTextFile(requirements);
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("-")) {
        if (trimmed.startsWith("-e ")) {
          // Editable install — git or path.
          const remainder = trimmed.slice(3).trim();
          const isGit = remainder.startsWith("git+") || remainder.includes("git@");
          const name = remainder.split("#egg=")[1] ?? extractNameFromUrl(remainder) ?? remainder;
          directDeps.push({
            name,
            version: "0.0.0",
            kind: "prod",
            isGit,
            isFile: !isGit,
          });
        }
        continue;
      }
      const dep = parsePep508(trimmed);
      if (dep && !directDeps.find((d) => d.name === dep.name)) {
        directDeps.push({ ...dep, kind: "prod" });
      }
    }
  }

  // Lockfiles: poetry.lock and uv.lock.
  const allPackages: Array<{
    name: string;
    version: string;
    isGit?: boolean;
    isFile?: boolean;
    license?: string;
  }> = [];
  let lockfileName: string | undefined;
  let lockfileSize = 0;
  let confidence = detection.confidence;
  let supportedFeatures: SupportedFeatures = detection.supportedFeatures;

  const poetryLock = path.join(cwd, "poetry.lock");
  if (await pathExists(poetryLock)) {
    try {
      const stat = await statSafe(poetryLock);
      lockfileName = "poetry.lock";
      lockfileSize = stat?.size ?? 0;
      packageManager = "poetry";
      const doc = parseToml(await readTextFile(poetryLock)) as PoetryLock;
      for (const p of doc.package ?? []) {
        if (!p.name || !p.version) continue;
        allPackages.push({
          name: p.name,
          version: p.version,
          isGit: p.source?.type === "git",
          isFile: p.source?.type === "directory" || p.source?.type === "file",
        });
      }
      confidence = "medium";
      supportedFeatures = PY_SUPPORTED_WITH_LOCK;
    } catch (err) {
      warnings.push(`Failed to parse poetry.lock: ${(err as Error).message}`);
    }
  }

  const uvLock = path.join(cwd, "uv.lock");
  if (allPackages.length === 0 && (await pathExists(uvLock))) {
    try {
      const stat = await statSafe(uvLock);
      lockfileName = "uv.lock";
      lockfileSize = stat?.size ?? 0;
      packageManager = "uv";
      const doc = parseToml(await readTextFile(uvLock)) as UvLock;
      for (const p of doc.package ?? []) {
        if (!p.name || !p.version) continue;
        allPackages.push({
          name: p.name,
          version: p.version,
          isGit: Boolean(p.source?.git),
          isFile: Boolean(p.source?.path),
        });
      }
      confidence = "medium";
      supportedFeatures = PY_SUPPORTED_WITH_LOCK;
    } catch (err) {
      warnings.push(`Failed to parse uv.lock: ${(err as Error).message}`);
    }
  }

  if (allPackages.length === 0) {
    // No lockfile: direct deps are our only package list.
    for (const d of directDeps) {
      allPackages.push({
        name: d.name,
        version: d.version,
        isGit: d.isGit,
        isFile: d.isFile,
      });
    }
    missingSignals.push("no Python lockfile; transitive packages not enumerated");
  }

  missingSignals.push(
    "install scripts not surfaced for Python (PEP 517 build hooks vary)",
    "Python dependency graph is partial; transitive edges not yet computed"
  );

  const built = buildFromFlatList({
    rootName,
    rootVersion,
    directDeps,
    packages: allPackages,
    edges: [],
    lockfileSize,
    supportedFeatures,
  });

  return makeScanResult({
    cwd,
    ecosystem: "python",
    ecosystemDisplayName: "Python",
    packageManager,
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

/**
 * Parse a PEP 508 dependency specifier (e.g. `django>=4.2,<5`).
 * Returns null for unparseable input rather than throwing.
 */
export function parsePep508(spec: string): { name: string; version: string } | null {
  const cleaned = spec.split(";")[0]!.trim(); // drop env markers
  if (!cleaned) return null;
  // Match name (PEP 508 identifier) followed by optional extras and version specs.
  const match = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[[^\]]*\])?\s*(.*)$/.exec(cleaned);
  if (!match) return null;
  const name = match[1]!.toLowerCase();
  const rest = (match[2] ?? "").trim().replace(/\s+/g, "");
  // Version pin — first explicit version after operators.
  const verMatch = /(?:==|>=|<=|>|<|~=|!=)\s*([A-Za-z0-9.+*-]+)/.exec(rest);
  const version = verMatch ? verMatch[1]! : "*";
  return { name, version };
}

function toDirectFromPoetry(
  name: string,
  spec: string | { version?: string; git?: string; path?: string },
  kind: "prod" | "dev" | "optional" | "peer"
): {
  name: string;
  version: string;
  kind: "prod" | "dev" | "optional" | "peer";
  isGit?: boolean;
  isFile?: boolean;
} {
  if (typeof spec === "string") {
    return { name: name.toLowerCase(), version: spec, kind };
  }
  return {
    name: name.toLowerCase(),
    version: spec.version ?? "*",
    kind,
    isGit: Boolean(spec.git),
    isFile: Boolean(spec.path),
  };
}

function extractNameFromUrl(u: string): string | null {
  const last = u.split("/").pop() ?? "";
  return last.replace(/\.git.*$/, "") || null;
}
