import path from "node:path";
import { readJsonFile, statSafe } from "../utils/fs.js";
import { resolveNodeModulesPath } from "../utils/paths.js";
import type {
  DependencyEdge,
  DependencyKind,
  PackageManifest,
  PackageNode,
} from "../types.js";

/**
 * Shape of a single entry in package-lock.json v2/v3 `packages` map.
 * Only the fields we care about; the rest are tolerated.
 */
interface PackageLockEntry {
  name?: string;
  version?: string;
  resolved?: string;
  integrity?: string;
  dev?: boolean;
  devOptional?: boolean;
  optional?: boolean;
  peer?: boolean;
  link?: boolean;
  hasInstallScript?: boolean;
  inBundle?: boolean;
  license?: string | string[];
  workspaces?: string[] | { packages?: string[] };
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

interface PackageLockV1Dependency {
  version?: string;
  resolved?: string;
  integrity?: string;
  dev?: boolean;
  optional?: boolean;
  bundled?: boolean;
  requires?: Record<string, string>;
  dependencies?: Record<string, PackageLockV1Dependency>;
}

export interface PackageLockFile {
  name?: string;
  version?: string;
  lockfileVersion?: number;
  packages?: Record<string, PackageLockEntry>;
  dependencies?: Record<string, PackageLockV1Dependency>;
  workspaces?: string[] | { packages?: string[] };
}

export interface ParsedPackageLock {
  packages: PackageNode[];
  edges: DependencyEdge[];
  rootDirectDeps: Array<{ name: string; version: string; kind: DependencyKind }>;
  rootName?: string;
  rootVersion?: string;
  lockfileVersion?: number;
  workspaces: string[];
  warnings: string[];
}

function asLicense(v: unknown): string | undefined {
  if (typeof v === "string") return v;
  if (Array.isArray(v) && v.length > 0 && typeof v[0] === "string") return v.join(" OR ");
  if (v && typeof v === "object") {
    const t = (v as { type?: unknown }).type;
    if (typeof t === "string") return t;
  }
  return undefined;
}

function detectSource(resolved: string | undefined): {
  isGit: boolean;
  isTarball: boolean;
  isFile: boolean;
} {
  if (!resolved) return { isGit: false, isTarball: false, isFile: false };
  const lower = resolved.toLowerCase();
  if (
    lower.startsWith("git+") ||
    lower.startsWith("git://") ||
    lower.startsWith("git@") ||
    lower.startsWith("github:") ||
    lower.includes(".git#") ||
    lower.endsWith(".git")
  ) {
    return { isGit: true, isTarball: false, isFile: false };
  }
  if (lower.startsWith("file:") || lower.startsWith("link:")) {
    return { isGit: false, isTarball: false, isFile: true };
  }
  if (lower.endsWith(".tgz") || lower.endsWith(".tar.gz") || lower.endsWith(".tar")) {
    if (lower.startsWith("https://registry.npmjs.org/") || lower.includes("/npm/")) {
      // Registry tarball — not "exotic".
      return { isGit: false, isTarball: false, isFile: false };
    }
    return { isGit: false, isTarball: true, isFile: false };
  }
  return { isGit: false, isTarball: false, isFile: false };
}

/**
 * Extract the package name from a lockfile path key.
 *
 * npm v2/v3 uses keys like `node_modules/foo` and
 * `node_modules/a/node_modules/b` (no leading slash before the first
 * `node_modules`). Workspace roots use paths like `packages/foo`.
 */
/**
 * Extract the npm package name from a lockfile path.
 *
 * npm packages may be scoped (`@scope/name`), in which case the path
 * has *two* segments under `node_modules/`. We mustn't collapse to
 * just the scope. Examples:
 *
 *   node_modules/lodash                                 → lodash
 *   node_modules/@types/node                            → @types/node
 *   node_modules/foo/node_modules/@jridgewell/codec     → @jridgewell/codec
 *
 * For workspace paths (no `node_modules/`), we return the last
 * segment, or the last two segments if the parent begins with `@`.
 */
function nameFromPath(p: string): string {
  if (!p) return "";
  const marker = "node_modules/";
  const idx = p.lastIndexOf(marker);
  if (idx >= 0) {
    const rest = p.slice(idx + marker.length);
    const parts = rest.split("/").filter(Boolean);
    if (parts.length === 0) return rest;
    const first = parts[0]!;
    if (first.startsWith("@") && parts.length >= 2) {
      return `${first}/${parts[1]}`;
    }
    return first;
  }
  // Workspace package path without node_modules segment.
  const parts = p.split("/").filter(Boolean);
  if (parts.length === 0) return p;
  const last = parts[parts.length - 1]!;
  const prev = parts.length >= 2 ? parts[parts.length - 2]! : "";
  if (prev.startsWith("@")) return `${prev}/${last}`;
  return last;
}

function readWorkspaces(entry: PackageLockEntry | PackageLockFile): string[] {
  const ws = entry.workspaces;
  if (!ws) return [];
  if (Array.isArray(ws)) return ws;
  if (ws.packages && Array.isArray(ws.packages)) return ws.packages;
  return [];
}

export async function readManifestSafe(cwd: string): Promise<PackageManifest | null> {
  const pj = path.join(cwd, "package.json");
  try {
    return await readJsonFile<PackageManifest>(pj);
  } catch {
    return null;
  }
}

/**
 * Parse an npm package-lock.json (v1, v2, or v3) into a normalized graph.
 */
export function parsePackageLock(lock: PackageLockFile): ParsedPackageLock {
  const warnings: string[] = [];
  const lockfileVersion = lock.lockfileVersion ?? 1;

  if (lockfileVersion === 1 || !lock.packages) {
    return parseV1Lock(lock, warnings);
  }

  const nodes: PackageNode[] = [];
  const pathSet = new Set<string>();
  const linkTargets = new Map<string, string>(); // node_modules/foo -> packages/foo

  // First pass: register all paths (so we can resolve dependencies later).
  for (const lockPath of Object.keys(lock.packages)) {
    pathSet.add(lockPath);
  }

  // Second pass: build nodes.
  for (const [lockPath, raw] of Object.entries(lock.packages)) {
    const entry = raw ?? {};
    if (entry.link === true && typeof entry.resolved === "string") {
      // Link to a workspace. The actual node lives at `entry.resolved`.
      linkTargets.set(lockPath, entry.resolved);
      continue;
    }
    const name = entry.name ?? nameFromPath(lockPath) ?? "";
    const version = entry.version ?? "0.0.0";
    const source = detectSource(entry.resolved);
    const isRoot = lockPath === "";
    const isWorkspace = !isRoot && !lockPath.includes("node_modules/");
    const node: PackageNode = {
      path: lockPath,
      name: name || (isRoot ? "(root)" : "(unknown)"),
      version,
      resolved: entry.resolved,
      integrity: entry.integrity,
      isDev: Boolean(entry.dev),
      isOptional: Boolean(entry.optional),
      isPeer: Boolean(entry.peer),
      isRoot,
      isWorkspace,
      hasInstallScript: Boolean(entry.hasInstallScript),
      isGitSource: source.isGit,
      isFileSource: source.isFile,
      isTarballSource: source.isTarball,
      license: asLicense(entry.license),
      dependencies: { ...(entry.dependencies ?? {}) },
      devDependencies: { ...(entry.devDependencies ?? {}) },
      peerDependencies: { ...(entry.peerDependencies ?? {}) },
      optionalDependencies: { ...(entry.optionalDependencies ?? {}) },
    };
    nodes.push(node);
  }

  // Resolve link targets to actual workspace nodes so resolution finds them.
  const pathToNode = new Map(nodes.map((n) => [n.path, n] as const));
  for (const [linkPath, target] of linkTargets) {
    const actual = pathToNode.get(target);
    if (actual) {
      // Add a phantom node entry under the link path that mirrors the workspace.
      // This way `node_modules/<workspace>` resolves to the workspace node.
      const aliased: PackageNode = { ...actual, path: linkPath, isWorkspace: true };
      pathToNode.set(linkPath, aliased);
      nodes.push(aliased);
      pathSet.add(linkPath);
    }
  }

  // Build edges using node resolution rules.
  const edges: DependencyEdge[] = [];
  for (const node of nodes) {
    const kindMap: Array<[Record<string, string>, DependencyKind]> = [
      [node.dependencies, "prod"],
      [node.devDependencies, "dev"],
      [node.peerDependencies, "peer"],
      [node.optionalDependencies, "optional"],
    ];
    for (const [map, kind] of kindMap) {
      for (const depName of Object.keys(map)) {
        const resolvedPath = resolveNodeModulesPath(node.path, depName, pathSet);
        if (!resolvedPath) continue;
        edges.push({
          fromPath: node.path,
          toPath: resolvedPath,
          depName,
          kind,
        });
      }
    }
  }

  // Determine root direct deps from the root entry.
  const rootEntry = lock.packages[""] ?? {};
  const rootDirectDeps: ParsedPackageLock["rootDirectDeps"] = [];
  const addDirect = (record: Record<string, string> | undefined, kind: DependencyKind) => {
    if (!record) return;
    for (const [name, version] of Object.entries(record)) {
      rootDirectDeps.push({ name, version, kind });
    }
  };
  addDirect(rootEntry.dependencies, "prod");
  addDirect(rootEntry.devDependencies, "dev");
  addDirect(rootEntry.peerDependencies, "peer");
  addDirect(rootEntry.optionalDependencies, "optional");

  const workspaces = readWorkspaces(rootEntry);

  return {
    packages: nodes,
    edges,
    rootDirectDeps,
    rootName: rootEntry.name ?? lock.name,
    rootVersion: rootEntry.version ?? lock.version,
    lockfileVersion,
    workspaces,
    warnings,
  };
}

/**
 * Best-effort parsing for npm lockfileVersion 1. We synthesize a packages map
 * from the recursive `dependencies` tree.
 */
function parseV1Lock(lock: PackageLockFile, warnings: string[]): ParsedPackageLock {
  warnings.push(
    "package-lock.json is lockfileVersion 1 (legacy). Some metadata is limited; upgrade npm for richer results."
  );
  const nodes: PackageNode[] = [];
  const pathSet = new Set<string>();

  const rootNode: PackageNode = {
    path: "",
    name: lock.name ?? "(root)",
    version: lock.version ?? "0.0.0",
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
  pathSet.add("");

  function walk(
    deps: Record<string, PackageLockV1Dependency> | undefined,
    parentPath: string
  ): void {
    if (!deps) return;
    for (const [name, dep] of Object.entries(deps)) {
      const p = parentPath === "" ? `node_modules/${name}` : `${parentPath}/node_modules/${name}`;
      const source = detectSource(dep.resolved);
      const node: PackageNode = {
        path: p,
        name,
        version: dep.version ?? "0.0.0",
        resolved: dep.resolved,
        integrity: dep.integrity,
        isDev: Boolean(dep.dev),
        isOptional: Boolean(dep.optional),
        isPeer: false,
        isRoot: false,
        isWorkspace: false,
        hasInstallScript: false,
        isGitSource: source.isGit,
        isFileSource: source.isFile,
        isTarballSource: source.isTarball,
        dependencies: { ...(dep.requires ?? {}) },
        devDependencies: {},
        peerDependencies: {},
        optionalDependencies: {},
      };
      nodes.push(node);
      pathSet.add(p);
      walk(dep.dependencies, p);
    }
  }

  walk(lock.dependencies, "");

  // Synthesize root direct deps from top-level dependencies map.
  const rootDirectDeps: ParsedPackageLock["rootDirectDeps"] = [];
  if (lock.dependencies) {
    for (const [name, dep] of Object.entries(lock.dependencies)) {
      rootDirectDeps.push({
        name,
        version: dep.version ?? "*",
        kind: dep.dev ? "dev" : dep.optional ? "optional" : "prod",
      });
    }
  }

  const edges: DependencyEdge[] = [];
  for (const node of nodes) {
    for (const [depName] of Object.entries(node.dependencies)) {
      const resolved = resolveNodeModulesPath(node.path, depName, pathSet);
      if (!resolved) continue;
      edges.push({
        fromPath: node.path,
        toPath: resolved,
        depName,
        kind: "prod",
      });
    }
  }

  return {
    packages: nodes,
    edges,
    rootDirectDeps,
    rootName: lock.name,
    rootVersion: lock.version,
    lockfileVersion: lock.lockfileVersion ?? 1,
    workspaces: readWorkspaces(lock),
    warnings,
  };
}

/**
 * Read and parse the npm lockfile in the given cwd, returning null if missing.
 */
export async function readPackageLock(cwd: string): Promise<{
  parsed: ParsedPackageLock;
  lockfileName: string;
  lockfileSize: number;
} | null> {
  const candidates = ["package-lock.json", "npm-shrinkwrap.json"];
  for (const candidate of candidates) {
    const full = path.join(cwd, candidate);
    const stat = await statSafe(full);
    if (!stat || stat.isDir) continue;
    const raw = await readJsonFile<PackageLockFile>(full);
    const parsed = parsePackageLock(raw);
    return { parsed, lockfileName: candidate, lockfileSize: stat.size };
  }
  return null;
}
