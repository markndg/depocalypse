import path from "node:path";
import YAML from "yaml";
import { readTextFile, statSafe } from "../utils/fs.js";
import type { DependencyEdge, DependencyKind, PackageNode } from "../types.js";
import type { ParsedPackageLock } from "./packageLock.js";

/**
 * Parse pnpm-lock.yaml into the same normalized graph shape as npm.
 *
 * pnpm support is intentionally best-effort: we extract a flat list of
 * packages, the importers (workspace roots), and synthesize edges from the
 * snapshots section when available. The same node-resolution model used for
 * npm does not apply, so paths are synthetic but stable.
 */

interface PnpmImporter {
  dependencies?: Record<string, { specifier?: string; version?: string }>;
  devDependencies?: Record<string, { specifier?: string; version?: string }>;
  optionalDependencies?: Record<string, { specifier?: string; version?: string }>;
  peerDependencies?: Record<string, { specifier?: string; version?: string }>;
}

interface PnpmPackageEntry {
  resolution?: { integrity?: string; tarball?: string; type?: string };
  engines?: Record<string, string>;
  hasBin?: boolean;
  requiresBuild?: boolean;
  cpu?: string[];
  os?: string[];
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  dev?: boolean;
  optional?: boolean;
  // Older pnpm dumped deps directly here:
  dependencies?: Record<string, string>;
}

