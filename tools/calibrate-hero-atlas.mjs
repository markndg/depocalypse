#!/usr/bin/env node
/**
 * Calibrate hero-atlas.json against the real hero-atlas.png.
 *
 * Re-run this whenever the hero atlas artwork changes. It scans the
 * PNG, detects each badge's bounding box from luminance projections,
 * and rewrites assets/badges/hero-atlas.json with the result.
 *
 *   node tools/calibrate-hero-atlas.mjs
 *
 * The hero atlas is a hand-designed 2-column × 6-row grid; the bottom
 * cell of column 1 is intentionally vacant.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { PNG } from "pngjs";

const ATLAS_DIR = resolve(import.meta.dirname, "..", "assets", "badges");
const PNG_PATH = resolve(ATLAS_DIR, "hero-atlas.png");
const MANIFEST_PATH = resolve(ATLAS_DIR, "hero-atlas.json");

const HEADER_BAND = 32; // px at the top reserved for the "DEPOCALYPSE HERO BADGE ATLAS" strap
const FOOTER_BAND = 28; // px at the bottom for the "EVERY DEPENDENCY REMOVED…" strap
const COLUMN_GAP_MIN = 24; // minimum gap to consider a column boundary

const HERO_SLOTS = [
  // row, col, key, score, title
  [0, 0, "score-000", 0, "Cornetto Clean"],
  [1, 0, "score-001", 1, "Greater Good"],
  [2, 0, "score-002", 2, "Last Orders"],
  [3, 0, "score-031", 31, "Infection Detected"],
  [4, 0, "score-033", 33, "Hunted"],
  [5, 0, "score-051", 51, "You Opened It"],
  [0, 1, "score-061", 61, "Strange Rituals"],
  [1, 1, "score-071", 71, "Seen Things"],
  [2, 1, "score-081", 81, "Too Deep"],
  [3, 1, "score-100", 100, "No Recovery Plan"],
  [4, 1, "hidden-101", 101, "Beyond Repair"],
  // [5, 1] intentionally vacant in this atlas
];

function luminance(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function decode() {
  return PNG.sync.read(readFileSync(PNG_PATH));
}

function profileRows(png, x0, x1, y0, y1, threshold) {
  const profile = new Float64Array(y1 - y0);
  for (let y = y0; y < y1; y++) {
    let sum = 0;
    for (let x = x0; x < x1; x++) {
      const i = (y * png.width + x) * 4;
      const lum = luminance(png.data[i], png.data[i + 1], png.data[i + 2]);
      if (lum > threshold) sum += lum - threshold;
    }
    profile[y - y0] = sum;
  }
  return profile;
}

function profileCols(png, x0, x1, y0, y1, threshold) {
  const profile = new Float64Array(x1 - x0);
  for (let x = x0; x < x1; x++) {
    let sum = 0;
    for (let y = y0; y < y1; y++) {
      const i = (y * png.width + x) * 4;
      const lum = luminance(png.data[i], png.data[i + 1], png.data[i + 2]);
      if (lum > threshold) sum += lum - threshold;
    }
    profile[x - x0] = sum;
  }
  return profile;
}

/**
 * Group runs of "ink-bearing" indices into bands. Each band is
 * `{start, end}` over the *original* coordinate axis (so callers must
 * add back the band's origin offset themselves).
 */
function findBands(profile, minBandWidth, minGap, originOffset) {
  const max = Math.max(...profile);
  const cutoff = max * 0.08; // anything below 8% of peak counts as gutter
  const bands = [];
  let inBand = false;
  let start = 0;
  for (let i = 0; i < profile.length; i++) {
    const on = profile[i] > cutoff;
    if (on && !inBand) {
      start = i;
      inBand = true;
    } else if (!on && inBand) {
      const end = i;
      if (end - start >= minBandWidth) {
        bands.push({ start: start + originOffset, end: end + originOffset });
      }
      inBand = false;
    }
  }
  if (inBand) {
    const end = profile.length;
    if (end - start >= minBandWidth) {
      bands.push({ start: start + originOffset, end: end + originOffset });
    }
  }
  // Merge adjacent bands separated by less than `minGap`.
  const merged = [];
  for (const band of bands) {
    const last = merged[merged.length - 1];
    if (last && band.start - last.end < minGap) {
      last.end = band.end;
    } else {
      merged.push({ ...band });
    }
  }
  return merged;
}

function main() {
  const png = decode();
  const { width, height } = png;

  const artY0 = HEADER_BAND;
  const artY1 = height - FOOTER_BAND;

  // Background is near-black; threshold = "ink" floor.
  const BG_LUM = 18;

  // 1. Find the two columns by projecting onto X across the full art band.
  const colProfile = profileCols(png, 0, width, artY0, artY1, BG_LUM);
  const cols = findBands(colProfile, 200, COLUMN_GAP_MIN, 0);
  if (cols.length !== 2) {
    console.error("expected 2 columns, found:", cols);
    process.exitCode = 1;
    return;
  }

  // 2. For each column, find row bands within it.
  const rowsByCol = cols.map((col) => {
    const rowProfile = profileRows(png, col.start, col.end, artY0, artY1, BG_LUM);
    return findBands(rowProfile, 60, 14, artY0);
  });

  const leftRows = rowsByCol[0];
  const rightRows = rowsByCol[1];
  if (leftRows.length < 6 || rightRows.length < 5) {
    console.error("expected ≥6 left rows and ≥5 right rows, found:", {
      left: leftRows.length,
      right: rightRows.length,
    });
    process.exitCode = 1;
    return;
  }

  const regions = {};
  for (const [row, col, key, score, title] of HERO_SLOTS) {
    const colBand = cols[col];
    const rowBand = (col === 0 ? leftRows : rightRows)[row];
    if (!colBand || !rowBand) {
      console.error("missing band for", key);
      continue;
    }
    regions[key] = {
      score,
      title,
      x: colBand.start,
      y: rowBand.start,
      w: colBand.end - colBand.start,
      h: rowBand.end - rowBand.start,
    };
  }

  const manifest = {
    version: 1,
    image: "hero-atlas.png",
    atlasWidth: width,
    atlasHeight: height,
    // Most badges share this size; per-region overrides win.
    badgeWidth: regions["score-000"]?.w ?? 800,
    badgeHeight: regions["score-000"]?.h ?? 140,
    badges: regions,
  };

  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`✓ atlas is ${width}×${height}`);
  console.log(`✓ wrote ${Object.keys(regions).length} regions to ${MANIFEST_PATH}`);
  for (const [k, r] of Object.entries(regions)) {
    console.log(`  ${k.padEnd(12)} x=${r.x.toString().padStart(4)} y=${r.y.toString().padStart(4)} w=${r.w.toString().padStart(4)} h=${r.h.toString().padStart(4)}  ${r.title}`);
  }
}

main();
