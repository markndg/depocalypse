import type { ScanOptions, ScanResult } from "../types.js";
import {
  detectEcosystems,
  getScanner,
  pickPrimary,
} from "../ecosystems/detect.js";
import { javascriptScanner, scanJavaScript } from "../ecosystems/javascript/scanner.js";

export { explainWhy } from "./why.js";
export { buildGraph } from "./graph.js";

/**
 * Run the dispatching scan. Detects all ecosystems in `cwd`, picks the
 * primary (or the one requested via `options.ecosystem`), and asks that
 * scanner to do the real work.
 *
 * If no ecosystem can be detected the JavaScript scanner is used in
 * "manifest-only" mode so we still produce a (mostly empty) result with
 * a clear warning rather than crashing.
 */
export async function scan(options: ScanOptions): Promise<ScanResult> {
  const cwd = options.cwd;
  const detections = await detectEcosystems(cwd);

  if (detections.length === 0) {
    // Nothing matched — fall back to the JS scanner so users get a
    // helpful "no lockfile" message and an empty-but-valid report.
    const empty = {
      id: "javascript" as const,
      displayName: "JavaScript / TypeScript",
      confidence: "low" as const,
      files: [] as string[],
      rootPath: cwd,
      additionalRoots: [] as string[],
      supportedFeatures: {
        directDependencies: false,
        devDependencies: false,
        transitiveDependencies: false,
        dependencyGraph: false,
        installScripts: false,
        licenseInfo: false,
        exoticSources: false,
        duplicateDetection: false,
        maxDepth: false,
        installDirSize: false,
      },
    };
    const result = await scanJavaScript(cwd, empty, {
      measureNodeModules: options.measureNodeModules,
      now: options.now,
    });
    result.detectedEcosystems = [];
    if (!result.warnings.find((w) => w.toLowerCase().includes("no lockfile"))) {
      result.warnings.push(
        "No supported manifest detected (package.json, pyproject.toml, Cargo.toml, go.mod, ...)."
      );
    }
    return result;
  }

  const primary = pickPrimary(detections, options.ecosystem);
  if (!primary) {
    throw new Error(
      `Requested ecosystem "${options.ecosystem}" was not detected in ${cwd}.`
    );
  }

  const scanner = getScanner(primary.id) ?? javascriptScanner;
  const result =
    primary.id === "javascript"
      ? await scanJavaScript(cwd, primary, {
          measureNodeModules: options.measureNodeModules,
          now: options.now,
        })
      : await scanner.scan(cwd, primary);

  result.detectedEcosystems = detections;
  return result;
}

/**
 * Scan every detected ecosystem in `cwd` separately. Useful with
 * `depocalypse scan --all`.
 */
export async function scanAll(options: ScanOptions): Promise<ScanResult[]> {
  const cwd = options.cwd;
  const detections = await detectEcosystems(cwd);
  if (detections.length === 0) {
    return [await scan(options)];
  }
  const results: ScanResult[] = [];
  for (const det of detections) {
    const scanner = getScanner(det.id) ?? javascriptScanner;
    const one =
      det.id === "javascript"
        ? await scanJavaScript(cwd, det, {
            measureNodeModules: options.measureNodeModules,
            now: options.now,
          })
        : await scanner.scan(cwd, det);
    one.detectedEcosystems = detections;
    results.push(one);
  }
  return results;
}
