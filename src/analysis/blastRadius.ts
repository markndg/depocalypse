import type { ScanResult } from "../types.js";
import { buildGraph, type BuiltGraph } from "../scanner/graph.js";

/**
 * "Single package blast radius" — for each direct dependency, count
 * the transitive packages, duplicate groups, install scripts, and
 * suspicious names that are *exclusive* to it.
 *
 * A package is exclusive to direct dep X if X is the only direct dep
 * (apart from a workspace root) that can reach it. This is the set
 * of packages that would vanish from the tree if X was removed.
 */

export interface BlastRadiusEntry {
  name: string;
  version: string;
  /** Number of transitive packages reachable exclusively through this direct dep. */
  exclusiveTransitives: number;
  /** Number of duplicate name groups whose duplicates live exclusively under this dep. */
  exclusiveDuplicateGroups: number;
  /** Number of install-script packages reachable exclusively through this dep. */
  exclusiveInstallScripts: number;
  /** Number of suspicious-name packages reachable exclusively through this dep. */
  exclusiveSuspicious: number;
  /** Rough estimate of score points this dep contributes (capped 0..100). */
  approxScoreContribution: number;
}

export function computeBlastRadius(result: ScanResult, limit = 8): BlastRadiusEntry[] {
  const graph = buildGraph(result.packages, result.edges);
  const rootPaths = result.packages
    .filter((p) => p.isRoot || p.isWorkspace)
    .map((p) => p.path);
  if (rootPaths.length === 0) return [];

  // Map every direct-dep entry to the package path it points at.
  const directReachability = new Map<
    string,
    { name: string; version: string; reachable: Set<string> }
  >();

  for (const rootPath of rootPaths) {
    const outgoing = graph.outgoing.get(rootPath) ?? [];
    for (const edge of outgoing) {
      // Only follow install-time direct deps (prod/dev/optional). Peer
      // deps at the root are advisory and would over-count blast radius.
      if (edge.kind === "peer") continue;
      const target = graph.byPath.get(edge.toPath);
      if (!target || target.isRoot || target.isWorkspace) continue;
      const key = `${target.name}@${target.version}`;
      if (directReachability.has(key)) continue;
      const reachable = installReachableFrom(graph, edge.toPath);
      // Include the direct dep itself.
      reachable.add(edge.toPath);
      directReachability.set(key, {
        name: target.name,
        version: target.version,
        reachable,
      });
    }
  }

  // Build owner counts: how many distinct direct deps reach each package path.
  const ownersCount = new Map<string, number>();
  for (const { reachable } of directReachability.values()) {
    for (const path of reachable) {
      ownersCount.set(path, (ownersCount.get(path) ?? 0) + 1);
    }
  }

  const installScriptPaths = new Set(
    result.summary.installScriptPackages.map((p) => p.path)
  );
  const suspiciousNames = new Set(result.summary.suspiciousPackages.map((s) => s.name));
  const duplicateNames = new Set(result.summary.duplicates.map((d) => d.name));

  const out: BlastRadiusEntry[] = [];
  for (const { name, version, reachable } of directReachability.values()) {
    let transitives = 0;
    let installs = 0;
    let suspicious = 0;
    const exclusiveDupNames = new Set<string>();
    for (const path of reachable) {
      if ((ownersCount.get(path) ?? 0) !== 1) continue;
      transitives++;
      const node = graph.byPath.get(path);
      if (!node) continue;
      if (installScriptPaths.has(path)) installs++;
      if (suspiciousNames.has(node.name)) suspicious++;
      if (duplicateNames.has(node.name)) exclusiveDupNames.add(node.name);
    }
    out.push({
      name,
      version,
      exclusiveTransitives: transitives,
      exclusiveDuplicateGroups: exclusiveDupNames.size,
      exclusiveInstallScripts: installs,
      exclusiveSuspicious: suspicious,
      approxScoreContribution: estimateContribution(
        transitives,
        installs,
        suspicious,
        exclusiveDupNames.size,
        result
      ),
    });
  }

  out.sort(
    (a, b) =>
      b.exclusiveTransitives - a.exclusiveTransitives ||
      b.exclusiveInstallScripts - a.exclusiveInstallScripts ||
      a.name.localeCompare(b.name)
  );
  return out.slice(0, limit);
}

/**
 * Variant of `reachableFrom` that only walks install-time edges: a
 * non-root package's children at runtime are its `prod` and
 * `optional` deps, not its `dev` or `peer` deps.
 */
function installReachableFrom(graph: BuiltGraph, fromPath: string): Set<string> {
  const visited = new Set<string>();
  const stack: string[] = [fromPath];
  while (stack.length > 0) {
    const current = stack.pop()!;
    const out = graph.outgoing.get(current) ?? [];
    for (const edge of out) {
      if (edge.kind === "peer" || edge.kind === "dev") continue;
      if (visited.has(edge.toPath)) continue;
      if (edge.toPath === fromPath) continue;
      visited.add(edge.toPath);
      stack.push(edge.toPath);
    }
  }
  return visited;
}

/**
 * Crude estimate of how many score points a direct dep contributes,
 * based on its exclusive blast radius. Mirrors the scorer's
 * proportional contributions so the value is honest at a glance.
 */
function estimateContribution(
  transitives: number,
  installs: number,
  suspicious: number,
  dupGroups: number,
  result: ScanResult
): number {
  const total = Math.max(1, result.summary.totalUniquePackages);
  // Share of total-deps factor (max 25) proportional to exclusive count.
  const totalDepsShare = (transitives / total) * 25;
  // Each install script roughly 1.5 points (capped at 10 total).
  const installShare = Math.min(10, installs * 1.5);
  // Each suspicious name ~1.5 points (capped at 8 total).
  const suspiciousShare = Math.min(8, suspicious * 1.5);
  // Each duplicate group ~1.2 points (capped at 15 total).
  const dupShare = Math.min(15, dupGroups * 1.2);
  return Math.round(totalDepsShare + installShare + suspiciousShare + dupShare);
}
