import path from "node:path";
import { copyFile } from "node:fs/promises";
import { Command, Option } from "commander";
import pc from "picocolors";
import { scan, scanAll, buildGraph, explainWhy } from "./scanner/index.js";
import { extractBadgeByScore, hasAtlasBadge } from "./badges/atlas.js";
import {
  detectEcosystems,
  normalizeEcosystemId,
  supportLevel,
} from "./ecosystems/detect.js";
import type { EcosystemId } from "./ecosystems/types.js";
import { computeScore } from "./scoring/score.js";
import { chastise } from "./scoring/chastise.js";
import { renderTerminalReport } from "./output/terminal.js";
import { renderJson } from "./output/json.js";
import { renderHtmlReport } from "./report/html.js";
import { renderBadge, renderPosterBadge } from "./report/badge.js";
import { generateAllBadges, renderGalleryHtml } from "./report/gallery.js";
import {
  buildBadgesJson,
  computeAchievements,
  renderAchievementBadge,
  renderAchievementPosterBadge,
  type AchievementBadge,
} from "./badges/achievements.js";
import { listThemes } from "./report/themes.js";
import { renderClassificationJson } from "./output/classificationJson.js";
import { ensureDir, pathExists, statSafe, writeFileSafe } from "./utils/fs.js";
import { resolveCwd } from "./utils/paths.js";
import type { ScanResult, ThemeName } from "./types.js";

interface GlobalOptions {
  cwd?: string;
  json?: boolean;
  output?: string;
  open?: boolean;
  theme?: ThemeName;
  /** Commander derives this key from `--no-fun`: default true, false if flag passed. */
  fun?: boolean;
  strict?: boolean;
  threshold?: number;
  /** Commander derives this key from `--no-measure-node-modules`: default true. */
  measureNodeModules?: boolean;
  /** Force a specific ecosystem (js, python, rust, go, ...). */
  ecosystem?: string;
  /** Scan every detected ecosystem (scan command only). */
  all?: boolean;
}

interface RunCommonResult {
  scanResult: ScanResult;
  score: ReturnType<typeof computeScore>;
  chast: ReturnType<typeof chastise>;
  resolvedCwd: string;
  outputDir: string;
  theme: ThemeName;
  noFun: boolean;
}

function parseEcosystemOption(raw: string | undefined): EcosystemId | undefined {
  if (!raw) return undefined;
  const id = normalizeEcosystemId(raw);
  if (!id) {
    throw new Error(
      `Unknown ecosystem "${raw}". Try: js, python, rust, go.`
    );
  }
  return id;
}

async function runCommon(opts: GlobalOptions): Promise<RunCommonResult> {
  const resolvedCwd = resolveCwd(opts.cwd);
  if (!(await pathExists(resolvedCwd))) {
    throw new Error(`Working directory does not exist: ${resolvedCwd}`);
  }
  const noFun = opts.fun === false;
  const outputDir = path.resolve(resolvedCwd, opts.output ?? "depocalypse-report");
  const theme = (opts.theme ?? "terminal") as ThemeName;
  const threshold = clampThreshold(opts.threshold);
  const ecosystem = parseEcosystemOption(opts.ecosystem);

  const scanResult = await scan({
    cwd: resolvedCwd,
    noFun,
    measureNodeModules: opts.measureNodeModules !== false,
    ecosystem,
  });
  const score = computeScore(scanResult, { threshold });
  const chast = chastise(scanResult, score, noFun);
  return { scanResult, score, chast, resolvedCwd, outputDir, theme, noFun };
}

function clampThreshold(raw: number | string | undefined): number {
  const n = typeof raw === "string" ? Number.parseFloat(raw) : raw;
  if (n === undefined || Number.isNaN(n)) return 80;
  return Math.max(0, Math.min(100, n));
}

function applyCommonOptions(cmd: Command): Command {
  return cmd
    .option("--cwd <path>", "directory to scan", undefined)
    .option("--json", "emit machine-readable JSON instead of pretty output", false)
    .option(
      "--output <path>",
      "output directory for report/badge artifacts",
      "depocalypse-report"
    )
    .option("--open", "open the generated HTML report in the browser", false)
    .addOption(
      new Option("--theme <name>", "visual theme for the report and badge")
        .default("terminal")
        .choices(listThemes())
    )
    .option("--no-fun", "disable jokes and chastising; output factual signals")
    .option("--strict", "exit non-zero when the score exceeds --threshold", false)
    .option("--threshold <number>", "horror score threshold for --strict", (v) => Number(v), 80)
    .option(
      "--no-measure-node-modules",
      "skip walking node_modules to compute disk size"
    )
    .option(
      "--ecosystem <id>",
      "force ecosystem: js, python, rust, go (aliases: javascript, py, rs)"
    );
}

async function openInBrowser(filePath: string): Promise<void> {
  const url = `file://${filePath}`;
  // Lazy import to avoid loading on every run.
  const { spawn } = await import("node:child_process");
  const platform = process.platform;
  let cmd: string;
  let args: string[];
  if (platform === "darwin") {
    cmd = "open";
    args = [url];
  } else if (platform === "win32") {
    cmd = "cmd";
    args = ["/c", "start", "", url];
  } else {
    cmd = "xdg-open";
    args = [url];
  }
  try {
    spawn(cmd, args, { detached: true, stdio: "ignore" }).unref();
  } catch {
    // ignore — non-fatal
  }
}

async function emitTerminal(common: RunCommonResult): Promise<void> {
  const out = renderTerminalReport(common.scanResult, common.score, common.chast);
  process.stdout.write(out);
}

async function emitJson(common: RunCommonResult): Promise<void> {
  process.stdout.write(renderJson(common.scanResult, common.score, common.chast));
}

