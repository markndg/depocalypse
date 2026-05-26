import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  renderBadge,
  renderClassificationBadge,
  renderLockedBadge,
  renderPosterBadge,
} from "../src/report/badge.js";
import { generateAllBadges, renderGalleryHtml } from "../src/report/gallery.js";
import { buildClassificationJson } from "../src/output/classificationJson.js";
import {
  BRITISH_LEYLAND,
  CLASSIFICATION_TABLE,
  classify,
} from "../src/scoring/classifications.js";
import { getFilmTheme } from "../src/badges/filmThemes.js";
import { composeBadge, escAttr, escText } from "../src/badges/badgeCompositor.js";
import type { HorrorScore } from "../src/types.js";

function mockScore(total: number, raw?: number): HorrorScore {
  const rawTotal = raw ?? total;
  const classification = classify(total, rawTotal);
  const tableScore = classification.score;
  return {
    total,
    rawTotal,
    classification,
    nextBetter:
      tableScore > 0 && tableScore <= 100 ? CLASSIFICATION_TABLE[tableScore - 1]! : null,
    nextWorse: tableScore < 100 ? CLASSIFICATION_TABLE[tableScore + 1]! : null,
    distanceToCornetto: tableScore > 100 ? 101 : tableScore,
    isCornettoTier: tableScore <= 2,
    isPerfectCornetto: tableScore === 0,
    factors: [],
    threshold: 80,
    passed: total <= 80,
    confidence: "high",
    floorApplied: false,
  };
}

describe("renderBadge (README, 420x120 default)", () => {
  it("renders a 420x120 README SVG containing the classification title and score", () => {
    const svg = renderBadge(mockScore(33), { theme: "terminal" });
    expect(svg).toContain("<svg");
    expect(svg).toMatch(/width="420"/);
    expect(svg).toMatch(/height="120"/);
    expect(svg.toUpperCase()).toContain("HUNTED");
    expect(svg.toUpperCase()).toContain("DEPOCALYPSE");
    // The README badge renders the score as a zero-padded triad.
    expect(svg).toMatch(/>033</);
  });

  it("renderPosterBadge returns the cinematic 1200x300 collector", () => {
    const svg = renderPosterBadge(mockScore(33), { theme: "terminal" });
    expect(svg).toMatch(/width="1200"/);
    expect(svg).toMatch(/height="300"/);
    expect(svg.toUpperCase()).toContain("HUNTED");
  });

  it("score 0 produces a Cornetto Clean README badge with the Cornetto stamp", () => {
    const svg = renderBadge(mockScore(0), { theme: "terminal" });
    expect(svg.toUpperCase()).toContain("CORNETTO CLEAN");
    // README badge for Cornetto Clean uses the CRT sticker layout.
    expect(svg).toContain("SECURE CHANNEL");
    expect(svg.toUpperCase()).toContain("CORNETTO");
  });

  it("score 100 produces a No Recovery Plan README badge", () => {
    const svg = renderBadge(mockScore(100), { theme: "terminal" });
    expect(svg.toUpperCase()).toContain("NO RECOVERY PLAN");
  });

  it("Cornetto tier uses three different visual themes", () => {
    const clean = getFilmTheme(CLASSIFICATION_TABLE[0]!);
    const greater = getFilmTheme(CLASSIFICATION_TABLE[1]!);
    const lastOrders = getFilmTheme(CLASSIFICATION_TABLE[2]!);
    expect(clean.visualThemeId).toBe("crt-terminal");
    expect(greater.visualThemeId).toBe("police-evidence");
    expect(lastOrders.visualThemeId).toBe("pub-sign-neon");
    const ids = new Set([
      clean.visualThemeId,
      greater.visualThemeId,
      lastOrders.visualThemeId,
    ]);
    expect(ids.size).toBe(3);
  });

  it("renderLockedBadge applies the lock overlay", () => {
    const svg = renderLockedBadge(CLASSIFICATION_TABLE[0]!, { theme: "terminal" });
    expect(svg).toContain("[ LOCKED ]");
    expect(svg).toContain("(locked)");
  });

  it("Beyond Repair renders only when raw exceeds 100", () => {
    const svg = renderClassificationBadge(BRITISH_LEYLAND, 101, { theme: "slasher" });
    expect(svg.toUpperCase()).toContain("BEYOND REPAIR");
    expect(svg.toUpperCase()).toContain("REFUSED");
    expect(svg.toUpperCase()).toContain("CANNOT BE REPAIRED");
    // Industrial plate: width remains README size (420x120).
    expect(svg).toMatch(/width="420"/);
  });

  it("is deterministic for the same inputs", () => {
    expect(renderBadge(mockScore(42), { theme: "slasher" })).toBe(
      renderBadge(mockScore(42), { theme: "slasher" })
    );
  });

  it("produces 101 unique SVG hashes across scores 0–100", () => {
    const hashes = new Set<string>();
    for (let i = 0; i <= 100; i++) {
      const svg = renderClassificationBadge(CLASSIFICATION_TABLE[i]!, i, { theme: "terminal" });
      hashes.add(createHash("sha1").update(svg).digest("hex"));
    }
    expect(hashes.size).toBe(101);
  });

  it("Cornetto tier badges differ from each other byte-for-byte", () => {
    const a = renderClassificationBadge(CLASSIFICATION_TABLE[0]!, 0, { theme: "terminal" });
    const b = renderClassificationBadge(CLASSIFICATION_TABLE[1]!, 1, { theme: "terminal" });
    const c = renderClassificationBadge(CLASSIFICATION_TABLE[2]!, 2, { theme: "terminal" });
    expect(a).not.toBe(b);
    expect(b).not.toBe(c);
    expect(a).not.toBe(c);
  });
});

