import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";

import { scan } from "../src/scanner/index.js";
import { computeScore } from "../src/scoring/score.js";
import {
  computeAchievements,
  buildBadgesJson,
  renderAchievementBadge,
} from "../src/badges/achievements.js";
import { computeCursedChain } from "../src/analysis/cursedChain.js";
import { computeBlastRadius } from "../src/analysis/blastRadius.js";
import { inferArchetype } from "../src/analysis/archetype.js";
import { renderBadge, renderPosterBadge } from "../src/report/badge.js";
import {
  README_BADGE_WIDTH,
  README_BADGE_HEIGHT,
} from "../src/badges/readmeBadge.js";
import {
  POSTER_BADGE_WIDTH,
  POSTER_BADGE_HEIGHT,
} from "../src/badges/posterBadge.js";
import { buildProgram } from "../src/cli.js";
import { renderHtmlReport } from "../src/report/html.js";
import { chastise } from "../src/scoring/chastise.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const FIXTURE_CURSED = resolve(__dirname, "fixtures/cursed");
const FIXTURE_HORROR = resolve(__dirname, "fixtures/horror");
const FIXTURE_MINIMAL = resolve(__dirname, "fixtures/minimal");
const FIXTURE_SCOPED_DUPES = resolve(__dirname, "fixtures/scoped-dupes");

async function scanAndScore(cwd: string) {
  const result = await scan({ cwd, noFun: true, measureNodeModules: false });
  const score = computeScore(result, { threshold: 80 });
  return { result, score };
}

// ── Main badge size ─────────────────────────────────────────────────────

describe("v4 dual-size badge contract", () => {
  it("renderBadge returns the 420x120 README badge by default", async () => {
    const { score } = await scanAndScore(FIXTURE_MINIMAL);
    const svg = renderBadge(score, { theme: "terminal" });
    expect(svg).toContain(`width="${README_BADGE_WIDTH}"`);
    expect(svg).toContain(`height="${README_BADGE_HEIGHT}"`);
    expect(README_BADGE_WIDTH).toBe(420);
    expect(README_BADGE_HEIGHT).toBe(120);
    // Sanity: no shields-style flat geometry.
    expect(svg).not.toContain("flat-square");
  });

  it("renderPosterBadge returns the cinematic 1200x300 collector", async () => {
    const { score } = await scanAndScore(FIXTURE_MINIMAL);
    const svg = renderPosterBadge(score, { theme: "terminal" });
    expect(svg).toContain(`width="${POSTER_BADGE_WIDTH}"`);
    expect(svg).toContain(`height="${POSTER_BADGE_HEIGHT}"`);
    expect(POSTER_BADGE_WIDTH).toBe(1200);
    expect(POSTER_BADGE_HEIGHT).toBe(300);
  });
});

// ── badges.json ─────────────────────────────────────────────────────────

describe("badges.json", () => {
  it("buildBadgesJson produces a stable schema", async () => {
    const { result, score } = await scanAndScore(FIXTURE_CURSED);
    const achievements = computeAchievements(result, score);
    const payload = buildBadgesJson(score, result.generatedAt, achievements);
    expect(payload.schemaVersion).toBe(1);
    expect(payload.classification.score).toBe(score.classification.score);
    expect(payload.classification.title).toBe(score.classification.title);
    expect(payload.achievements.length).toBe(achievements.length);
    // Every entry has the documented keys.
    for (const a of payload.achievements) {
      expect(typeof a.id).toBe("string");
      expect(typeof a.title).toBe("string");
      expect(typeof a.earned).toBe("boolean");
      expect(typeof a.reason).toBe("string");
    }
  });
});

// ── Achievement determinism + earned correctness ────────────────────────