interface ReportArtifacts {
  htmlPath: string;
  /** Legacy `horror-badge.svg` slot. v4: holds the README badge so it
   *  renders cleanly on GitHub when embedded raw. */
  badgePath: string;
  /** `badges/readme.svg` — the 420×120 README badge (primary artefact). */
  readmeBadgePath: string;
  /** `badges/poster.svg` — the 1200×300 collectible poster. */
  posterBadgePath: string;
  /** `badges/main.svg` — legacy "main" slot, now equal to readme.svg. */
  mainBadgePath: string;
  /** `badges/<classification-slug>.svg` — README badge for this score. */
  collectibleBadgePath: string;
  classificationJsonPath: string;
  badgesJsonPath: string;
  achievementBadgePaths: string[];
  achievements: AchievementBadge[];
}

interface BadgeWriteOptions {
  /** Force-write polished SVGs for unlocked achievements too. */
  includeLocked?: boolean;
  /**
   * README badge format strategy:
   *   - "auto" (default): use atlas PNG when available, else SVG
   *   - "svg":  always render the SVG version (no atlas extraction)
   *   - "png":  require the atlas PNG; error if the score is not covered
   */
  mode?: BadgeMode;
}

export type BadgeMode = "auto" | "png" | "svg";

interface MaterializedReadmeBadge {
  /** Format of the *primary* artefact. */
  format: "png" | "svg";
  /** Primary artefact path (the one consumers should embed). */
  primaryPath: string;
  /** SVG path — always written so a fallback exists on disk. */
  svgPath: string;
  /** PNG path — only set when the atlas covered this score. */
  pngPath?: string;
}

/**
 * Write the README badge for a single score, returning the chosen
 * primary format and both file paths. Behaviour:
 *
 *   - SVG is always rendered (fast, deterministic) and written.
 *   - PNG is extracted from the bundled hero atlas when the score has
 *     a manifest entry. The PNG becomes the primary when present.
 *   - mode="svg" skips the PNG even if the score has an atlas entry.
 *   - mode="png" raises if the score does not have an atlas entry.
 */
async function materializeReadmeBadge(
  score: import("./types.js").HorrorScore,
  badgesDir: string,
  basename: string,
  theme: ThemeName,
  mode: BadgeMode
): Promise<MaterializedReadmeBadge> {
  const targetScore = score.classification.score;
  const svgPath = path.join(badgesDir, `${basename}.svg`);
  await writeFileSafe(svgPath, renderBadge(score, { theme }));

  if (mode === "svg") {
    return { format: "svg", primaryPath: svgPath, svgPath };
  }

  const pngPath = path.join(badgesDir, `${basename}.png`);
  const result = await extractBadgeByScore(targetScore, pngPath);
  if (result.ok) {
    return { format: "png", primaryPath: pngPath, svgPath, pngPath };
  }
  if (mode === "png") {
    throw new Error(
      `--png requested but no atlas badge exists for score ${targetScore}: ${result.reason}`
    );
  }
  // auto: silently fall through to SVG.
  return { format: "svg", primaryPath: svgPath, svgPath };
}

interface BadgeArtifactSet {
  /** Path of the primary README badge (atlas PNG when available, else SVG). */
  readmePath: string;
  /** SVG fallback path — always present on disk. */
  readmeSvgPath: string;
  /** PNG path — present only when the score has an atlas entry. */
  readmePngPath?: string;
  /** "png" | "svg" — what `readmePath` points to. */
  readmeFormat: "png" | "svg";
  /** Filename (no directory) of the primary README badge, eg "readme.png". */
  readmeBasename: string;
  posterPath: string;
  /** `horror-badge.svg` or `.png` — the legacy slot mirrors the primary. */
  legacyPath: string;
  legacySvgPath: string;
  legacyPngPath?: string;
  mainPath: string;
  /** Per-classification collectible (primary format). */
  collectiblePath: string;
  achievementPaths: string[];
  badgesJsonPath: string;
}

/**
 * Write the badge artefact set for the current scan. The exact files
 * vary depending on whether the score has a hand-designed atlas entry:
 *
 *   Always written
 *     - `horror-badge.svg`               README badge (legacy slot)
 *     - `badges/readme.svg`              README badge (SVG fallback)
 *     - `badges/poster.svg`              poster badge (collectible)
 *     - `badges/main.svg`                README badge (legacy "main")
 *     - `badges/<slug>.svg`              README badge for this score
 *     - `badges/achievement-<id>.svg`    earned-only by default
 *     - `badges.json`                    machine-readable state
 *
 *   Additionally when the score has an atlas entry
 *     - `horror-badge.png`               premium README PNG (primary)
 *     - `badges/readme.png`              premium README PNG (primary)
 *     - `badges/main.png`                premium README PNG (legacy)
 *     - `badges/<slug>.png`              premium collectible PNG
 *
 * The PNG, when present, is the "primary" badge — consumers (README
 * markdown, the HTML report) embed it in preference to the SVG.
 */
