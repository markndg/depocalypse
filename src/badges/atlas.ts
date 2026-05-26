/**
 * Premium hero badge atlas system.
 *
 * Depocalypse ships a small set of hand-designed PNG "hero" badges as a
 * sprite-sheet style atlas. Eleven landmark classifications (the
 * Cornetto tier, the bespoke landmarks, and the hidden Beyond Repair
 * plate) are extracted as ready-to-use PNGs from the atlas; everything
 * else falls back to the deterministic SVG renderer.
 *
 * Atlas pipeline:
 *
 *   assets/badges/hero-atlas.png    ← the bundled sprite-sheet
 *   assets/badges/hero-atlas.json   ← manifest of badge regions
 *
 *   loadAtlasManifest()             — read + parse the manifest
 *   hasAtlasBadge(score)            — is the score covered by the atlas?
 *   extractBadgeByScore(score, …)   — slice + write a single badge PNG
 *   extractHiddenBadge(…)           — same for the hidden tier (101)
 *
 * Robustness:
 *   - The extractor validates manifest regions against the actual PNG
 *     dimensions. Out-of-bounds entries are reported, not silently
 *     mis-extracted.
 *   - All extraction failures resolve to `{ ok: false }` so the CLI /
 *     report layer can fall back to the SVG renderer.
 *   - The manifest is read once and cached for the process lifetime.
 *
 * Output PNGs are written as 8-bit RGBA so they composite cleanly on
 * either light or dark README backgrounds. The atlas itself can be RGB
 * or RGBA — the loader normalises to RGBA on read.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

/** Region inside the atlas image, in atlas pixel coordinates. */
export interface AtlasBadgeRegion {
  /** Score the region renders. 0..100 for normal entries, 101 for hidden tier. */
  score: number;
  /** Human-readable classification title — purely informational. */
  title: string;
  /** Left edge (inclusive) of the region in the atlas PNG. */
  x: number;
  /** Top edge (inclusive) of the region in the atlas PNG. */
  y: number;
  /** Region width in pixels. */
  w: number;
  /** Region height in pixels. */
  h: number;
}

/** Parsed atlas manifest. */
export interface AtlasManifest {
  version: number;
  /** Atlas PNG filename relative to the manifest. */
  image: string;
  /** Default badge width when an entry omits `w`. */
  badgeWidth: number;
  /** Default badge height when an entry omits `h`. */
  badgeHeight: number;
  /** Map of region key (e.g. `score-031`, `hidden-101`) to region. */
  badges: Record<string, AtlasBadgeRegion>;
}

interface RawAtlasEntry {
  score?: number;
  title?: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
}

interface RawAtlasManifest {
  version: number;
  image?: string;
  badgeWidth: number;
  badgeHeight: number;
  badges: Record<string, RawAtlasEntry>;
}

/** Atlas root directory inside the installed package. */
function defaultAtlasDir(): string {
  // src/badges/atlas.ts at dev time, dist/index.js at runtime — walk up
  // until we find an `assets/badges` directory. This works whether we
  // ship from src/ during tests or from dist/ when installed.
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(here, "../../assets/badges"),
    resolve(here, "../assets/badges"),
    resolve(here, "assets/badges"),
  ];
  for (const c of candidates) if (existsSync(c)) return c;
  // Fall back to the first guess so consumers see a clear error.
  return candidates[0]!;
}

let cachedManifest: AtlasManifest | null = null;
let cachedManifestDir: string | null = null;

/**
 * Load + cache the hero atlas manifest. Returns `null` if the manifest
 * file is missing or unparseable — callers should treat the atlas as
 * unavailable in that case and use the SVG renderer.
 */
export async function loadAtlasManifest(atlasDir?: string): Promise<AtlasManifest | null> {
  const dir = atlasDir ?? defaultAtlasDir();
  if (cachedManifest && cachedManifestDir === dir) return cachedManifest;

  const manifestPath = join(dir, "hero-atlas.json");
  if (!existsSync(manifestPath)) return null;

  let raw: RawAtlasManifest;
  try {
    raw = JSON.parse(await readFile(manifestPath, "utf-8")) as RawAtlasManifest;
  } catch {
    return null;
  }

  if (typeof raw.badgeWidth !== "number" || typeof raw.badgeHeight !== "number") {
    return null;
  }

  const badges: Record<string, AtlasBadgeRegion> = {};
  for (const [key, entry] of Object.entries(raw.badges ?? {})) {
    const score = entry.score ?? deriveScoreFromKey(key);
    if (score === null) continue;
    badges[key] = {
      score,
      title: entry.title ?? key,
      x: entry.x,
      y: entry.y,
      w: entry.w ?? raw.badgeWidth,
      h: entry.h ?? raw.badgeHeight,
    };
  }

  const manifest: AtlasManifest = {
    version: raw.version ?? 1,
    image: raw.image ?? "hero-atlas.png",
    badgeWidth: raw.badgeWidth,
    badgeHeight: raw.badgeHeight,
    badges,
  };

  cachedManifest = manifest;
  cachedManifestDir = dir;
  return manifest;
}

/** Reset the cached manifest. Test-only. */
export function _resetAtlasManifestCache(): void {
  cachedManifest = null;
  cachedManifestDir = null;
}

function deriveScoreFromKey(key: string): number | null {
  const m = /^(?:score|hidden)-(\d+)$/.exec(key);
  if (!m) return null;
  return Number.parseInt(m[1]!, 10);
}

