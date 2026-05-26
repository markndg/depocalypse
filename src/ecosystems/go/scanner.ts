import path from "node:path";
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
 * Go scanner (experimental).
 *
 * Reads go.mod for the module identity and direct requirements
 * (modules without the `// indirect` marker), and go.sum for the
 * full set of resolved module versions. The indirect dependency
 * graph is not yet reconstructed.
 */

const GO_SUPPORTED_BASE: SupportedFeatures = {
  ...NO_SUPPORTED_FEATURES,
  directDependencies: true,
  exoticSources: true,
};

const GO_SUPPORTED_WITH_SUM: SupportedFeatures = {
  ...GO_SUPPORTED_BASE,
  transitiveDependencies: true,
};

export const goScanner: EcosystemScanner = {
  id: "go",
  displayName: "Go",

  async detect(cwd: string): Promise<EcosystemDetection | null> {
    const mod = await statSafe(path.join(cwd, "go.mod"));
    const sum = await statSafe(path.join(cwd, "go.sum"));
    if (!mod && !sum) return null;
    const files: string[] = [];
    if (mod && !mod.isDir) files.push("go.mod");
    if (sum && !sum.isDir) files.push("go.sum");
    return {
      id: "go",
      displayName: "Go",
      confidence: sum ? "medium" : "low",
      files,
      rootPath: cwd,
      additionalRoots: [],
      supportedFeatures: sum ? GO_SUPPORTED_WITH_SUM : GO_SUPPORTED_BASE,
    };
  },

  async scan(cwd: string, detection: EcosystemDetection): Promise<ScanResult> {
    return scanGo(cwd, detection);
  },
};

interface GoRequire {
  name: string;
  version: string;
  indirect: boolean;
  replaceWith?: { name: string; version: string; isFile?: boolean };
}

/** Parse go.mod into a list of requires + replace directives. */
export function parseGoMod(text: string): {
  module: string;
  goVersion?: string;
  requires: GoRequire[];
} {
  const lines = text.split(/\r?\n/);
  let module = "";
  let goVersion: string | undefined;
  const requires: GoRequire[] = [];
  const replaceMap = new Map<string, { name: string; version: string; isFile?: boolean }>();

  let mode: "" | "require" | "replace" = "";
  for (const raw of lines) {
    const line = raw.replace(/\/\/.*$/, "").trim();
    if (!line) continue;
    const isIndirect = /\/\/\s*indirect/.test(raw);
    if (line.startsWith("module ")) {
      module = line.slice(7).trim().replace(/^"|"$/g, "");
      continue;
    }
    if (line.startsWith("go ")) {
      goVersion = line.slice(3).trim();
      continue;
    }
    if (line === "require (") {
      mode = "require";
      continue;
    }
    if (line === "replace (") {
      mode = "replace";
      continue;
    }
    if (line === ")") {
      mode = "";
      continue;
    }
    if (line.startsWith("require ")) {
      const req = parseRequireLine(line.slice(8).trim(), isIndirect);
      if (req) requires.push(req);
      continue;
    }
    if (line.startsWith("replace ")) {
      const rep = parseReplaceLine(line.slice(8).trim());
      if (rep) replaceMap.set(rep.original, rep.target);
      continue;
    }
    if (mode === "require") {
      const req = parseRequireLine(line, isIndirect);
      if (req) requires.push(req);
    } else if (mode === "replace") {
      const rep = parseReplaceLine(line);
      if (rep) replaceMap.set(rep.original, rep.target);
    }
  }

  // Apply replace directives.
  for (const r of requires) {
    const replaced = replaceMap.get(r.name);
    if (replaced) r.replaceWith = replaced;
  }
  return { module, goVersion, requires };
}

function parseRequireLine(s: string, indirect: boolean): GoRequire | null {
  // "github.com/foo/bar v1.2.3" possibly with trailing comments.
  const parts = s.split(/\s+/);
  if (parts.length < 2) return null;
  const name = parts[0]!;
  const version = parts[1]!;
  return { name, version, indirect };
}

function parseReplaceLine(
  s: string
): { original: string; target: { name: string; version: string; isFile?: boolean } } | null {
  // "old [v] => new v" or "old [v] => ../local/path"
  const [left, right] = s.split("=>").map((x) => x.trim());
  if (!left || !right) return null;
  const original = left.split(/\s+/)[0]!;
  const rightParts = right.split(/\s+/);
  if (rightParts.length === 1) {
    return { original, target: { name: rightParts[0]!, version: "0.0.0", isFile: true } };
  }
  return {
    original,
    target: { name: rightParts[0]!, version: rightParts[1] ?? "0.0.0" },
  };
}

/** Parse go.sum into a deduplicated list of {name, version}. */
export function parseGoSum(text: string): Array<{ name: string; version: string }> {
  const seen = new Set<string>();
  const out: Array<{ name: string; version: string }> = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const name = parts[0]!;
    let version = parts[1]!;
    if (version.endsWith("/go.mod")) version = version.slice(0, -"/go.mod".length);
    const key = `${name}@${version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, version });
  }
  return out;
}

export async function scanGo(
  cwd: string,
  detection: EcosystemDetection,
  options: { now?: string } = {}
): Promise<ScanResult> {
  const warnings: string[] = [];
  const missingSignals: string[] = [];
  const generatedAt = options.now ?? new Date().toISOString();

  let rootName = path.basename(cwd);
  const rootVersion: string | undefined = undefined;
  const directDeps: Array<{
    name: string;
    version: string;
    kind: "prod" | "dev" | "optional" | "peer";
    isGit?: boolean;
    isFile?: boolean;
  }> = [];

  const goMod = path.join(cwd, "go.mod");
  if (await pathExists(goMod)) {
    try {
      const text = await readTextFile(goMod);
      const parsed = parseGoMod(text);
      if (parsed.module) rootName = parsed.module;
      for (const r of parsed.requires) {
        if (r.indirect) continue;
        directDeps.push({
          name: r.name,
          version: r.version,
          kind: "prod",
          // Modules that resolve via `replace => ../local` are file sources.
          isFile: r.replaceWith?.isFile,
        });
      }
    } catch (err) {
      warnings.push(`Failed to parse go.mod: ${(err as Error).message}`);
    }
  }

  const goSum = path.join(cwd, "go.sum");
  const allPackages: Array<{ name: string; version: string }> = [];
  let lockfileName: string | undefined;
  let lockfileSize = 0;
  let confidence = detection.confidence;
  let supportedFeatures = detection.supportedFeatures;

  if (await pathExists(goSum)) {
    try {
      const stat = await statSafe(goSum);
      lockfileName = "go.sum";
      lockfileSize = stat?.size ?? 0;
      const sums = parseGoSum(await readTextFile(goSum));
      allPackages.push(...sums);
      confidence = "medium";
      supportedFeatures = GO_SUPPORTED_WITH_SUM;
    } catch (err) {
      warnings.push(`Failed to parse go.sum: ${(err as Error).message}`);
    }
  } else {
    missingSignals.push("no go.sum; transitive modules not enumerated");
  }

  if (allPackages.length === 0) {
    for (const d of directDeps) {
      allPackages.push({ name: d.name, version: d.version });
    }
  }

  missingSignals.push(
    "Go scanner does not yet reconstruct the indirect dependency graph; counts only.",
    "license metadata not extracted (would require module proxy lookups)"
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
    ecosystem: "go",
    ecosystemDisplayName: "Go",
    packageManager: "go",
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