async function writeBadgeArtifacts(
  common: RunCommonResult,
  achievements: AchievementBadge[],
  options: BadgeWriteOptions = {}
): Promise<BadgeArtifactSet> {
  const badgesDir = path.join(common.outputDir, "badges");
  await ensureDir(badgesDir);
  const mode = options.mode ?? "auto";

  const readme = await materializeReadmeBadge(
    common.score,
    badgesDir,
    "readme",
    common.theme,
    mode
  );
  const main = await materializeReadmeBadge(
    common.score,
    badgesDir,
    "main",
    common.theme,
    mode
  );
  const collectible = await materializeReadmeBadge(
    common.score,
    badgesDir,
    common.score.classification.badgeSlug,
    common.theme,
    mode
  );

  const legacySvgPath = path.join(common.outputDir, "horror-badge.svg");
  await copyFile(readme.svgPath, legacySvgPath);
  let legacyPngPath: string | undefined;
  if (readme.pngPath) {
    legacyPngPath = path.join(common.outputDir, "horror-badge.png");
    await copyFile(readme.pngPath, legacyPngPath);
  }
  const legacyPath = legacyPngPath ?? legacySvgPath;

  const posterPath = path.join(badgesDir, "poster.svg");
  await writeFileSafe(posterPath, renderPosterBadge(common.score, { theme: common.theme }));

  const achievementPaths: string[] = [];
  for (const a of achievements) {
    if (!a.earned && !options.includeLocked) continue;
    const file = path.join(badgesDir, `achievement-${a.id}.svg`);
    await writeFileSafe(file, renderAchievementBadge(a));
    a.svgPath = path.relative(common.outputDir, file);
    achievementPaths.push(file);
  }
  const badgesJsonPath = path.join(common.outputDir, "badges.json");
  await writeFileSafe(
    badgesJsonPath,
    `${JSON.stringify(
      buildBadgesJson(common.score, common.scanResult.generatedAt, achievements),
      null,
      2
    )}\n`
  );

  return {
    readmePath: readme.primaryPath,
    readmeSvgPath: readme.svgPath,
    readmePngPath: readme.pngPath,
    readmeFormat: readme.format,
    readmeBasename: readme.format === "png" ? "readme.png" : "readme.svg",
    posterPath,
    legacyPath,
    legacySvgPath,
    legacyPngPath,
    mainPath: main.primaryPath,
    collectiblePath: collectible.primaryPath,
    achievementPaths,
    badgesJsonPath,
  };
}

/**
 * Write all output artifacts for the current scan: report HTML,
 * dual-size badges, classification JSON, and badges.json.
 *
 * The badge artefacts are written first so the HTML report can be
 * pointed at the primary README badge (PNG when atlas-covered, SVG
 * otherwise).
 */
async function writeReportArtifacts(
  common: RunCommonResult,
  options: BadgeWriteOptions = {}
): Promise<ReportArtifacts> {
  await ensureDir(common.outputDir);
  const achievements = computeAchievements(common.scanResult, common.score);

  const badge = await writeBadgeArtifacts(common, achievements, options);

  const html = renderHtmlReport(common.scanResult, common.score, common.chast, {
    theme: common.theme,
    achievements,
    readmeBadgeFile: badge.readmeBasename,
  });

  const htmlPath = path.join(common.outputDir, "index.html");
  const classificationJsonPath = path.join(common.outputDir, "classification.json");

  await writeFileSafe(htmlPath, html);
  await writeFileSafe(classificationJsonPath, renderClassificationJson(common.score));

  return {
    htmlPath,
    badgePath: badge.legacyPath,
    readmeBadgePath: badge.readmePath,
    posterBadgePath: badge.posterPath,
    mainBadgePath: badge.mainPath,
    collectibleBadgePath: badge.collectiblePath,
    classificationJsonPath,
    badgesJsonPath: badge.badgesJsonPath,
    achievementBadgePaths: badge.achievementPaths,
    achievements,
  };
}

async function writeGallery(
  common: RunCommonResult,
  options: BadgeWriteOptions = {}
): Promise<{
  galleryPath: string;
  badgePaths: string[];
  achievements: AchievementBadge[];
}> {
  await ensureDir(common.outputDir);
  const badgesDir = path.join(common.outputDir, "badges");
  await ensureDir(badgesDir);

  const achievements = computeAchievements(common.scanResult, common.score);

  // README badges per classification (primary, embeddable).
  const readmeFiles = generateAllBadges(common.score, {
    theme: common.theme,
    size: "readme",
  });
  // Poster badges per classification (collectible).
  const posterFiles = generateAllBadges(common.score, {
    theme: common.theme,
    size: "poster",
  });

  const badgePaths: string[] = [];
  const atlasPngSlugs = new Set<string>();
  for (const f of readmeFiles) {
    const out = path.join(badgesDir, `${f.slug}.svg`);
    await writeFileSafe(out, f.svg);
    badgePaths.push(out);
    // Hero classifications additionally get the premium atlas PNG so
    // the gallery can show the hand-designed artwork alongside the
    // generated SVG. Non-hero scores silently skip.
    const pngOut = path.join(badgesDir, `${f.slug}.png`);
    const extract = await extractBadgeByScore(f.classification.score, pngOut);
    if (extract.ok) {
      badgePaths.push(pngOut);
      atlasPngSlugs.add(f.slug);
    }
  }
  const postersDir = path.join(badgesDir, "posters");
  await ensureDir(postersDir);
  for (const f of posterFiles) {
    const out = path.join(postersDir, `${f.slug}.svg`);
    await writeFileSafe(out, f.svg);
    badgePaths.push(out);
  }

  // Earned achievements always get polished SVGs; locked ones only with
  // `--include-locked`. The gallery still shows locked silhouettes from
  // metadata without needing the file on disk.
  for (const a of achievements) {
    if (!a.earned && !options.includeLocked) continue;
    const file = path.join(badgesDir, `achievement-${a.id}.svg`);
    await writeFileSafe(file, renderAchievementBadge(a));
    a.svgPath = path.relative(common.outputDir, file);
    badgePaths.push(file);
    // Poster variant too, so the gallery has the cinematic version.
    const posterFile = path.join(postersDir, `achievement-${a.id}.svg`);
    await writeFileSafe(posterFile, renderAchievementPosterBadge(a));
    badgePaths.push(posterFile);
  }
  // Persist achievement state so `--list` and downstream consumers can read it.
  await writeFileSafe(
    path.join(common.outputDir, "badges.json"),
    `${JSON.stringify(
      buildBadgesJson(common.score, common.scanResult.generatedAt, achievements),
      null,
      2
    )}\n`
  );

  const galleryPath = path.join(badgesDir, "gallery.html");
  await writeFileSafe(
    galleryPath,
    renderGalleryHtml(common.score, readmeFiles, {
      theme: common.theme,
      achievements,
      posterFiles,
      atlasPngSlugs,
    })
  );
  return { galleryPath, badgePaths, achievements };
}

