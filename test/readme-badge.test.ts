import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  README_BADGE_HEIGHT,
  README_BADGE_WIDTH,
  renderReadmeBadge,
  renderAchievementReadmeBadge,
} from "../src/badges/readmeBadge.js";
import {
  POSTER_BADGE_HEIGHT,
  POSTER_BADGE_WIDTH,
  renderPosterBadge,
} from "../src/badges/posterBadge.js";
import { renderBadge } from "../src/report/badge.js";
import {
  BRITISH_LEYLAND,
  CLASSIFICATION_TABLE,
  classify,
} from "../src/scoring/classifications.js";
import { getBadgeTheme } from "../src/badges/filmThemeRegistry.js";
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

function readme(score: number): string {
  return renderReadmeBadge({
    classification: CLASSIFICATION_TABLE[score]!,
    scoreShown: score,
  });
}

describe("README badge — 420×120 contract", () => {
  it("renderBadge returns exactly the 420×120 SVG", () => {
    const svg = renderBadge(mockScore(33), { theme: "terminal" });
    expect(svg).toContain(`width="${README_BADGE_WIDTH}"`);
    expect(svg).toContain(`height="${README_BADGE_HEIGHT}"`);
    expect(svg).toContain(`viewBox="0 0 ${README_BADGE_WIDTH} ${README_BADGE_HEIGHT}"`);
  });

  it("poster badge stays 1200×300", () => {
    const svg = renderPosterBadge(mockScore(33), { theme: "terminal" });
    expect(svg).toContain(`width="${POSTER_BADGE_WIDTH}"`);
    expect(svg).toContain(`height="${POSTER_BADGE_HEIGHT}"`);
  });

  it("title and score are present as readable SVG text", () => {
    const svg = readme(33);
    expect(svg.toUpperCase()).toContain("HUNTED");
    // Zero-padded score (033) rendered as a <text> node.
    expect(svg).toMatch(/<text[^>]*>033<\/text>/);
    expect(svg.toUpperCase()).toContain("DEPOCALYPSE");
  });

  it("does not reference any external href / image / font", () => {
    for (let i = 0; i <= 100; i++) {
      const svg = readme(i);
      expect(svg).not.toMatch(/<image\b/);
      expect(svg).not.toMatch(/xlink:href=/);
      expect(svg).not.toMatch(/<style[^>]*src=/);
      expect(svg).not.toMatch(/@font-face/);
      expect(svg).not.toMatch(/<script\b/);
      expect(svg).not.toMatch(/<foreignObject\b/);
      // Allow http(s) only inside the xmlns attribute, never as a content URL.
      const nonNamespaceUrl = svg.match(/(?<!xmlns[^=]{0,40}=")(?<!xmlns:[^=]{0,40}=")https?:\/\//g);
      expect(nonNamespaceUrl).toBeNull();
    }
  });
});

// ── Family uniqueness / motif checks ────────────────────────────────────

describe("README badge — landmark theme treatments", () => {
  it("Cornetto Clean, Greater Good, Last Orders use distinct badge families", () => {
    const clean = getBadgeTheme(CLASSIFICATION_TABLE[0]!);
    const greater = getBadgeTheme(CLASSIFICATION_TABLE[1]!);
    const lastOrders = getBadgeTheme(CLASSIFICATION_TABLE[2]!);
    expect(clean.family).toBe("cornetto-clean");
    expect(greater.family).toBe("police-evidence");
    expect(lastOrders.family).toBe("pub-alien");
    expect(
      new Set([clean.family, greater.family, lastOrders.family]).size
    ).toBe(3);
  });

  it("Cornetto Clean badge includes the Cornetto markings", () => {
    const svg = readme(0);
    expect(svg.toUpperCase()).toContain("CORNETTO");
    expect(svg.toUpperCase()).toContain("CORNETTO CLEAN");
  });

  it("Greater Good badge stamps the parish evidence label", () => {
    const svg = readme(1);
    expect(svg.toUpperCase()).toContain("GREATER GOOD");
    expect(svg.toUpperCase()).toContain("PARISH");
  });

  it("Last Orders badge stamps LAST ORDERS", () => {
    const svg = readme(2);
    expect(svg.toUpperCase()).toContain("LAST ORDERS");
  });

  it("Infection Detected badge contains hazard / quarantine motif", () => {
    const theme = getBadgeTheme(CLASSIFICATION_TABLE[31]!);
    expect(theme.family).toBe("infection");
    expect(theme.motif).toBe("biohazard");
    const svg = readme(31);
    expect(svg.toUpperCase()).toContain("QUARANTINE");
    expect(svg.toUpperCase()).toContain("BIOHAZARD");
  });

  it("You Opened It badge contains puzzle / chain motif metadata", () => {
    const theme = getBadgeTheme(CLASSIFICATION_TABLE[51]!);
    expect(theme.family).toBe("crimson-gothic");
    expect(theme.motif).toBe("puzzle-cube");
    const svg = readme(51);
    expect(svg.toUpperCase()).toContain("YOU OPENED IT");
  });

  it("No Recovery Plan badge contains public-information / nuclear motif", () => {
    const theme = getBadgeTheme(CLASSIFICATION_TABLE[100]!);
    expect(theme.family).toBe("public-information");
    expect(theme.motif).toBe("nuclear-trefoil");
    const svg = readme(100);
    expect(svg.toUpperCase()).toContain("NO RECOVERY PLAN");
    expect(svg.toUpperCase()).toContain("CIVIL DEFENCE");
  });

  it("Beyond Repair renders the rusted REFUSED plate", () => {
    const svg = renderReadmeBadge({
      classification: BRITISH_LEYLAND,
      scoreShown: 130,
    });
    expect(svg.toUpperCase()).toContain("BEYOND REPAIR");
    expect(svg.toUpperCase()).toContain("REFUSED");
    expect(svg.toUpperCase()).toContain("CANNOT BE REPAIRED");
  });
});

// ── Uniqueness ──────────────────────────────────────────────────────────

describe("README badge — every score 0–100 produces a unique SVG", () => {
  it("101 unique SVG hashes", () => {
    const hashes = new Set<string>();
    for (let i = 0; i <= 100; i++) {
      const svg = readme(i);
      hashes.add(createHash("sha1").update(svg).digest("hex"));
    }
    expect(hashes.size).toBe(101);
  });
});

// ── Escaping ────────────────────────────────────────────────────────────

describe("README badge — escaping", () => {
  it("malicious classification description is escaped", () => {
    const cls = {
      ...CLASSIFICATION_TABLE[0]!,
      description: "</desc><script>alert(1)</script>",
      subtitle: '"></text><script>alert(2)</script>',
    };
    const svg = renderReadmeBadge({ classification: cls, scoreShown: 0 });
    expect(svg).not.toContain("<script>");
    expect(svg.toLowerCase()).not.toContain("</text><script>");
  });

  it("locked README badge applies overlay and aria suffix", () => {
    const svg = renderReadmeBadge({
      classification: CLASSIFICATION_TABLE[10]!,
      scoreShown: 10,
      locked: true,
    });
    expect(svg).toContain("[ LOCKED ]");
    expect(svg).toContain("(locked)");
  });
});

// ── Achievement README badges ───────────────────────────────────────────

describe("achievement README badge", () => {
  it("renders at 420×120 when earned", () => {
    const svg = renderAchievementReadmeBadge({
      id: "vhs-rental",
      title: "VHS Rental",
      description: "Rented from a forgotten registry.",
      rarity: "rare",
      emoji: "📼",
      earned: true,
    });
    expect(svg).toContain(`width="${README_BADGE_WIDTH}"`);
    expect(svg).toContain(`height="${README_BADGE_HEIGHT}"`);
    expect(svg.toUpperCase()).toContain("VHS RENTAL");
    expect(svg.toUpperCase()).toContain("RARE");
  });

  it("locked achievement renders the LOCKED overlay", () => {
    const svg = renderAchievementReadmeBadge({
      id: "vhs-rental",
      title: "VHS Rental",
      description: "Rented from a forgotten registry.",
      rarity: "rare",
      emoji: "📼",
      earned: false,
    });
    expect(svg).toContain("[ LOCKED ]");
  });
});