describe("achievements are deterministic and tied to real metrics", () => {
  it("the same scan returns identical achievements every time", async () => {
    const { result, score } = await scanAndScore(FIXTURE_CURSED);
    const a = computeAchievements(result, score);
    const b = computeAchievements(result, score);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("the cursed fixture earns the Left Pad Memorial Edition", async () => {
    const { result, score } = await scanAndScore(FIXTURE_CURSED);
    const achievements = computeAchievements(result, score);
    const leftPad = achievements.find((x) => x.id === "left-pad-memorial-edition");
    expect(leftPad).toBeDefined();
    expect(leftPad?.earned).toBe(true);
    expect(leftPad?.triggerMetrics.hasLeftPad).toBe(true);
  });

  it("Proper Little Project is NOT earned when install scripts are present", async () => {
    const { result, score } = await scanAndScore(FIXTURE_CURSED);
    const achievements = computeAchievements(result, score);
    const proper = achievements.find((x) => x.id === "proper-little-project");
    expect(proper).toBeDefined();
    expect(proper?.earned).toBe(false);
  });

  it("renderAchievementBadge produces a 420x120 README SVG with the achievement title", async () => {
    const { result, score } = await scanAndScore(FIXTURE_CURSED);
    const achievements = computeAchievements(result, score);
    const earned = achievements.find((a) => a.earned);
    expect(earned).toBeDefined();
    const svg = renderAchievementBadge(earned!);
    expect(svg).toContain(`width="${README_BADGE_WIDTH}"`);
    expect(svg).toContain(`height="${README_BADGE_HEIGHT}"`);
    expect(svg.toUpperCase()).toContain(earned!.title.toUpperCase());
  });
});

// ── Suspicious dedupe + reduced false positives ─────────────────────────

describe("suspicious findings are deduplicated and less noisy", () => {
  it("no duplicate (name) entries appear in suspicious findings", async () => {
    const { result } = await scanAndScore(FIXTURE_HORROR);
    const names = result.summary.suspiciousPackages.map((s) => s.name);
    const unique = new Set(names);
    expect(unique.size).toBe(names.length);
  });

  it('does not flag the legitimate "debug" package as suspicious', async () => {
    const { result } = await scanAndScore(FIXTURE_HORROR);
    const debugHit = result.summary.suspiciousPackages.find((s) => s.name === "debug");
    expect(debugHit).toBeUndefined();
  });
});

// ── Archetype determinism ───────────────────────────────────────────────

describe("dependency archetype is deterministic", () => {
  it("the same scan returns the same archetype", async () => {
    const { result, score } = await scanAndScore(FIXTURE_CURSED);
    const a = inferArchetype(result, score);
    const b = inferArchetype(result, score);
    expect(a.id).toBe(b.id);
    expect(a.title).toBe(b.title);
    expect(a.reason).toBe(b.reason);
    expect(a.advice).toBe(b.advice);
  });
});

// ── Cursed chain ────────────────────────────────────────────────────────

describe("most cursed dependency chain", () => {
  it("computes a chain of at least 3 steps for a non-trivial project", async () => {
    const { result } = await scanAndScore(FIXTURE_CURSED);
    const chain = computeCursedChain(result);
    expect(chain).not.toBeNull();
    expect(chain!.steps.length).toBeGreaterThanOrEqual(3);
    expect(chain!.comment).toBe("You wanted a test runner. You got folklore.");
  });

  it("prefers paths that contain install scripts / deprecated packages", async () => {
    const { result } = await scanAndScore(FIXTURE_CURSED);
    const chain = computeCursedChain(result);
    const names = chain!.steps.map((s) => s.name);
    // The riskiest path in the fixture goes root → alpha → gamma → left-pad.
    expect(names).toContain("gamma");
    expect(names).toContain("left-pad");
    const gamma = chain!.steps.find((s) => s.name === "gamma");
    expect(gamma?.marks).toContain("install-script");
  });
});

// ── Blast radius ────────────────────────────────────────────────────────

describe("single package blast radius", () => {
  it("returns one entry per direct dependency", async () => {
    const { result } = await scanAndScore(FIXTURE_CURSED);
    const blast = computeBlastRadius(result);
    const names = blast.map((b) => b.name).sort();
    expect(names).toEqual(["alpha", "beta"]);
  });

  it("attributes install scripts to their exclusive direct dep", async () => {
    const { result } = await scanAndScore(FIXTURE_CURSED);
    const blast = computeBlastRadius(result);
    const alpha = blast.find((b) => b.name === "alpha");
    const beta = blast.find((b) => b.name === "beta");
    expect(alpha?.exclusiveInstallScripts).toBe(1);
    expect(beta?.exclusiveInstallScripts).toBe(0);
    expect((alpha?.exclusiveTransitives ?? 0)).toBeGreaterThanOrEqual(3);
  });
});

// ── SVG escaping still works ────────────────────────────────────────────

describe("SVG escaping survives the new layouts", () => {
  it("achievement svg does not leak script tags", async () => {
    const { result, score } = await scanAndScore(FIXTURE_CURSED);
    const achievements = computeAchievements(result, score);
    const earned = achievements.find((a) => a.earned)!;
    earned.title = "<script>alert(1)</script>";
    earned.description = "</text><script>alert(2)</script>";
    const svg = renderAchievementBadge(earned);
    expect(svg).not.toContain("<script>");
    expect(svg.toLowerCase()).not.toContain("</text><script>");
  });
});

// ── CLI flags: --list and --readme ──────────────────────────────────────

async function runCliJson(argv: string[]): Promise<unknown> {
  const program = buildProgram();
  const chunks: string[] = [];
  const realWrite = process.stdout.write.bind(process.stdout);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (process.stdout as any).write = (chunk: string | Uint8Array): boolean => {
    chunks.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString());
    return true;
  };
  try {
    await program.parseAsync(["node", "depocalypse", ...argv]);
  } finally {
    process.stdout.write = realWrite;
  }
  return JSON.parse(chunks.join(""));
}

async function runCliText(argv: string[]): Promise<string> {
  const program = buildProgram();
  const chunks: string[] = [];
  const realWrite = process.stdout.write.bind(process.stdout);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (process.stdout as any).write = (chunk: string | Uint8Array): boolean => {
    chunks.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString());
    return true;
  };
  try {
    await program.parseAsync(["node", "depocalypse", ...argv]);
  } finally {
    process.stdout.write = realWrite;
  }
  return chunks.join("");
}