function maybeFailStrict(common: RunCommonResult, opts: GlobalOptions): void {
  if (opts.strict && !common.score.passed) {
    process.exitCode = 1;
    if (!opts.json) {
      process.stderr.write(
        pc.red(
          `\nDepocalypse: score ${common.score.total} exceeds threshold ${common.score.threshold}. Exiting non-zero.\n`
        )
      );
    }
  }
}

async function defaultCommand(opts: GlobalOptions & { includeLocked?: boolean }): Promise<void> {
  const common = await runCommon(opts);
  if (opts.json) {
    await emitJson(common);
  } else {
    await emitTerminal(common);
  }
  const artifacts = await writeReportArtifacts(common, {
    includeLocked: opts.includeLocked,
  });
  if (!opts.json) {
    const badgeKind = artifacts.readmeBadgePath.endsWith(".png")
      ? pc.dim("(premium PNG · atlas)")
      : pc.dim("(generated SVG)");
    process.stdout.write(
      `${pc.dim("HTML report:")}      ${path.relative(process.cwd(), artifacts.htmlPath)}\n`
    );
    process.stdout.write(
      `${pc.dim("README badge:")}     ${path.relative(process.cwd(), artifacts.readmeBadgePath)} ${badgeKind}\n`
    );
    process.stdout.write(
      `${pc.dim("Poster badge:")}     ${path.relative(process.cwd(), artifacts.posterBadgePath)}\n`
    );
    process.stdout.write(
      `${pc.dim("Collectible:")}      ${path.relative(process.cwd(), artifacts.collectibleBadgePath)}\n`
    );
    process.stdout.write(
      `${pc.dim("classification.json:")} ${path.relative(process.cwd(), artifacts.classificationJsonPath)}\n\n`
    );
  }
  if (opts.open) {
    await openInBrowser(artifacts.htmlPath);
  }
  maybeFailStrict(common, opts);
}

async function scanCommand(opts: GlobalOptions): Promise<void> {
  if (opts.all) {
    const resolvedCwd = resolveCwd(opts.cwd);
    const threshold = clampThreshold(opts.threshold);
    const noFun = opts.fun === false;
    const ecosystem = parseEcosystemOption(opts.ecosystem);
    const results = await scanAll({
      cwd: resolvedCwd,
      noFun,
      measureNodeModules: opts.measureNodeModules !== false,
      ecosystem,
    });
    if (opts.json) {
      const payload = results.map((r) => ({
        scan: r,
        score: computeScore(r, { threshold }),
        chastisement: chastise(r, computeScore(r, { threshold }), noFun),
      }));
      process.stdout.write(JSON.stringify({ ecosystems: payload }, null, 2) + "\n");
    } else {
      for (let i = 0; i < results.length; i++) {
        const r = results[i]!;
        const score = computeScore(r, { threshold });
        const chast = chastise(r, score, noFun);
        if (i > 0) process.stdout.write("\n" + "═".repeat(72) + "\n\n");
        process.stdout.write(
          pc.bold(
            `── ${r.ecosystemDisplayName} (${r.confidence} confidence, ${supportLevel(r.ecosystem)} support) ──\n\n`
          )
        );
        process.stdout.write(renderTerminalReport(r, score, chast));
      }
    }
    let worstScore = computeScore(results[0]!, { threshold });
    for (const r of results.slice(1)) {
      const s = computeScore(r, { threshold });
      if (s.total > worstScore.total) worstScore = s;
    }
    if (opts.strict && !worstScore.passed) process.exitCode = 1;
    return;
  }
  const common = await runCommon(opts);
  if (opts.json) {
    await emitJson(common);
  } else {
    await emitTerminal(common);
  }
  maybeFailStrict(common, opts);
}

async function reportCommand(opts: GlobalOptions & { includeLocked?: boolean }): Promise<void> {
  const common = await runCommon(opts);
  const artifacts = await writeReportArtifacts(common, {
    includeLocked: opts.includeLocked,
  });
  if (opts.json) {
    process.stdout.write(
      JSON.stringify(
        {
          htmlPath: artifacts.htmlPath,
          readmeBadgePath: artifacts.readmeBadgePath,
          posterBadgePath: artifacts.posterBadgePath,
          mainBadgePath: artifacts.mainBadgePath,
          collectibleBadgePath: artifacts.collectibleBadgePath,
          classificationJsonPath: artifacts.classificationJsonPath,
          badgesJsonPath: artifacts.badgesJsonPath,
          achievementBadgePaths: artifacts.achievementBadgePaths,
          achievements: artifacts.achievements.map((a) => ({
            id: a.id,
            title: a.title,
            earned: a.earned,
            rarity: a.rarity,
          })),
        },
        null,
        2
      ) + "\n"
    );
  } else {
    process.stdout.write(
      `${pc.green("✓")} Wrote ${path.relative(process.cwd(), artifacts.htmlPath)}\n`
    );
    process.stdout.write(
      `${pc.green("✓")} Wrote ${path.relative(process.cwd(), artifacts.readmeBadgePath)}\n`
    );
    process.stdout.write(
      `${pc.green("✓")} Wrote ${path.relative(process.cwd(), artifacts.posterBadgePath)}\n`
    );
    process.stdout.write(
      `${pc.green("✓")} Wrote ${path.relative(process.cwd(), artifacts.collectibleBadgePath)}\n`
    );
    process.stdout.write(
      `${pc.green("✓")} Wrote ${path.relative(process.cwd(), artifacts.classificationJsonPath)}\n`
    );
  }
  if (opts.open) {
    await openInBrowser(artifacts.htmlPath);
  }
  maybeFailStrict(common, opts);
}

