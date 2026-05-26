import type { PackageNode } from "../types.js";
import type { BuiltGraph } from "./graph.js";

export interface WhyPathStep {
  name: string;
  version: string;
  path: string;
}

export interface WhyResult {
  /** Matched packages (one per install location/version). */
  matches: PackageNode[];
  /** All discovered paths from a root to a matched package. */
  paths: WhyPathStep[][];
}

export interface WhyOptions {
  /** Optional exact version. If omitted, all versions match. */
  version?: string;
  /** Caps the number of paths returned per match (default 8). */
  maxPathsPerMatch?: number;
}

/**
 * Find one or more paths from the project root to a given package by name.
 *
 * Uses BFS over reverse edges. Each match (one per install location) gets
 * its own list of shortest-paths-first results, capped by `maxPathsPerMatch`.
 */
export function explainWhy(
  graph: BuiltGraph,
  rootPaths: string[],
  name: string,
  options: WhyOptions = {}
): WhyResult {
  const maxPathsPerMatch = options.maxPathsPerMatch ?? 8;
  const candidates = (graph.byName.get(name) ?? []).filter((node) => {
    if (node.isRoot || node.isWorkspace) return false;
    if (options.version && node.version !== options.version) return false;
    return true;
  });

  const rootSet = new Set(rootPaths);
  const paths: WhyPathStep[][] = [];

  for (const match of candidates) {
    // BFS from match outward via incoming edges until we hit a root path.
    interface State {
      path: string;
      trail: string[]; // sequence of paths from match back to here (reverse order)
    }
    const initial: State = { path: match.path, trail: [match.path] };
    const queue: State[] = [initial];
    const seen = new Set<string>([match.path]);
    let found = 0;
    while (queue.length > 0 && found < maxPathsPerMatch) {
      const state = queue.shift()!;
      if (rootSet.has(state.path) && state.path !== match.path) {
        // Build a forward path: root -> ... -> match.
        const forward = state.trail.slice().reverse();
        paths.push(
          forward.map((p) => {
            const node = graph.byPath.get(p);
            return {
              name: node?.name ?? "(unknown)",
              version: node?.version ?? "0.0.0",
              path: p,
            };
          })
        );
        found++;
        continue;
      }
      const incoming = graph.incoming.get(state.path) ?? [];
      for (const edge of incoming) {
        if (seen.has(edge.fromPath)) continue;
        seen.add(edge.fromPath);
        queue.push({ path: edge.fromPath, trail: [...state.trail, edge.fromPath] });
      }
    }
  }

  return { matches: candidates, paths };
}