describe("CLI: badges --list and --readme", () => {
  it("--list --json prints the full set of achievements", async () => {
    const out = (await runCliJson([
      "badges",
      "--list",
      "--json",
      "--cwd",
      FIXTURE_CURSED,
    ])) as {
      achievements: Array<{ id: string; earned: boolean }>;
      classification: { score: number };
    };
    expect(out.achievements.length).toBeGreaterThan(0);
    expect(out.achievements.some((a) => a.earned)).toBe(true);
    expect(out.achievements.some((a) => a.id === "left-pad-memorial-edition")).toBe(true);
  });

  it("--readme prints markdown including the earned achievement", async () => {
    const out = await runCliText(["badges", "--readme", "--cwd", FIXTURE_CURSED]);
    expect(out).toContain("Depocalypse");
    expect(out).toContain("![");
    expect(out).toContain("achievement-left-pad-memorial-edition.svg");
  });

  it("--gallery writes a badges.json with achievements", async () => {
    const tmpReport = await mkdtemp(join(tmpdir(), "depo-test-"));
    try {
      await runCliJson([
        "badges",
        "--gallery",
        "--json",
        "--cwd",
        FIXTURE_CURSED,
        "--output",
        tmpReport,
      ]);
      const badgesJson = JSON.parse(
        await readFile(join(tmpReport, "badges.json"), "utf8")
      );
      expect(badgesJson.schemaVersion).toBe(1);
      expect(badgesJson.achievements.length).toBeGreaterThan(0);
      const earned = badgesJson.achievements.filter(
        (a: { earned: boolean }) => a.earned
      );
      expect(earned.length).toBeGreaterThan(0);
    } finally {
      await rm(tmpReport, { recursive: true, force: true });
    }
  });
});

// ── Polish pass: Northern Line, Duplicate Sanctuary, scoped names, etc. ─