async function badgeCommand(
  opts: GlobalOptions & { poster?: boolean; svg?: boolean; png?: boolean }
): Promise<void> {
  if (opts.svg && opts.png) {
    throw new Error("Pass at most one of --svg / --png.");
  }
  const common = await runCommon(opts);
  await ensureDir(common.outputDir);
  const badgesDir = path.join(common.outputDir, "badges");
  await ensureDir(badgesDir);

  if (opts.poster) {
    const poster = renderPosterBadge(common.score, { theme: common.theme });
    const posterPath = path.join(badgesDir, "poster.svg");
    await writeFileSafe(posterPath, poster);
    if (opts.json) {
      process.stdout.write(JSON.stringify({ posterBadgePath: posterPath }) + "\n");
    } else {
      process.stdout.write(
        `${pc.green("✓")} Wrote ${path.relative(process.cwd(), posterPath)} ${pc.dim("(1200×300 collector poster)")}\n`
      );
    }
    maybeFailStrict(common, opts);
    return;
  }

  const mode: BadgeMode = opts.svg ? "svg" : opts.png ? "png" : "auto";
  const readme = await materializeReadmeBadge(
    common.score,
    badgesDir,
    "readme",
    common.theme,
    mode
  );
  const main = await materializeReadmeBadge(
    common.score,
    badgesDir,
    "main",
    common.theme,
    mode
  );
  const collectible = await materializeReadmeBadge(
    common.score,
    badgesDir,
    common.score.classification.badgeSlug,
    common.theme,
    mode
  );

  // Mirror the primary into the legacy `horror-badge` slot.
  const legacySvgPath = path.join(common.outputDir, "horror-badge.svg");
  await copyFile(readme.svgPath, legacySvgPath);
  let legacyPngPath: string | undefined;
  if (readme.pngPath) {
    legacyPngPath = path.join(common.outputDir, "horror-badge.png");
    await copyFile(readme.pngPath, legacyPngPath);
  }
  const legacyPath = legacyPngPath ?? legacySvgPath;

  if (opts.json) {
    process.stdout.write(
      JSON.stringify({
        readmeBadgePath: readme.primaryPath,
        readmeFormat: readme.format,
        readmeSvgPath: readme.svgPath,
        readmePngPath: readme.pngPath,
        legacyPath,
        legacySvgPath,
        legacyPngPath,
        mainBadgePath: main.primaryPath,
        collectibleBadgePath: collectible.primaryPath,
      }) + "\n"
    );
  } else {
    const formatLabel =
      readme.format === "png" ? "premium PNG · atlas" : "generated SVG · 420×120";
    process.stdout.write(
      `${pc.green("✓")} Wrote ${path.relative(process.cwd(), readme.primaryPath)} ${pc.dim(`(README badge — ${formatLabel})`)}\n`
    );
    if (readme.format === "png") {
      process.stdout.write(
        `${pc.dim("  also wrote SVG fallback:")} ${path.relative(process.cwd(), readme.svgPath)}\n`
      );
    }
    process.stdout.write(`${pc.green("✓")} Wrote ${path.relative(process.cwd(), legacyPath)}\n`);
    process.stdout.write(
      `${pc.green("✓")} Wrote ${path.relative(process.cwd(), collectible.primaryPath)}\n`
    );
    if (readme.format === "svg") {
      process.stdout.write(
        `${pc.dim("Tip:")} score ${common.score.classification.score} is not in the hero atlas; pass --png to error instead of falling back.\n`
      );
    }
    process.stdout.write(
      `${pc.dim("Tip:")} pass --poster for the 1200×300 collector or --svg to force SVG.\n`
    );
  }
  maybeFailStrict(common, opts);
}

async function badgesCommand(
  opts: GlobalOptions & {
    gallery?: boolean;
    list?: boolean;
    readme?: boolean;
    includeLocked?: boolean;
    allClassifications?: boolean;
  }
): Promise<void> {
  if (opts.list) {
    return badgesListCommand(opts);
  }
  if (opts.readme) {
    return badgesReadmeCommand(opts);
  }
  if (opts.allClassifications) {
    return badgesAllClassificationsCommand(opts);
  }
  const common = await runCommon(opts);
  const wantGallery = opts.gallery ?? false;
  if (!wantGallery) {
    // Without --gallery, we still produce the complete badge set for
    // the current scan: readme + poster + earned achievements.
    const achievements = computeAchievements(common.scanResult, common.score);
    const badge = await writeBadgeArtifacts(common, achievements, {
      includeLocked: opts.includeLocked,
    });
    if (opts.json) {
      process.stdout.write(
        JSON.stringify(
          {
            readmeBadgePath: badge.readmePath,
            posterBadgePath: badge.posterPath,
            mainBadgePath: badge.mainPath,
            collectibleBadgePath: badge.collectiblePath,
            achievementBadgePaths: badge.achievementPaths,
            badgesJsonPath: badge.badgesJsonPath,
            achievements: achievements.map((a) => ({
              id: a.id,
              title: a.title,
              earned: a.earned,
              rarity: a.rarity,
            })),
          },
          null,
          2
        ) + "\n"
      );
    } else {
      process.stdout.write(
        `${pc.green("✓")} Wrote ${path.relative(process.cwd(), badge.readmePath)} ${pc.dim("(README badge)")}\n`
      );
      process.stdout.write(
        `${pc.green("✓")} Wrote ${path.relative(process.cwd(), badge.posterPath)} ${pc.dim("(poster badge)")}\n`
      );
      const earned = achievements.filter((a) => a.earned).length;
      process.stdout.write(
        `${pc.green("✓")} Achievement README badges: ${earned}/${achievements.length} earned`
      );
      if (opts.includeLocked) {
        process.stdout.write(pc.dim(" (including locked)"));
      }
      process.stdout.write("\n");
      process.stdout.write(
        `${pc.dim("Tip:")} pass --gallery to also write the full canon + gallery.html\n`
      );
    }
    maybeFailStrict(common, opts);
    return;
  }
  const { galleryPath, badgePaths, achievements } = await writeGallery(common, {
    includeLocked: opts.includeLocked,
  });
  if (opts.json) {
    process.stdout.write(
      JSON.stringify(
        {
          gallery: wantGallery ? galleryPath : null,
          badgeCount: badgePaths.length,
          badgePaths,
          achievements: achievements.map((a) => ({
            id: a.id,
            title: a.title,
            earned: a.earned,
            rarity: a.rarity,
          })),
        },
        null,
        2
      ) + "\n"
    );
  } else {
    process.stdout.write(
      `${pc.green("✓")} Wrote ${badgePaths.length} badge SVGs into ${path.relative(process.cwd(), path.dirname(galleryPath))}\n`
    );
    const earned = achievements.filter((a) => a.earned).length;
    process.stdout.write(
      `${pc.green("✓")} Achievements earned: ${earned}/${achievements.length}\n`
    );
    process.stdout.write(
      `${pc.green("✓")} Wrote ${path.relative(process.cwd(), galleryPath)}\n`
    );
  }
  if (opts.open) {
    await openInBrowser(galleryPath);
  }
  maybeFailStrict(common, opts);
}