interface PnpmSnapshot {
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

interface PnpmLockFile {
  lockfileVersion?: string | number;
  importers?: Record<string, PnpmImporter>;
  packages?: Record<string, PnpmPackageEntry>;
  snapshots?: Record<string, PnpmSnapshot>;
}

/**
 * Split a pnpm package key like "foo@1.2.3" or "@scope/bar@2.0.0(react@18.0.0)"
 * into { name, version }. Suffix metadata in parentheses is discarded for
 * naming purposes but preserved in the original key.
 */
export function splitPnpmKey(key: string): { name: string; version: string } {
  let stripped = key.startsWith("/") ? key.slice(1) : key;
  // Drop trailing peer-suffix metadata "(...)".
  const parenIdx = stripped.indexOf("(");
  if (parenIdx >= 0) stripped = stripped.slice(0, parenIdx);
  // Find the last "@" that isn't the leading scope "@".
  const isScoped = stripped.startsWith("@");
  const searchFrom = isScoped ? 1 : 0;
  const at = stripped.indexOf("@", searchFrom);
  if (at < 0) return { name: stripped, version: "0.0.0" };
  const name = stripped.slice(0, at);
  const version = stripped.slice(at + 1) || "0.0.0";
  return { name, version };
}

function detectSourceFromKey(key: string, entry: PnpmPackageEntry): {
  isGit: boolean;
  isTarball: boolean;
  isFile: boolean;
} {
  const tarball = entry.resolution?.tarball ?? "";
  const type = entry.resolution?.type ?? "";
  if (type === "git" || key.includes("github.com") || tarball.includes(".git")) {
    return { isGit: true, isTarball: false, isFile: false };
  }
  if (type === "directory" || key.startsWith("file:") || key.startsWith("link:")) {
    return { isGit: false, isTarball: false, isFile: true };
  }
  if (tarball && !tarball.includes("registry.npmjs.org") && tarball.endsWith(".tgz")) {
    return { isGit: false, isTarball: true, isFile: false };
  }
  return { isGit: false, isTarball: false, isFile: false };
}

export function parsePnpmLock(raw: string): ParsedPackageLock {
  const doc = YAML.parse(raw) as PnpmLockFile;
  const warnings: string[] = [
    "pnpm support is experimental in v1: counts and risk signals are accurate, but the dependency graph and 'why' explorer are best-effort.",
  ];

  const nodes: PackageNode[] = [];
  const keyToPath = new Map<string, string>();

  // Root node.
  const rootNode: PackageNode = {
    path: "",
    name: "(root)",
    version: "0.0.0",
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
  nodes.push(rootNode);

  // Importers become workspace nodes (except "." which is the project root).
  const importers = doc.importers ?? {};
  for (const [importerKey, importer] of Object.entries(importers)) {
    if (importerKey === ".") {
      const fill = (
        target: Record<string, string>,
        source: Record<string, { specifier?: string; version?: string }> | undefined
      ) => {
        if (!source) return;
        for (const [name, info] of Object.entries(source)) {
          target[name] = info.specifier ?? info.version ?? "*";
        }
      };
      fill(rootNode.dependencies, importer.dependencies);
      fill(rootNode.devDependencies, importer.devDependencies);
      fill(rootNode.optionalDependencies, importer.optionalDependencies);
      fill(rootNode.peerDependencies, importer.peerDependencies);
      continue;
    }
    const wsNode: PackageNode = {
      path: importerKey,
      name: importerKey,
      version: "0.0.0",
      isDev: false,
      isOptional: false,
      isPeer: false,
      isRoot: false,
      isWorkspace: true,
      hasInstallScript: false,
      isGitSource: false,
      isFileSource: false,
      isTarballSource: false,
      dependencies: {},
      devDependencies: {},
      peerDependencies: {},
      optionalDependencies: {},
    };
    nodes.push(wsNode);
  }

  // Packages section.
  const packages = doc.packages ?? {};
  for (const [key, entry] of Object.entries(packages)) {
    const { name, version } = splitPnpmKey(key);
    const synthPath = `node_modules/.pnpm/${key.replace(/\//g, "_")}/node_modules/${name}`;
    keyToPath.set(key, synthPath);
    const source = detectSourceFromKey(key, entry);
    nodes.push({
      path: synthPath,
      name,
      version,
      resolved: entry.resolution?.tarball,
      integrity: entry.resolution?.integrity,
      isDev: Boolean(entry.dev),
      isOptional: Boolean(entry.optional),
      isPeer: false,
      isRoot: false,
      isWorkspace: false,
      hasInstallScript: Boolean(entry.requiresBuild),
      isGitSource: source.isGit,
      isFileSource: source.isFile,
      isTarballSource: source.isTarball,
      dependencies: { ...(entry.dependencies ?? {}) },
      devDependencies: {},
      peerDependencies: { ...(entry.peerDependencies ?? {}) },
      optionalDependencies: { ...(entry.optionalDependencies ?? {}) },
    });
  }

  // Build edges from snapshots (preferred) or fall back to packages.dependencies.
  const edges: DependencyEdge[] = [];
  const snapshots = doc.snapshots ?? {};
  const addEdge = (
    fromKey: string,
    fromPath: string,
    deps: Record<string, string> | undefined,
    kind: DependencyKind
  ) => {
    if (!deps) return;
    for (const [name, ver] of Object.entries(deps)) {
      const childKey = `${name}@${ver}`;
      const toPath = keyToPath.get(childKey) ?? keyToPath.get(`/${childKey}`) ?? null;
      if (!toPath) continue;
      edges.push({ fromPath, toPath, depName: name, kind });
    }
  };
  for (const [key, snap] of Object.entries(snapshots)) {
    const fromPath = keyToPath.get(key);
    if (!fromPath) continue;
    addEdge(key, fromPath, snap.dependencies, "prod");
    addEdge(key, fromPath, snap.optionalDependencies, "optional");
  }
  if (edges.length === 0) {
    for (const [key, entry] of Object.entries(packages)) {
      const fromPath = keyToPath.get(key);
      if (!fromPath) continue;
      addEdge(key, fromPath, entry.dependencies, "prod");
      addEdge(key, fromPath, entry.optionalDependencies, "optional");
    }
  }

  // Root direct deps.
  const rootDirectDeps: ParsedPackageLock["rootDirectDeps"] = [];
  const pushDirect = (
    record: Record<string, string>,
    kind: DependencyKind
  ) => {
    for (const [name, version] of Object.entries(record)) {
      rootDirectDeps.push({ name, version, kind });
    }
  };
  pushDirect(rootNode.dependencies, "prod");
  pushDirect(rootNode.devDependencies, "dev");
  pushDirect(rootNode.peerDependencies, "peer");
  pushDirect(rootNode.optionalDependencies, "optional");

  const lockfileVersion = doc.lockfileVersion
    ? Number(String(doc.lockfileVersion).split(".")[0])
    : undefined;

  const workspaces = Object.keys(importers).filter((k) => k !== ".");

  return {
    packages: nodes,
    edges,
    rootDirectDeps,
    rootName: undefined,
    rootVersion: undefined,
    lockfileVersion,
    workspaces,
    warnings,
  };
}

export async function readPnpmLock(cwd: string): Promise<{
  parsed: ParsedPackageLock;
  lockfileName: string;
  lockfileSize: number;
} | null> {
  const full = path.join(cwd, "pnpm-lock.yaml");
  const stat = await statSafe(full);
  if (!stat || stat.isDir) return null;
  const raw = await readTextFile(full);
  const parsed = parsePnpmLock(raw);
  return { parsed, lockfileName: "pnpm-lock.yaml", lockfileSize: stat.size };
}