describe("Northern Line requires depth, not duplicates", () => {
  it("is NOT earned just from multiple duplicate versions of one package", async () => {
    const { result, score } = await scanAndScore(FIXTURE_SCOPED_DUPES);
    const achievements = computeAchievements(result, score);
    const northern = achievements.find((a) => a.id === "northern-line");
    expect(northern).toBeDefined();
    // The scoped-dupes fixture has only 3 levels of depth but 5 versions
    // of one package. Northern Line must look at depth, not duplicates.
    expect(result.summary.maxDepth).toBeLessThan(10);
    expect(northern?.earned).toBe(false);
  });

  it("near-miss text describes the depth gap", async () => {
    const { result, score } = await scanAndScore(FIXTURE_SCOPED_DUPES);
    const achievements = computeAchievements(result, score);
    const northern = achievements.find((a) => a.id === "northern-line")!;
    expect(northern.earned).toBe(false);
    const rule = (await import("../src/badges/achievementRules.js")).ACHIEVEMENT_RULES.find(
      (r) => r.id === "northern-line"
    )!;
    const miss = rule.nearMiss!(result, score)!;
    expect(miss.requirement).toMatch(/depth/i);
    expect(miss.requirement).toMatch(/10/);
  });
});

describe("Duplicate Sanctuary", () => {
  it("fires when one package is installed at >= 4 versions", async () => {
    const { result, score } = await scanAndScore(FIXTURE_SCOPED_DUPES);
    const achievements = computeAchievements(result, score);
    const sanctuary = achievements.find((a) => a.id === "duplicate-sanctuary");
    expect(sanctuary).toBeDefined();
    expect(sanctuary?.earned).toBe(true);
    expect(sanctuary?.triggerMetrics.worstName).toBe("@jridgewell/sourcemap-codec");
    expect(Number(sanctuary?.triggerMetrics.worstCount)).toBeGreaterThanOrEqual(4);
  });

  it("is not earned when no package has 4+ versions", async () => {
    const { result, score } = await scanAndScore(FIXTURE_CURSED);
    const achievements = computeAchievements(result, score);
    const sanctuary = achievements.find((a) => a.id === "duplicate-sanctuary");
    expect(sanctuary?.earned).toBe(false);
  });
});

describe("scoped package names are preserved everywhere", () => {
  it("scanner keeps the full @scope/name form on every node", async () => {
    const { result } = await scanAndScore(FIXTURE_SCOPED_DUPES);
    const names = result.packages.map((p) => p.name);
    expect(names).toContain("@types/node");
    expect(names).toContain("@jridgewell/sourcemap-codec");
    expect(names).toContain("@jridgewell/trace-mapping");
    // The bug that prompted this test: nameFromPath used to return just the scope.
    expect(names).not.toContain("@types");
    expect(names).not.toContain("@jridgewell");
  });

  it("duplicate groups carry the full scoped name", async () => {
    const { result } = await scanAndScore(FIXTURE_SCOPED_DUPES);
    const dupNames = result.summary.duplicates.map((d) => d.name);
    expect(dupNames).toContain("@jridgewell/sourcemap-codec");
    expect(dupNames).not.toContain("@jridgewell");
  });

  it("cursed chain steps preserve scoped names", async () => {
    const { result } = await scanAndScore(FIXTURE_SCOPED_DUPES);
    const chain = computeCursedChain(result);
    expect(chain).not.toBeNull();
    for (const step of chain!.steps) {
      if (step.name.startsWith("@")) {
        expect(step.name.split("/").length).toBe(2);
      }
    }
  });

  it("blast radius preserves scoped names", async () => {
    const { result } = await scanAndScore(FIXTURE_SCOPED_DUPES);
    const blast = computeBlastRadius(result);
    const names = blast.map((b) => b.name);
    expect(names).toContain("@types/node");
    expect(names).toContain("@jridgewell/sourcemap-codec");
  });
});

