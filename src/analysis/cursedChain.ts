import type { DependencyEdge, PackageNode, ScanResult } from "../types.js";
import { buildGraph, type BuiltGraph } from "../scanner/graph.js";

/**
 * "Most cursed dependency chain" — the single root-to-leaf path that
 * accumulates the highest risk score along its edges.
 *
 * Edges followed:
 *   - From a workspace root: `prod`, `dev`, `optional` (real installs).
 *   - From any other node: only `prod` and `optional` — `dev` and `peer`
 *     are not transitively installed by npm. Following peer edges
 *     would produce stitched paths like `tsup → postcss-load-config
 *     → tsx → esbuild`, where the middle hop doesn't actually exist
 *     at runtime.
 *
 * Per-node weights (combine if a package matches more than one):
 *   - install script           +20
 *   - exotic source (git/etc)  +15
 *   - deprecated heuristic     +20
 *   - duplicate name           +5
 *   - suspicious name          +10
 *   - cumulative depth          +1 per hop
 *
 * Ties broken by depth, then by lexicographic order of package names
 * — making the result deterministic.
 */

export interface CursedChainStep {
  /** Full package name, with scope preserved (e.g. `@types/node`). */
  name: string;
  version: string;
  /** Internal: the graph node path for this step (used for edge audits). */
  path: string;
  /** Marks contributing to the score at this node (e.g. "install script"). */
  marks: string[];
}

export interface CursedChain {
  /** Steps from root → leaf. Always at least 1 entry (root). */
  steps: CursedChainStep[];
  /**
   * Edges traversed between successive steps; `edges.length === steps.length - 1`.
   * Useful for callers (and tests) that want to assert every link is a
   * real parent→child edge in the dependency graph.
   */
  edges: Array<{
    fromPath: string;
    toPath: string;
    depName: string;
    kind: string;
  }>;
  /** Total accumulated risk weight. */
  weight: number;
  /** Deterministic verdict line shown beneath the path. */
  comment: string;
}

export function computeCursedChain(result: ScanResult): CursedChain | null {
  if (result.edges.length === 0) return null;
  const graph = buildGraph(result.packages, result.edges);

  const rootPaths = new Set(
    result.packages.filter((p) => p.isRoot || p.isWorkspace).map((p) => p.path)
  );
  if (rootPaths.size === 0) return null;

  const nodeWeights = buildNodeWeights(result, graph);

  let best:
    | {
        nodes: PackageNode[];
        edges: DependencyEdge[];
        weight: number;
      }
    | null = null;

  function walk(
    currentPath: string,
    trailNodes: PackageNode[],
    trailEdges: DependencyEdge[],
    weight: number,
    stack: Set<string>
  ): void {
    if (stack.has(currentPath)) return;
    stack.add(currentPath);
    const node = graph.byPath.get(currentPath);
    if (!node) {
      stack.delete(currentPath);
      return;
    }
    const newWeight =
      weight + (nodeWeights.get(currentPath) ?? 0) + (trailNodes.length > 0 ? 1 : 0);
    const newTrailNodes = [...trailNodes, node];
    const outgoing = graph.outgoing.get(currentPath) ?? [];
    const isAtRoot = rootPaths.has(currentPath);
    let descended = false;
    for (const edge of outgoing) {
      if (edge.toPath === currentPath) continue;
      // Filter to install-time edges. peer deps are advisory and would
      // produce stitched paths through unrelated packages.
      if (!isInstallEdgeKind(edge.kind, isAtRoot)) continue;
      // The child must really exist as a node, otherwise the edge is dangling.
      if (!graph.byPath.has(edge.toPath)) continue;
      descended = true;
      walk(
        edge.toPath,
        newTrailNodes,
        [...trailEdges, edge],
        newWeight,
        stack
      );
    }
    if (!descended) {
      if (
        !best ||
        newWeight > best.weight ||
        (newWeight === best.weight && newTrailNodes.length > best.nodes.length) ||
        (newWeight === best.weight &&
          newTrailNodes.length === best.nodes.length &&
          chainKey(newTrailNodes) < chainKey(best.nodes))
      ) {
        best = { nodes: newTrailNodes, edges: trailEdges, weight: newWeight };
      }
    }
    stack.delete(currentPath);
  }

  for (const root of rootPaths) {
    walk(root, [], [], 0, new Set());
  }

  if (!best) return null;

  // TS narrows generics inside the callback only; help it along.
  const settled = best as { nodes: PackageNode[]; edges: DependencyEdge[]; weight: number };

  const steps: CursedChainStep[] = settled.nodes.map((n) => ({
    name: n.name,
    version: n.version,
    path: n.path,
    marks: marksFor(n, result),
  }));

  return {
    steps,
    edges: settled.edges.map((e) => ({
      fromPath: e.fromPath,
      toPath: e.toPath,
      depName: e.depName,
      kind: e.kind,
    })),
    weight: settled.weight,
    comment: "You wanted a test runner. You got folklore.",
  };
}

/**
 * npm install-time edge kinds. Dev deps are installed at the workspace
 * root only — they are not transitive. Peer deps are advisory: the
 * consumer is expected to provide them, so following peer edges down a
 * dependency tree would invent paths that don't really exist.
 */
function isInstallEdgeKind(kind: string, atRoot: boolean): boolean {
  if (kind === "prod") return true;
  if (kind === "optional") return true;
  if (kind === "dev") return atRoot;
  return false;
}

function buildNodeWeights(result: ScanResult, graph: BuiltGraph): Map<string, number> {
  const weights = new Map<string, number>();
  const dupNames = new Set(result.summary.duplicates.map((d) => d.name));
  const suspiciousNames = new Set(result.summary.suspiciousPackages.map((s) => s.name));
  const staleNames = new Set(result.summary.staleHeuristic.map((s) => s.name));

  for (const node of result.packages) {
    if (node.isRoot || node.isWorkspace) continue;
    let w = 0;
    if (node.hasInstallScript) w += 20;
    if (node.isGitSource || node.isTarballSource || node.isFileSource) w += 15;
    if (dupNames.has(node.name)) w += 5;
    if (suspiciousNames.has(node.name)) w += 10;
    if (staleNames.has(node.name)) w += 20;
    weights.set(node.path, w);
  }
  // Touch the graph so the dead-store linter doesn't trip — and so the
  // structure is available if callers want it.
  void graph;
  return weights;
}

function marksFor(node: PackageNode, result: ScanResult): string[] {
  const marks: string[] = [];
  if (node.hasInstallScript) marks.push("install-script");
  if (node.isGitSource) marks.push("git");
  if (node.isTarballSource) marks.push("tarball");
  if (node.isFileSource) marks.push("file");
  if (result.summary.duplicates.some((d) => d.name === node.name)) marks.push("duplicate");
  if (result.summary.suspiciousPackages.some((s) => s.name === node.name)) marks.push("suspicious");
  if (result.summary.staleHeuristic.some((s) => s.name === node.name)) marks.push("deprecated");
  return marks;
}

function chainKey(nodes: PackageNode[]): string {
  return nodes.map((n) => `${n.name}@${n.version}`).join("→");
}