/**
 * Synchronous-feeling check: does the bundled atlas contain a hand-
 * designed badge for this score? Loads the manifest if not yet cached.
 */
export async function hasAtlasBadge(score: number, atlasDir?: string): Promise<boolean> {
  const manifest = await loadAtlasManifest(atlasDir);
  if (!manifest) return false;
  return findRegionByScore(manifest, score) !== null;
}

function findRegionByScore(manifest: AtlasManifest, score: number): AtlasBadgeRegion | null {
  for (const region of Object.values(manifest.badges)) {
    if (region.score === score) return region;
  }
  return null;
}

/**
 * Result of an atlas extraction attempt. `ok: false` means the caller
 * should fall back to the SVG renderer; `reason` is suitable for an
 * INFO-level log line, never user-facing copy.
 */
export type ExtractResult =
  | { ok: true; path: string; width: number; height: number }
  | { ok: false; reason: string };

/**
 * Extract a single badge from the atlas by score, write it to disk as
 * a freshly encoded PNG, and return the resulting path + dimensions.
 *
 * The output PNG is a self-contained crop — no metadata is shared with
 * the atlas PNG. Output is 8-bit RGBA; the atlas may be RGB.
 */
export async function extractBadgeByScore(
  score: number,
  outputPath: string,
  options: { atlasDir?: string } = {}
): Promise<ExtractResult> {
  const manifest = await loadAtlasManifest(options.atlasDir);
  if (!manifest) return { ok: false, reason: "atlas manifest missing" };
  const region = findRegionByScore(manifest, score);
  if (!region) return { ok: false, reason: `no atlas entry for score ${score}` };
  return extractRegion(manifest, region, outputPath, options.atlasDir);
}

/**
 * Extract the hidden-tier (Beyond Repair) badge. The hidden manifest
 * key is `hidden-101` by convention but this function resolves by
 * score so manifests are free to use any key.
 */
export async function extractHiddenBadge(
  outputPath: string,
  options: { atlasDir?: string } = {}
): Promise<ExtractResult> {
  return extractBadgeByScore(101, outputPath, options);
}

async function extractRegion(
  manifest: AtlasManifest,
  region: AtlasBadgeRegion,
  outputPath: string,
  atlasDir?: string
): Promise<ExtractResult> {
  const dir = atlasDir ?? defaultAtlasDir();
  const imagePath = isAbsolute(manifest.image) ? manifest.image : join(dir, manifest.image);
  if (!existsSync(imagePath)) {
    return { ok: false, reason: `atlas PNG missing at ${imagePath}` };
  }

  let atlas: PNG;
  try {
    atlas = PNG.sync.read(await readFile(imagePath));
  } catch (err) {
    return {
      ok: false,
      reason: `atlas PNG could not be decoded: ${(err as Error).message}`,
    };
  }

  const x = Math.max(0, Math.round(region.x));
  const y = Math.max(0, Math.round(region.y));
  const w = Math.round(region.w);
  const h = Math.round(region.h);

  if (x + w > atlas.width || y + h > atlas.height) {
    return {
      ok: false,
      reason: `manifest region for score ${region.score} (x=${x}, y=${y}, w=${w}, h=${h}) is outside atlas bounds ${atlas.width}x${atlas.height}`,
    };
  }
  if (w <= 0 || h <= 0) {
    return { ok: false, reason: `manifest region for score ${region.score} has non-positive size` };
  }

  const out = new PNG({ width: w, height: h });
  // pngjs always normalises decoded data to RGBA8 in `atlas.data`, so we
  // can copy 4 bytes per pixel regardless of the source's color type.
  for (let row = 0; row < h; row++) {
    const srcStart = ((y + row) * atlas.width + x) * 4;
    const dstStart = row * w * 4;
    atlas.data.copy(out.data, dstStart, srcStart, srcStart + w * 4);
  }

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, PNG.sync.write(out));
  return { ok: true, path: outputPath, width: w, height: h };
}

/**
 * Inspect the atlas PNG and return its dimensions plus the dimensions
 * declared by the manifest. Useful for dev-mode debugging.
 */
export async function inspectAtlas(atlasDir?: string): Promise<
  | {
      ok: true;
      atlasWidth: number;
      atlasHeight: number;
      manifest: AtlasManifest;
      offenders: Array<{ key: string; reason: string }>;
    }
  | { ok: false; reason: string }
> {
  const manifest = await loadAtlasManifest(atlasDir);
  if (!manifest) return { ok: false, reason: "atlas manifest missing or invalid" };
  const dir = atlasDir ?? defaultAtlasDir();
  const imagePath = isAbsolute(manifest.image) ? manifest.image : join(dir, manifest.image);
  if (!existsSync(imagePath)) return { ok: false, reason: `atlas PNG missing at ${imagePath}` };
  const atlas = PNG.sync.read(await readFile(imagePath));
  const offenders: Array<{ key: string; reason: string }> = [];
  for (const [key, region] of Object.entries(manifest.badges)) {
    if (region.x + region.w > atlas.width || region.y + region.h > atlas.height) {
      offenders.push({
        key,
        reason: `region exceeds ${atlas.width}x${atlas.height} (${region.x}+${region.w} × ${region.y}+${region.h})`,
      });
    }
  }
  return {
    ok: true,
    atlasWidth: atlas.width,
    atlasHeight: atlas.height,
    manifest,
    offenders,
  };
}