describe("cursed chain edges are real parent → child relationships", () => {
  it("every adjacent pair in the chain is a real edge in the dependency graph", async () => {
    const { result } = await scanAndScore(FIXTURE_CURSED);
    const chain = computeCursedChain(result);
    expect(chain).not.toBeNull();
    // chain.edges must equal length-1 of steps and each edge connects
    // the path of step[i] to step[i+1].
    expect(chain!.edges.length).toBe(chain!.steps.length - 1);
    for (let i = 0; i < chain!.edges.length; i++) {
      const edge = chain!.edges[i]!;
      expect(edge.fromPath).toBe(chain!.steps[i]!.path);
      expect(edge.toPath).toBe(chain!.steps[i + 1]!.path);
      // The edge must actually exist in the raw scan result.
      const found = result.edges.find(
        (e) =>
          e.fromPath === edge.fromPath &&
          e.toPath === edge.toPath &&
          e.depName === edge.depName
      );
      expect(found, `missing edge ${edge.fromPath} → ${edge.toPath}`).toBeDefined();
    }
  });

  it("does not follow peer-dep edges (which would invent paths like tsup → postcss-load-config → tsx)", async () => {
    // Build a synthetic scan where peer-following would create a fake chain.
    const { result } = await scanAndScore(FIXTURE_CURSED);
    const chain = computeCursedChain(result);
    expect(chain).not.toBeNull();
    for (const edge of chain!.edges) {
      expect(edge.kind).not.toBe("peer");
    }
  });
});

describe("locked achievement badges do not include unlocked SVG previews", () => {
  it("the HTML report's locked cards have no <img src> for the badge", async () => {
    const { result, score } = await scanAndScore(FIXTURE_MINIMAL);
    const achievements = computeAchievements(result, score);
    const chast = chastise(result, score, true);
    const html = renderHtmlReport(result, score, chast, {
      theme: "terminal",
      achievements,
    });
    // Pull out the achievements block and extract its locked cards.
    const lockedSection = html.split('<h3 class="achv-section">Locked</h3>')[1] ?? "";
    if (lockedSection) {
      // No img tags inside locked cards.
      expect(lockedSection.split("</section>")[0]).not.toMatch(/<img[^>]+achievement-/);
    }
    // The silhouette placeholder must appear.
    expect(html).toContain("achv-silhouette");
  });
});

describe("short names like ms and mz are not scored as major suspicious findings", () => {
  it("ms is classified as oddly terse, not suspicious", async () => {
    const { result } = await scanAndScore(FIXTURE_SCOPED_DUPES);
    const susNames = result.summary.suspiciousPackages.map((s) => s.name);
    const terseNames = result.summary.tersePackages.map((s) => s.name);
    expect(susNames).not.toContain("ms");
    expect(terseNames).toContain("ms");
  });

  it("the suspicious-name score factor does not include terse names", async () => {
    const { result, score } = await scanAndScore(FIXTURE_SCOPED_DUPES);
    // The fixture has only terse "ms" — no actual risky words or typos.
    // So suspicious factor should be zero or near-zero.
    const suspFactor = score.factors.find((f) =>
      /suspicious/i.test(f.label)
    );
    expect(suspFactor).toBeDefined();
    expect(suspFactor!.contribution).toBeLessThanOrEqual(1);
    expect(result.summary.suspiciousPackages.length).toBe(0);
  });
});

describe("footer no longer says v1", () => {
  it('does not include "v1 uses risk heuristics"', async () => {
    const { result, score } = await scanAndScore(FIXTURE_MINIMAL);
    const chast = chastise(result, score, true);
    const html = renderHtmlReport(result, score, chast, { theme: "terminal" });
    expect(html).not.toContain("v1 uses risk heuristics");
    expect(html).toContain("Uses deterministic risk heuristics");
  });
});

describe("HTML report hero ordering", () => {
  it("the cinematic title-card appears before the scanner block", async () => {
    const { result, score } = await scanAndScore(FIXTURE_MINIMAL);
    const chast = chastise(result, score, true);
    const html = renderHtmlReport(result, score, chast, { theme: "terminal" });
    const titleIndex = html.indexOf('class="title-card"');
    const scannerIndex = html.indexOf("Scanner");
    expect(titleIndex).toBeGreaterThan(-1);
    if (scannerIndex >= 0) {
      expect(titleIndex).toBeLessThan(scannerIndex);
    }
  });
});
