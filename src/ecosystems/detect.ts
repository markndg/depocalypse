import fs from "node:fs/promises";
import path from "node:path";
import { javascriptScanner } from "./javascript/scanner.js";
import { pythonScanner } from "./python/scanner.js";
import { rustScanner } from "./rust/scanner.js";
import { goScanner } from "./go/scanner.js";
import type { EcosystemDetection, EcosystemId, EcosystemScanner } from "./types.js";

/**
 * Ordered registry of ecosystem scanners. Order matters when multiple
 * ecosystems are present: the first match wins as the "primary" unless
 * the user passes `--ecosystem` to override.
 *
 * JavaScript is intentionally first — it's still the most common case
 * and has full-confidence support.
 */
export const ECOSYSTEM_SCANNERS: readonly EcosystemScanner[] = [
  javascriptScanner,
  pythonScanner,
  rustScanner,
  goScanner,
];

export function getScanner(id: EcosystemId): EcosystemScanner | null {
  return ECOSYSTEM_SCANNERS.find((s) => s.id === id) ?? null;
}

/** Parse CLI `--ecosystem` values (aliases: js, py, rs, ...). */
export function normalizeEcosystemId(raw: string): EcosystemId | null {
  const key = raw.trim().toLowerCase();
  const aliases: Record<string, EcosystemId> = {
    javascript: "javascript",
    js: "javascript",
    node: "javascript",
    npm: "javascript",
    python: "python",
    py: "python",
    rust: "rust",
    rs: "rust",
    cargo: "rust",
    go: "go",
    golang: "go",
  };
  return aliases[key] ?? null;
}

/** Human-readable support tier for doctor output. */
export function supportLevel(id: EcosystemId): "full" | "experimental" | "unknown" {
  if (id === "javascript") return "full";
  if (id === "python" || id === "rust" || id === "go") return "experimental";
  return "unknown";
}

/**
 * Run every registered scanner's detect() against `cwd` and collect
 * non-null results. Also probes immediate sub-directories (depth 1)
 * for additional ecosystem roots to power the monorepo report.
 *
 * Sub-directory roots are attached to the matching top-level detection
 * via `additionalRoots`. If an ecosystem is only present in a
 * sub-directory (not at cwd) a synthetic detection is created so it
 * still appears in the report.
 */
export async function detectEcosystems(cwd: string): Promise<EcosystemDetection[]> {
  const top = await Promise.all(ECOSYSTEM_SCANNERS.map((s) => s.detect(cwd)));
  const detections: EcosystemDetection[] = top.filter(
    (d): d is EcosystemDetection => d !== null
  );

  // Probe one level down for monorepo siblings.
  const subRoots = await findSubProjectRoots(cwd);
  for (const sub of subRoots) {
    for (const scanner of ECOSYSTEM_SCANNERS) {
      const det = await scanner.detect(sub);
      if (!det) continue;
      const existing = detections.find((d) => d.id === det.id);
      if (existing) {
        existing.additionalRoots.push(path.relative(cwd, sub));
      } else {
        detections.push({
          ...det,
          rootPath: sub,
          additionalRoots: [],
        });
      }
    }
  }

  return detections;
}

/**
 * Pick the primary ecosystem given detections + optional user choice.
 *
 * Resolution rules:
 *   1. If `--ecosystem <id>` was given and matches a detection, use it.
 *   2. Otherwise prefer the detection with the highest confidence.
 *   3. Ties broken by the order in `ECOSYSTEM_SCANNERS` (JS first).
 */
export function pickPrimary(
  detections: EcosystemDetection[],
  preferred?: EcosystemId
): EcosystemDetection | null {
  if (detections.length === 0) return null;
  if (preferred) {
    const exact = detections.find((d) => d.id === preferred);
    if (exact) return exact;
  }
  const confidenceWeight = (c: EcosystemDetection["confidence"]): number =>
    c === "high" ? 3 : c === "medium" ? 2 : 1;
  const sorted = [...detections].sort((a, b) => {
    const cw = confidenceWeight(b.confidence) - confidenceWeight(a.confidence);
    if (cw !== 0) return cw;
    return (
      ECOSYSTEM_SCANNERS.findIndex((s) => s.id === a.id) -
      ECOSYSTEM_SCANNERS.findIndex((s) => s.id === b.id)
    );
  });
  return sorted[0] ?? null;
}

const IGNORED_SUBDIRS = new Set<string>([
  "node_modules",
  ".git",
  ".venv",
  "venv",
  "target",
  "dist",
  "build",
  "out",
  "depocalypse-report",
  ".idea",
  ".vscode",
]);

async function findSubProjectRoots(cwd: string): Promise<string[]> {
  let entries: import("node:fs").Dirent[];
  try {
    entries = await fs.readdir(cwd, { withFileTypes: true });
  } catch {
    return [];
  }
  const roots: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith(".")) continue;
    if (IGNORED_SUBDIRS.has(entry.name)) continue;
    const subPath = path.join(cwd, entry.name);
    if (await containsProjectMarker(subPath)) {
      roots.push(subPath);
    }
  }
  return roots;
}

async function containsProjectMarker(dir: string): Promise<boolean> {
  const markers = [
    "package.json",
    "pyproject.toml",
    "requirements.txt",
    "Cargo.toml",
    "go.mod",
  ];
  for (const m of markers) {
    try {
      const stat = await fs.stat(path.join(dir, m));
      if (stat.isFile()) return true;
    } catch {
      // ignore
    }
  }
  return false;
}