/**
 * `depocalypse badges --list`
 *
 * Prints every possible achievement, marking which ones the current
 * scan earned. Honours `--json` for CI/dashboard consumers.
 */
async function badgesListCommand(opts: GlobalOptions): Promise<void> {
  const common = await runCommon(opts);
  const achievements = computeAchievements(common.scanResult, common.score);
  if (opts.json) {
    process.stdout.write(
      JSON.stringify(
        {
          classification: {
            score: common.score.total,
            title: common.score.classification.title,
            rarity: common.score.classification.rarity,
          },
          achievements: achievements.map((a) => ({
            id: a.id,
            title: a.title,
            rarity: a.rarity,
            earned: a.earned,
            reason: a.reason,
          })),
        },
        null,
        2
      ) + "\n"
    );
    return;
  }
  process.stdout.write(pc.bold("Depocalypse badges\n\n"));
  process.stdout.write(
    `Classification: ${pc.bold(`${String(common.score.total).padStart(3, "0")} · ${common.score.classification.title}`)} ${pc.dim(`(${common.score.classification.rarity})`)}\n\n`
  );
  for (const a of achievements) {
    const mark = a.earned ? pc.green("✓") : pc.dim("·");
    const title = a.earned ? pc.bold(a.title) : pc.dim(a.title);
    const rarity = pc.dim(`[${a.rarity}]`);
    process.stdout.write(`  ${mark} ${title} ${rarity}\n`);
    process.stdout.write(`      ${pc.dim(a.reason)}\n`);
  }
  const earned = achievements.filter((a) => a.earned).length;
  process.stdout.write(
    `\n${pc.dim(`${earned}/${achievements.length} achievements earned in this scan.`)}\n`
  );
}

/**
 * `depocalypse badges --readme`
 *
 * Prints copy-paste-ready Markdown for the earned classification and
 * achievement badges using the compact 420×120 README badge. No HTML —
 * Markdown only so users can drop the snippet straight into a README.
 */
async function badgesReadmeCommand(opts: GlobalOptions): Promise<void> {
  const common = await runCommon(opts);
  const achievements = computeAchievements(common.scanResult, common.score);
  const reportDir = path.relative(
    common.resolvedCwd,
    path.resolve(common.resolvedCwd, common.outputDir)
  ) || "depocalypse-report";
  const dirSlashed = reportDir.replace(/\\/g, "/");
  const classification = common.score.classification;
  // Point the markdown snippet at the primary badge file. We prefer
  // the atlas PNG, so check whether the bundled atlas covers this
  // score before emitting the snippet.
  const hasHero = await hasAtlasBadge(classification.score);
  const primaryBasename = hasHero ? "readme.png" : "readme.svg";
  const lines: string[] = [];
  lines.push(
    `### Depocalypse · ${classification.title} (${classification.score}/100)`
  );
  lines.push("");
  lines.push(
    `![Depocalypse — ${classification.title} (${classification.score}/100)](${dirSlashed}/badges/${primaryBasename})`
  );
  lines.push("");
  lines.push(
    `> _${classification.subtitle}_ — lower is better.`
  );
  lines.push("");
  const earned = achievements.filter((a) => a.earned);
  if (earned.length > 0) {
    lines.push("**Achievements earned**");
    lines.push("");
    for (const a of earned) {
      const file = `${dirSlashed}/badges/achievement-${a.id}.svg`;
      lines.push(`![${a.title}](${file})`);
      lines.push("");
      lines.push(`> **${a.title}** — _${a.reason}_`);
      lines.push("");
    }
  }
  if (opts.json) {
    process.stdout.write(
      JSON.stringify({ markdown: lines.join("\n") }, null, 2) + "\n"
    );
  } else {
    process.stdout.write(lines.join("\n"));
    process.stdout.write("\n");
  }
}

/**
 * Write a README badge for every classification 0..100 + Beyond Repair.
 * Hero scores get the atlas PNG; everything else gets the SVG renderer.
 * No HTML, no posters — pure embeddable artefacts.
 */
