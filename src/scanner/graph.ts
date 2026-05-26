import type {
  BranchSummary,
  DependencyEdge,
  DuplicateGroup,
  PackageNode,
} from "../types.js";

export interface BuiltGraph {
  /** path -> node */
  byPath: Map<string, PackageNode>;
  /** name -> list of nodes with that name */
  byName: Map<string, PackageNode[]>;
  /** path -> outgoing edges */
  outgoing: Map<string, DependencyEdge[]>;
  /** path -> incoming edges */
  incoming: Map<string, DependencyEdge[]>;
}

export function buildGraph(packages: PackageNode[], edges: DependencyEdge[]): BuiltGraph {
  const byPath = new Map<string, PackageNode>();
  const byName = new Map<string, PackageNode[]>();
  const outgoing = new Map<string, DependencyEdge[]>();
  const incoming = new Map<string, DependencyEdge[]>();
  for (const pkg of packages) {
    byPath.set(pkg.path, pkg);
    const list = byName.get(pkg.name);
    if (list) list.push(pkg);
    else byName.set(pkg.name, [pkg]);
  }
  for (const edge of edges) {
    const o = outgoing.get(edge.fromPath);
    if (o) o.push(edge);
    else outgoing.set(edge.fromPath, [edge]);
    const i = incoming.get(edge.toPath);
    if (i) i.push(edge);
    else incoming.set(edge.toPath, [edge]);
  }
  return { byPath, byName, outgoing, incoming };
}

/**
 * Collect all unique package paths reachable from a starting path, excluding
 * the starting path itself.
 */
export function reachableFrom(graph: BuiltGraph, fromPath: string): Set<string> {
  const visited = new Set<string>();
  const stack: string[] = [fromPath];
  while (stack.length > 0) {
    const current = stack.pop()!;
    const out = graph.outgoing.get(current) ?? [];
    for (const edge of out) {
      if (visited.has(edge.toPath)) continue;
      if (edge.toPath === fromPath) continue;
      visited.add(edge.toPath);
      stack.push(edge.toPath);
    }
  }
  return visited;
}

/**
 * Maximum dependency depth across the graph, starting from root paths.
 *
 * Uses DFS with a recursion-stack set so cycles cannot spin forever. This
 * measures the longest simple path from any root, which matches how npm
 * trees are usually reasoned about.
 */
export function maxDepthFromRoots(graph: BuiltGraph, rootPaths: string[]): number {
  let max = 0;

  function walk(path: string, depth: number, stack: Set<string>): void {
    if (stack.has(path)) return;
    if (depth > max) max = depth;
    stack.add(path);
    for (const edge of graph.outgoing.get(path) ?? []) {
      if (edge.toPath === path) continue;
      walk(edge.toPath, depth + 1, stack);
    }
    stack.delete(path);
  }

  for (const root of rootPaths) {
    walk(root, 0, new Set());
  }
  return max;
}

/**
 * Group packages by name and find duplicates (same name, more than one version).
 * Versions are sorted ascending lexicographically (sufficient for reporting).
 */
export function findDuplicates(packages: PackageNode[]): DuplicateGroup[] {
  const groups = new Map<string, Set<string>>();
  for (const pkg of packages) {
    if (pkg.isRoot || pkg.isWorkspace) continue;
    const set = groups.get(pkg.name);
    if (set) set.add(pkg.version);
    else groups.set(pkg.name, new Set([pkg.version]));
  }
  const dups: DuplicateGroup[] = [];
  for (const [name, versions] of groups) {
    if (versions.size > 1) {
      dups.push({ name, versions: [...versions].sort(), count: versions.size });
    }
  }
  return dups.sort((a, b) => (b.count - a.count) || a.name.localeCompare(b.name));
}

/**
 * For each direct dependency of root, count reachable transitive packages
 * and pick the heaviest branches. The returned list is sorted by size desc.
 */
export function heaviestBranches(
  graph: BuiltGraph,
  rootDeps: Array<{ name: string; version: string }>,
  rootPath: string,
  limit = 10
): BranchSummary[] {
  const summaries: BranchSummary[] = [];
  const directEdges = graph.outgoing.get(rootPath) ?? [];
  for (const dep of rootDeps) {
    const edge = directEdges.find((e) => e.depName === dep.name);
    if (!edge) continue;
    const reachable = reachableFrom(graph, edge.toPath);
    const names = new Set<string>();
    for (const p of reachable) {
      const node = graph.byPath.get(p);
      if (node && !node.isRoot && !node.isWorkspace) names.add(node.name);
    }
    const top = [...names].sort().slice(0, 8);
    summaries.push({
      rootDependency: dep.name,
      rootVersion: graph.byPath.get(edge.toPath)?.version ?? dep.version,
      size: names.size,
      topPackages: top,
    });
  }
  summaries.sort((a, b) => b.size - a.size || a.rootDependency.localeCompare(b.rootDependency));
  return summaries.slice(0, limit);
}
