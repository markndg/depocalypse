import path from "node:path";

/**
 * Resolve a path against the working directory, expanding "~" only if the
 * caller passes it literally. Returns an absolute path.
 */
export function resolveCwd(input: string | undefined): string {
  if (!input) return process.cwd();
  if (path.isAbsolute(input)) return input;
  return path.resolve(process.cwd(), input);
}

/**
 * Given a package-lock path key like "node_modules/a/node_modules/b",
 * return its depth measured in "node_modules" segments.
 * The empty string (root) is depth 0.
 */
export function lockfilePathDepth(lockPath: string): number {
  if (!lockPath) return 0;
  const segments = lockPath.split("/node_modules/");
  return segments.length - 1;
}

/**
 * Walk the npm resolution rules to find which lockfile path supplies a
 * given dependency name to a given consumer path.
 *
 * Looks in `<consumer>/node_modules/<name>`, then walks up the
 * "node_modules" chain, falling back to the root scope.
 */
export function resolveNodeModulesPath(
  fromPath: string,
  depName: string,
  knownPaths: Set<string>
): string | null {
  let current = fromPath;
  while (true) {
    const candidate =
      current === "" ? `node_modules/${depName}` : `${current}/node_modules/${depName}`;
    if (knownPaths.has(candidate)) return candidate;
    if (current === "") return null;
    const idx = current.lastIndexOf("/node_modules/");
    if (idx === -1) {
      // Workspace-rooted path like "packages/foo" — fall back to project root.
      current = "";
    } else {
      current = current.slice(0, idx);
    }
  }
}