describe("SVG escaping", () => {
  it("escText prevents tag injection", () => {
    const evil = `</text><script>alert(1)</script><text>`;
    const out = escText(evil);
    expect(out).not.toContain("<script");
    expect(out).not.toContain("</text>");
    expect(out).toContain("&lt;script&gt;");
  });

  it("escAttr prevents quote/attribute breakout", () => {
    const evil = `" onload="alert(1)`;
    const out = escAttr(evil);
    expect(out).not.toContain('"');
    expect(out).toContain("&quot;");
  });

  it("malicious brand label is escaped in composed badge", () => {
    const theme = getFilmTheme(CLASSIFICATION_TABLE[0]!);
    const svg = composeBadge(theme, { brandLabel: `</text><script>alert(1)</script>` });
    expect(svg).not.toContain("<script>alert(1)</script>");
    expect(svg).not.toContain("</text><script>");
    // Brand label is uppercased before escaping; case-insensitive check.
    expect(svg.toLowerCase()).toContain("&lt;script&gt;");
  });

  it("malicious classification description is escaped", () => {
    const theme = {
      ...getFilmTheme(CLASSIFICATION_TABLE[0]!),
      description: `</desc><script>alert(2)</script>`,
    };
    const svg = composeBadge(theme);
    expect(svg).not.toContain("<script>alert(2)</script>");
    expect(svg).toContain("&lt;script&gt;");
  });
});

describe("generateAllBadges", () => {
  it("produces 101 public badges plus the hidden Beyond Repair", () => {
    const files = generateAllBadges(mockScore(33), { theme: "terminal" });
    expect(files).toHaveLength(102);
    const hidden = files.find((f) => f.slug === "beyond-repair");
    expect(hidden).toBeDefined();
    expect(hidden!.isLocked).toBe(true);
  });

  it("marks exactly one badge as current", () => {
    const files = generateAllBadges(mockScore(33), { theme: "terminal" });
    const current = files.filter((f) => f.isCurrent);
    expect(current).toHaveLength(1);
    expect(current[0]!.classification.score).toBe(33);
  });

  it("unlocks Beyond Repair when raw exceeds 100", () => {
    const files = generateAllBadges(mockScore(100, 130), { theme: "terminal" });
    const hidden = files.find((f) => f.slug === "beyond-repair");
    expect(hidden!.isLocked).toBe(false);
    expect(hidden!.isCurrent).toBe(true);
  });
});

describe("renderGalleryHtml", () => {
  it("includes all classification cards and a current marker", () => {
    const files = generateAllBadges(mockScore(0), { theme: "terminal" });
    const html = renderGalleryHtml(mockScore(0), files, { theme: "terminal" });
    expect(html).toContain("CLASSIFICATION GALLERY");
    expect(html).toContain("Cornetto Clean");
    expect(html).toContain("Greater Good");
    expect(html).toContain('aria-current="true"');
    expect(html).toContain("beyond-repair");
    expect(html).toContain("Hidden tier");
    expect(html).toContain("LOCKED");
    expect(html).toContain("UNLOCKED");
  });

  it("shows the legendary locked copy for Cornetto tiers not yet earned", () => {
    const files = generateAllBadges(mockScore(50), { theme: "terminal" });
    const html = renderGalleryHtml(mockScore(50), files, { theme: "terminal" });
    expect(html).toContain("Clean code required");
  });

  it("exposes the visual theme name on each card", () => {
    const files = generateAllBadges(mockScore(0), { theme: "terminal" });
    const html = renderGalleryHtml(mockScore(0), files, { theme: "terminal" });
    expect(html).toContain('data-theme="crt-terminal"');
    expect(html).toContain('data-theme="police-evidence"');
  });
});

describe("classification.json", () => {
  it("includes nextBetter/nextWorse and distance to Cornetto Clean", () => {
    const score = mockScore(47);
    const payload = buildClassificationJson(score);
    expect(payload.schemaVersion).toBe(2);
    expect(payload.roundedScore).toBe(47);
    expect(payload.classification.score).toBe(47);
    expect(payload.nextBetterClassification?.score).toBe(46);
    expect(payload.nextWorseClassification?.score).toBe(48);
    expect(payload.distanceToCornettoTier).toBe(47);
    expect(payload.isCornettoTier).toBe(false);
    expect(payload.isPerfectCornetto).toBe(false);
  });

  it("flags isPerfectCornetto and isCornettoTier correctly", () => {
    const perfect = buildClassificationJson(mockScore(0));
    expect(perfect.isPerfectCornetto).toBe(true);
    expect(perfect.isCornettoTier).toBe(true);
    expect(perfect.nextBetterClassification).toBeNull();

    const cornetto = buildClassificationJson(mockScore(2));
    expect(cornetto.isCornettoTier).toBe(true);
    expect(cornetto.isPerfectCornetto).toBe(false);
  });
});