async function badgesAllClassificationsCommand(opts: GlobalOptions): Promise<void> {
  const common = await runCommon(opts);
  const badgesDir = path.join(common.outputDir, "badges");
  await ensureDir(badgesDir);

  const { allClassifications, BRITISH_LEYLAND } = await import(
    "./scoring/classifications.js"
  );
  const { renderClassificationReadmeBadge, renderLockedReadmeBadge } = await import(
    "./report/badge.js"
  );

  const written: Array<{ score: number; slug: string; format: "png" | "svg"; path: string }> = [];
  let pngCount = 0;
  let svgCount = 0;

  const handle = async (
    classification: import("./types.js").HorrorClassification,
    isCurrent: boolean
  ): Promise<void> => {
    const score = classification.score;
    const pngPath = path.join(badgesDir, `${classification.badgeSlug}.png`);
    const svgPath = path.join(badgesDir, `${classification.badgeSlug}.svg`);

    const svg = isCurrent
      ? renderClassificationReadmeBadge(classification, score)
      : renderLockedReadmeBadge(classification);
    await writeFileSafe(svgPath, svg);

    const extract = await extractBadgeByScore(score, pngPath);
    if (extract.ok) {
      written.push({ score, slug: classification.badgeSlug, format: "png", path: pngPath });
      pngCount++;
    } else {
      written.push({ score, slug: classification.badgeSlug, format: "svg", path: svgPath });
      svgCount++;
    }
  };

  for (const cls of allClassifications()) {
    await handle(cls, cls.score === common.score.classification.score);
  }
  // Beyond Repair (hidden tier) is only "current" when raw > 100.
  await handle(BRITISH_LEYLAND, common.score.rawTotal > 100);

  if (opts.json) {
    process.stdout.write(
      JSON.stringify({ written, pngCount, svgCount }, null, 2) + "\n"
    );
  } else {
    process.stdout.write(
      `${pc.green("✓")} Wrote ${written.length} classification badges to ${path.relative(process.cwd(), badgesDir)}\n`
    );
    process.stdout.write(
      `${pc.dim("  premium PNG (atlas):")}      ${pngCount}\n`
    );
    process.stdout.write(
      `${pc.dim("  generated SVG fallback:")}    ${svgCount}\n`
    );
  }
}

async function whyCommand(packageName: string, opts: GlobalOptions): Promise<void> {
  const common = await runCommon(opts);
  const graph = buildGraph(common.scanResult.packages, common.scanResult.edges);
  const rootPaths = common.scanResult.packages
    .filter((p) => p.isRoot || p.isWorkspace)
    .map((p) => p.path);
  // Strip version off a "name@version" target if supplied.
  const at = packageName.lastIndexOf("@");
  const isScoped = packageName.startsWith("@");
  let name = packageName;
  let version: string | undefined;
  if (at > (isScoped ? 0 : -1)) {
    name = packageName.slice(0, at);
    const candidate = packageName.slice(at + 1);
    if (candidate.length > 0) version = candidate;
  }

  const result = explainWhy(graph, rootPaths, name, { version, maxPathsPerMatch: 5 });

  if (opts.json) {
    process.stdout.write(
      JSON.stringify({ name, version, matches: result.matches, paths: result.paths }, null, 2) +
        "\n"
    );
    return;
  }

  if (result.matches.length === 0) {
    process.stdout.write(
      pc.yellow(`No package named "${name}"${version ? `@${version}` : ""} found in the tree.\n`)
    );
    process.exitCode = 1;
    return;
  }
  process.stdout.write(
    pc.bold(`Why is ${name}${version ? `@${version}` : ""} in your tree?\n\n`)
  );
  if (result.paths.length === 0) {
    process.stdout.write(
      pc.yellow("Found matching packages but could not trace a path to a root. Treat as a probable workspace-link.\n")
    );
  } else {
    for (const p of result.paths) {
      const line = p.map((step) => `${pc.cyan(step.name)}@${pc.dim(step.version)}`).join(pc.dim(" → "));
      process.stdout.write(`  ${line}\n`);
    }
  }
  process.stdout.write("\n");
  process.stdout.write(pc.dim(`Found ${result.matches.length} install location(s).\n`));
}

async function doctorCommand(opts: GlobalOptions): Promise<void> {
  const cwd = resolveCwd(opts.cwd);
  const checks: Array<{ name: string; ok: boolean; detail: string }> = [];

  checks.push({
    name: "Working directory exists",
    ok: await pathExists(cwd),
    detail: cwd,
  });

  checks.push({
    name: "Node.js runtime >= 18",
    ok: Number(process.versions.node.split(".")[0]) >= 18,
    detail: `node ${process.versions.node}`,
  });

  const detections = await detectEcosystems(cwd);
  const hasEcosystem = detections.length > 0;
  checks.push({
    name: "Dependency manifest detected",
    ok: hasEcosystem,
    detail: hasEcosystem
      ? detections.map((d) => d.displayName).join(", ")
      : "no package.json, pyproject.toml, Cargo.toml, or go.mod found",
  });

  for (const det of detections) {
    const tier = supportLevel(det.id);
    const lockHint = det.files.some((f) => f.includes("lock") || f.endsWith(".sum"))
      ? "lockfile present"
      : "manifest only";
    checks.push({
      name: `${det.displayName} (${tier})`,
      ok: tier === "full" ? det.confidence === "high" : true,
      detail: `${det.confidence} confidence · ${lockHint} · [${det.files.join(", ")}]`,
    });
    if (det.additionalRoots.length > 0) {
      checks.push({
        name: `  └ monorepo sub-roots`,
        ok: true,
        detail: det.additionalRoots.join(", "),
      });
    }
  }

  const yarn = await statSafe(path.join(cwd, "yarn.lock"));
  if (yarn && !yarn.isDir) {
    checks.push({
      name: "yarn.lock (not fully supported)",
      ok: false,
      detail: "detected — use npm/pnpm lockfile or pass --ecosystem js for manifest-only",
    });
  }

  const allOk = checks.every((c) => c.ok);

  if (opts.json) {
    process.stdout.write(
      JSON.stringify(
        {
          ok: allOk,
          cwd,
          checks,
          ecosystems: detections.map((d) => ({
            id: d.id,
            displayName: d.displayName,
            confidence: d.confidence,
            support: supportLevel(d.id),
            files: d.files,
            additionalRoots: d.additionalRoots,
          })),
          platform: process.platform,
        },
        null,
        2
      ) + "\n"
    );
    process.exitCode = allOk ? 0 : 1;
    return;
  }

  process.stdout.write(pc.bold("Depocalypse Doctor\n"));
  process.stdout.write(pc.dim("Dependency horror visualizer — multi-ecosystem probe\n\n"));
  for (const c of checks) {
    const mark = c.ok ? pc.green("✓") : pc.red("✗");
    process.stdout.write(`  ${mark} ${c.name.padEnd(42)} ${pc.dim(c.detail)}\n`);
  }
  process.stdout.write("\n");
  process.stdout.write(pc.bold("Support matrix\n"));
  process.stdout.write(`  ${pc.green("Full")}           JavaScript/TypeScript (npm package-lock)\n`);
  process.stdout.write(`  ${pc.yellow("Experimental")} Python, Rust, Go\n`);
  process.stdout.write("\n");
  process.stdout.write(
    allOk
      ? pc.green("All checks passed. The void is ready.\n")
      : pc.yellow("Some checks failed. Depocalypse may still work, but results will be limited.\n")
  );
  process.exitCode = allOk ? 0 : 1;
}

