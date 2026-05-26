import { describe, expect, it, beforeEach } from "vitest";
import { mkdtemp, readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  loadAtlasManifest,
  hasAtlasBadge,
  extractBadgeByScore,
  extractHiddenBadge,
  inspectAtlas,
  _resetAtlasManifestCache,
} from "../src/badges/atlas.js";

/**
 * Unit tests for the premium hero badge atlas system.
 *
 * These tests treat the bundled `assets/badges/hero-atlas.{png,json}`
 * as the production atlas. If it ever changes, calibrate it (see
 * `tools/calibrate-hero-atlas.mjs`) before updating these assertions.
 */

const HERO_SCORES = [0, 1, 2, 31, 33, 51, 61, 71, 81, 100, 101];

describe("hero atlas manifest", () => {
  beforeEach(() => _resetAtlasManifestCache());

  it("loads the bundled manifest", async () => {
    const manifest = await loadAtlasManifest();
    expect(manifest).not.toBeNull();
    expect(manifest!.version).toBe(1);
    expect(manifest!.image).toBe("hero-atlas.png");
    expect(manifest!.badgeWidth).toBeGreaterThan(0);
    expect(manifest!.badgeHeight).toBeGreaterThan(0);
  });

  it("contains an entry for every hero score", async () => {
    const manifest = await loadAtlasManifest();
    expect(manifest).not.toBeNull();
    const scores = Object.values(manifest!.badges).map((b) => b.score).sort((a, b) => a - b);
    for (const s of HERO_SCORES) {
      expect(scores).toContain(s);
    }
  });

  it("uses keys score-XXX and hidden-XXX", async () => {
    const manifest = await loadAtlasManifest();
    expect(Object.keys(manifest!.badges)).toEqual(
      expect.arrayContaining([
        "score-000",
        "score-001",
        "score-100",
        "hidden-101",
      ])
    );
  });

  it("declares manifest regions that fit inside the atlas PNG", async () => {
    const info = await inspectAtlas();
    if (!info.ok) throw new Error(`inspect failed: ${info.reason}`);
    expect(info.offenders).toEqual([]);
  });

  it("returns null when the manifest file is missing", async () => {
    const dir = await mkdtemp(join(tmpdir(), "depocalypse-atlas-empty-"));
    try {
      _resetAtlasManifestCache();
      const result = await loadAtlasManifest(dir);
      expect(result).toBeNull();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("returns null when the manifest JSON is malformed", async () => {
    const dir = await mkdtemp(join(tmpdir(), "depocalypse-atlas-broken-"));
    try {
      await writeFile(join(dir, "hero-atlas.json"), "{ this is not json");
      _resetAtlasManifestCache();
      const result = await loadAtlasManifest(dir);
      expect(result).toBeNull();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("hasAtlasBadge", () => {
  beforeEach(() => _resetAtlasManifestCache());

  it("returns true for every hero score", async () => {
    for (const s of HERO_SCORES) {
      expect(await hasAtlasBadge(s)).toBe(true);
    }
  });

  it("returns false for scores not in the atlas", async () => {
    for (const s of [3, 17, 42, 50, 75, 99]) {
      expect(await hasAtlasBadge(s)).toBe(false);
    }
  });
});

describe("extractBadgeByScore", () => {
  let outDir: string;

  beforeEach(async () => {
    _resetAtlasManifestCache();
    outDir = await mkdtemp(join(tmpdir(), "depocalypse-atlas-extract-"));
  });

  it("extracts every hero badge as a valid PNG", async () => {
    for (const score of HERO_SCORES) {
      const outPath = join(outDir, `score-${String(score).padStart(3, "0")}.png`);
      const result = await extractBadgeByScore(score, outPath);
      expect(result.ok, `failed to extract score ${score}: ${"reason" in result ? result.reason : ""}`).toBe(true);
      if (!result.ok) continue;
      expect(result.width).toBeGreaterThan(0);
      expect(result.height).toBeGreaterThan(0);
      const buf = await readFile(outPath);
      // PNG signature: 89 50 4E 47 0D 0A 1A 0A
      expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    }
  });

  it("fails cleanly for scores not in the atlas", async () => {
    const result = await extractBadgeByScore(50, join(outDir, "score-050.png"));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toMatch(/no atlas entry/);
    }
  });

  it("creates the parent directory if it does not exist", async () => {
    const nested = join(outDir, "deeply", "nested", "out.png");
    const result = await extractBadgeByScore(0, nested);
    expect(result.ok).toBe(true);
    const buf = await readFile(nested);
    expect(buf.length).toBeGreaterThan(0);
  });

  it("fails cleanly when the manifest region is out of bounds", async () => {
    const dir = await mkdtemp(join(tmpdir(), "depocalypse-atlas-bad-region-"));
    try {
      // Copy the real PNG (so we have a valid atlas image) but ship a
      // manifest with a clearly-invalid region.
      const realPng = await readFile(
        join(process.cwd(), "assets", "badges", "hero-atlas.png")
      );
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, "hero-atlas.png"), realPng);
      await writeFile(
        join(dir, "hero-atlas.json"),
        JSON.stringify({
          version: 1,
          image: "hero-atlas.png",
          badgeWidth: 100,
          badgeHeight: 100,
          badges: {
            "score-000": { score: 0, title: "Cornetto Clean", x: 10_000, y: 10_000, w: 500, h: 500 },
          },
        })
      );
      _resetAtlasManifestCache();
      const result = await extractBadgeByScore(0, join(dir, "out.png"), { atlasDir: dir });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.reason).toMatch(/outside atlas bounds/);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("extractHiddenBadge", () => {
  it("extracts the Beyond Repair badge (score 101) as a valid PNG", async () => {
    const out = join(await mkdtemp(join(tmpdir(), "depocalypse-atlas-hidden-")), "beyond-repair.png");
    const result = await extractHiddenBadge(out);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.width).toBeGreaterThan(0);
    expect(result.height).toBeGreaterThan(0);
    const buf = await readFile(out);
    expect(buf.subarray(0, 4).toString("hex")).toBe("89504e47");
  });
});
