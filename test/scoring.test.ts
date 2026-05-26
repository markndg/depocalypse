import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { scan } from "../src/scanner/index.js";
import {
  BRITISH_LEYLAND,
  CLASSIFICATION_TABLE,
  CLASSIFICATIONS,
  classify,
  classifyByScore,
  nextBetter,
  nextWorse,
} from "../src/scoring/classifications.js";
import { chastise } from "../src/scoring/chastise.js";
import { computeScore } from "../src/scoring/score.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const minimalDir = path.join(__dirname, "fixtures/minimal");
const perfectDir = path.join(__dirname, "fixtures/perfect");

describe("classification table", () => {
  it("has exactly 101 public entries", () => {
    expect(Object.keys(CLASSIFICATION_TABLE)).toHaveLength(101);
    expect(CLASSIFICATIONS).toHaveLength(101);
  });

  it("places the Cornetto Trilogy at scores 0, 1, 2", () => {
    expect(CLASSIFICATION_TABLE[0]!.title).toBe("Cornetto Clean");
    expect(CLASSIFICATION_TABLE[1]!.title).toBe("Greater Good");
    expect(CLASSIFICATION_TABLE[2]!.title).toBe("Last Orders");
  });

  it("marks 0/1/2 as legendary-clean", () => {
    for (const s of [0, 1, 2] as const) {
      expect(CLASSIFICATION_TABLE[s]!.rarity).toBe("legendary-clean");
      expect(CLASSIFICATION_TABLE[s]!.palette).toBe("cornetto");
      expect(CLASSIFICATION_TABLE[s]!.certificate).toBe("U");
    }
  });

  it("gives every entry a deterministic, score-prefixed badgeSlug", () => {
    expect(CLASSIFICATION_TABLE[0]!.badgeSlug).toBe("score-000-cornetto-clean");
    expect(CLASSIFICATION_TABLE[33]!.badgeSlug).toMatch(/^score-033-/);
    expect(CLASSIFICATION_TABLE[100]!.badgeSlug).toMatch(/^score-100-/);
    expect(BRITISH_LEYLAND.badgeSlug).toBe("beyond-repair");
  });

  it("uses every rarity band somewhere except hidden tier", () => {
    const rarities = new Set(CLASSIFICATIONS.map((c) => c.rarity));
    expect(rarities.has("legendary-clean")).toBe(true);
    expect(rarities.has("clean")).toBe(true);
    expect(rarities.has("mild")).toBe(true);
    expect(rarities.has("unsettling")).toBe(true);
    expect(rarities.has("grim")).toBe(true);
    expect(rarities.has("cursed")).toBe(true);
    expect(rarities.has("catastrophic")).toBe(true);
  });

  it("classifyByScore returns the exact entry for every integer 0..100", () => {
    for (let i = 0; i <= 100; i++) {
      expect(classifyByScore(i).score).toBe(i);
    }
  });

  it("rounds non-integer raw scores to the nearest entry", () => {
    expect(classifyByScore(0.4).score).toBe(0);
    expect(classifyByScore(0.6).score).toBe(1);
    expect(classifyByScore(46.5).score).toBe(47);
  });

  it("returns the hidden Beyond Repair tier only when raw > 100", () => {
    expect(classifyByScore(100).title).not.toBe("Beyond Repair");
    expect(classifyByScore(101).title).toBe("Beyond Repair");
    expect(classifyByScore(250).title).toBe("Beyond Repair");
    expect(classifyByScore(101).certificate).toBe("REFUSED");
    expect(classify(100, 105).title).toBe("Beyond Repair");
  });

  it("nextBetter/nextWorse traverse the table by one point", () => {
    expect(nextBetter(0)).toBeNull();
    expect(nextBetter(50)?.score).toBe(49);
    expect(nextWorse(50)?.score).toBe(51);
    expect(nextWorse(100)).toBeNull();
  });
});

describe("computeScore calibration", () => {
  it("awards a perfect Cornetto Clean to a tiny clean project", async () => {
    const result = await scan({
      cwd: perfectDir,
      noFun: true,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    const score = computeScore(result, { threshold: 80 });
    expect(score.total).toBe(0);
    expect(score.classification.title).toBe("Cornetto Clean");
    expect(score.isPerfectCornetto).toBe(true);
    expect(score.isCornettoTier).toBe(true);
    expect(score.nextBetter).toBeNull();
    expect(score.nextWorse?.title).toBe("Greater Good");
    expect(score.distanceToCornetto).toBe(0);
  });

  it("does not give Cornetto to a project with duplicates and deprecated deps", async () => {
    const result = await scan({
      cwd: minimalDir,
      noFun: true,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    const score = computeScore(result, { threshold: 80 });
    expect(score.isCornettoTier).toBe(false);
    expect(score.classification.rarity).not.toBe("legendary-clean");
    expect(score.total).toBeGreaterThan(2);
  });

  it("is deterministic", async () => {
    const result = await scan({
      cwd: minimalDir,
      noFun: true,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    const a = computeScore(result, { threshold: 75 });
    const b = computeScore(result, { threshold: 75 });
    expect(a).toEqual(b);
  });

  it("populates nextBetter and nextWorse for a mid-range score", async () => {
    const result = await scan({
      cwd: minimalDir,
      noFun: true,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    const score = computeScore(result, { threshold: 80 });
    if (score.total > 0) {
      expect(score.nextBetter?.score).toBe(score.total - 1);
    }
    if (score.total < 100) {
      expect(score.nextWorse?.score).toBe(score.total + 1);
    }
  });
});

describe("chastise", () => {
  it("mentions duplicates and deprecated packages on the minimal fixture", async () => {
    const result = await scan({
      cwd: minimalDir,
      noFun: false,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    const score = computeScore(result, { threshold: 80 });
    const c = chastise(result, score, false);
    expect(c.jokes.join(" ").toLowerCase()).toMatch(/left-pad|duplicate|request|deprecated|version/);
  });

  it("uses factual output with noFun", async () => {
    const result = await scan({
      cwd: minimalDir,
      noFun: true,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    const score = computeScore(result, { threshold: 80 });
    const c = chastise(result, score, true);
    expect(c.headline).toMatch(/Depocalypse score/);
  });

  it("praises a perfect Cornetto Clean and omits the Cornetto coda", async () => {
    const result = await scan({
      cwd: perfectDir,
      noFun: false,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    const score = computeScore(result, { threshold: 80 });
    const c = chastise(result, score, false);
    expect(c.jokes.some((j) => j.toLowerCase().includes("cornetto clean"))).toBe(true);
    expect(c.jokes.some((j) => j.includes("Every dependency removed"))).toBe(false);
  });

  it("appends the motivational coda when not already at Cornetto Clean", async () => {
    const result = await scan({
      cwd: minimalDir,
      noFun: false,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    const score = computeScore(result, { threshold: 80 });
    const c = chastise(result, score, false);
    expect(c.jokes[c.jokes.length - 1]).toBe(
      "Every dependency removed is one step closer to the Cornetto."
    );
  });

  it("includes survival stats and prophecies", async () => {
    const result = await scan({
      cwd: minimalDir,
      noFun: false,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    const score = computeScore(result, { threshold: 80 });
    const c = chastise(result, score, false);
    expect(c.survivalStats.some((s) => s.label === "Certificate")).toBe(true);
    expect(c.survivalStats.some((s) => s.label === "Survival probability")).toBe(true);
    expect(c.prophecies.some((p) => p.label === "Architectural Regret Forecast")).toBe(true);
    expect(c.prophecies.some((p) => p.label === "Supply Chain Séance")).toBe(true);
  });
});