export function buildProgram(): Command {
  const program = new Command();
  program
    .name("depocalypse")
    .description(
      "A comedic but useful dependency horror visualizer. Scan dependency trees across JavaScript, Python, Rust, Go, and more."
    )
    .version("0.1.0")
    .showHelpAfterError();

  // Global options live on the root command so `depocalypse --cwd ./app scan`
  // and `depocalypse scan --cwd ./app` both work.
  applyCommonOptions(program);

  program
    .command("scan")
    .description("scan the dependency tree and print the terminal horror report")
    .option("--all", "scan every detected ecosystem (multi-language repos)", false)
    .action(async function scanAction(this: Command) {
      const opts = this.optsWithGlobals() as GlobalOptions;
      const local = this.opts() as { all?: boolean };
      await scanCommand({ ...opts, all: local.all });
    });

  program
    .command("report")
    .description("generate the standalone HTML horror report")
    .action(async function reportAction(this: Command) {
      await reportCommand(this.optsWithGlobals() as GlobalOptions);
    });

  program
    .command("badge")
    .description(
      "generate the README badge. Prefers the premium atlas PNG when available; falls back to the generated SVG."
    )
    .option("--poster", "write the 1200×300 collector poster instead of the README badge", false)
    .option("--svg", "force the generated SVG (skip the atlas PNG even when available)", false)
    .option("--png", "require the atlas PNG (error if no atlas entry exists for this score)", false)
    .action(async function badgeAction(this: Command) {
      const opts = this.optsWithGlobals() as GlobalOptions;
      const local = this.opts() as { poster?: boolean; svg?: boolean; png?: boolean };
      await badgeCommand({ ...opts, poster: local.poster, svg: local.svg, png: local.png });
    });

  program
    .command("badges")
    .description("generate collectible badges (README + poster + achievements)")
    .option("--gallery", "also write the full badge canon + gallery.html", false)
    .option("--list", "list every possible achievement and whether it was earned", false)
    .option(
      "--readme",
      "print markdown snippets using the primary README badge (PNG if available, else SVG)",
      false
    )
    .option(
      "--all-classifications",
      "write a README badge for every classification 0..100 + Beyond Repair (PNG for hero scores, SVG fallback for the rest)",
      false
    )
    .option("--include-locked", "also write polished SVGs for unearned achievements", false)
    .action(async function badgesAction(this: Command) {
      const opts = this.optsWithGlobals() as GlobalOptions;
      const local = this.opts() as {
        gallery?: boolean;
        list?: boolean;
        readme?: boolean;
        allClassifications?: boolean;
        includeLocked?: boolean;
      };
      await badgesCommand({
        ...opts,
        gallery: local.gallery,
        list: local.list,
        readme: local.readme,
        allClassifications: local.allClassifications,
        includeLocked: local.includeLocked,
      });
    });

  program
    .command("why <package>")
    .description("explain why a package exists in the dependency tree")
    .action(async function whyAction(this: Command, pkgName: string) {
      await whyCommand(pkgName, this.optsWithGlobals() as GlobalOptions);
    });

  program
    .command("doctor")
    .description("show detected ecosystems, support level, and environment checks")
    .action(async function doctorAction(this: Command) {
      await doctorCommand(this.optsWithGlobals() as GlobalOptions);
    });

  // Default action: when no subcommand was passed, run the full default
  // experience (scan + report + badges). Commander only fires this when
  // no subcommand matched.
  program.action(async function defaultAction(this: Command) {
    const name = this.args[0];
    if (name) {
      throw new Error(`Unknown command "${name}". Run depocalypse --help for usage.`);
    }
    await defaultCommand(this.optsWithGlobals() as GlobalOptions);
  });

  return program;
}

async function main(): Promise<void> {
  const program = buildProgram();
  try {
    await program.parseAsync(process.argv);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(pc.red(`\nDepocalypse error: ${message}\n`));
    process.exitCode = 1;
  }
}

// Only auto-run when this module is executed directly as the CLI. When
// imported (e.g. from tests calling `buildProgram()`), do NOT trigger a
// phantom scan against the importer's process.argv.
const invokedDirectly =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv.length > 1 &&
  /(?:^|[\\/])(?:depocalypse|cli\.(?:m|c)?js)$/i.test(process.argv[1] ?? "");
if (invokedDirectly) {
  void main();
}
