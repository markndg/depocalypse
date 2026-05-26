import pc from "picocolors";
import type { Chastisement, HorrorScore, ScanResult } from "../types.js";
import { formatBytes } from "../utils/size.js";
import type { AchievementBadge } from "../badges/achievements.js";
import { computeAchievements } from "../badges/achievements.js";
import { ACHIEVEMENT_RULES, type NearMiss } from "../badges/achievementRules.js";
import { computeCursedChain } from "../analysis/cursedChain.js";
import { computeBlastRadius } from "../analysis/blastRadius.js";
import { inferArchetype } from "../analysis/archetype.js";

export interface TerminalRenderOptions {
  /** Override stdout column width. Defaults to process.stdout.columns or 80. */
  width?: number;
  /** Suppress emoji & color (for plain logs). */
  plain?: boolean;
  /**
   * Pre-computed achievements for the scan. When omitted the renderer
   * computes them itself; passing in lets callers reuse the same
   * results that were written to disk.
   */
  achievements?: AchievementBadge[];
}

const DIV = "─";

/**
 * Render the terminal horror report as a string. Pure: no I/O, easy to test.
 */
export function renderTerminalReport(
  result: ScanResult,
  score: HorrorScore,
  chast: Chastisement,
  options: TerminalRenderOptions = {}
): string {
  const width = Math.max(60, Math.min(options.width ?? process.stdout.columns ?? 88, 110));
  const plain = options.plain ?? !process.stdout.isTTY;
  const c = makeColorizer(plain);
  const lines: string[] = [];

  lines.push("");
  lines.push(c.title(titleBanner(width)));
  lines.push("");
  lines.push(
    `  ${c.label("Project")}        ${c.value(`${result.rootName ?? "(unknown)"}@${result.rootVersion ?? "0.0.0"}`)}`
  );
  lines.push(
    `  ${c.label("Working dir")}    ${c.value(result.cwd)}`
  );
  lines.push(
    `  ${c.label("Ecosystem")}      ${c.value(
      `${result.ecosystemDisplayName} ${confidenceTag(c, result.confidence)}`
    )}`
  );
  lines.push(
    `  ${c.label("Tool")}           ${c.value(
      result.packageManager === "unknown"
        ? "unknown (no lockfile detected)"
        : `${result.packageManager}${
            result.lockfileVersion !== undefined ? ` (lockfile v${result.lockfileVersion})` : ""
          }`
    )}`
  );
  if (result.lockfileName) {
    lines.push(
      `  ${c.label("Lockfile")}       ${c.value(
        `${result.lockfileName} (${formatBytes(result.summary.lockfileSize)})`
      )}`
    );
  }
  lines.push(
    `  ${c.label("Generated")}      ${c.value(result.generatedAt)}`
  );

  // Detected ecosystems (monorepo / multi-language repos).
  if (result.detectedEcosystems.length > 1) {
    lines.push("");
    lines.push(c.label("  Detected ecosystems:"));
    for (const det of result.detectedEcosystems) {
      const mark = det.id === result.ecosystem ? c.accent("▸") : c.muted("·");
      const extras = det.additionalRoots.length
        ? c.muted(` (+${det.additionalRoots.length} sub-root${det.additionalRoots.length === 1 ? "" : "s"})`)
        : "";
      lines.push(
        `    ${mark} ${c.value(det.displayName)} ${confidenceTag(c, det.confidence)} ${c.muted(`[${det.files.join(", ")}]`)}${extras}`
      );
    }
  }

  // Supported features panel.
  const featLines = supportedFeatureLines(result.supportedFeatures);
  if (featLines.length > 0) {
    lines.push("");
    lines.push(c.label("  Supported features:"));
    lines.push(`    ${c.value(featLines.join(", "))}`);
  }
  if (result.missingSignals.length > 0) {
    lines.push(c.label("  Missing signals:"));
    for (const sig of result.missingSignals) {
      lines.push(`    ${c.muted("·")} ${c.muted(sig)}`);
    }
  }

  // Warnings.
  if (result.warnings.length > 0) {
    lines.push("");
    lines.push(c.warn("  Warnings:"));
    for (const w of result.warnings) {
      lines.push(c.warn(`    - ${w}`));
    }
  }

  lines.push("");
  lines.push(section(c, "FEATURE PRESENTATION", width));
  // Cinematic title card.
  lines.push("");
  const titleLine = `${score.classification.emoji}  ${score.classification.title.toUpperCase()}`;
  lines.push(centred(width, c.classification(titleLine)));
  lines.push(centred(width, c.muted(`— ${score.classification.description} —`)));
  if (score.classification.score > 100) {
    lines.push(centred(width, c.warn("(unclassified — raw score exceeds 100)")));
  }
  lines.push("");
  const scoreText = `  ${c.bigScore(`${score.total}/100`)}   ${c.muted(
    `(raw ${score.rawTotal.toFixed(1)}, lower is better)`
  )}`;
  lines.push(scoreText);
  lines.push("");
  lines.push(`  ${renderGauge(score.total, c, Math.min(width - 6, 50))}`);
  lines.push("");
  lines.push(`  ${c.muted(`Threshold: ${score.threshold}. ${score.passed ? "PASS" : "FAIL (--strict)"}`)}`);
  lines.push(`  ${c.muted(`Score confidence: ${score.confidence.toUpperCase()}${score.floorApplied ? " — floor applied (Cornetto reserved for full-confidence scans)" : ""}`)}`);
  if (plain) {
    lines.push("");
    lines.push(`  ${chast.headline}`);
  }

  // Collectible Classification section.
  lines.push("");
  lines.push(section(c, "COLLECTIBLE CLASSIFICATION", width));
  lines.push(
    `  ${c.label("Current".padEnd(14))} ${c.bigScore(String(score.total).padStart(3))} — ${c.classification(score.classification.title)} ${c.muted(`[${score.classification.rarity}]`)}`
  );
  lines.push(`  ${c.muted(`"${score.classification.description}"`)}`);
  if (score.nextBetter) {
    lines.push(
      `  ${c.label("Next better".padEnd(14))} ${c.value(String(score.nextBetter.score).padStart(3))} — ${c.value(score.nextBetter.title)}`
    );
  } else {
    lines.push(`  ${c.label("Next better".padEnd(14))} ${c.muted("— (already at the gold standard)")}`);
  }
  if (score.nextWorse) {
    lines.push(
      `  ${c.label("Next worse".padEnd(14))} ${c.value(String(score.nextWorse.score).padStart(3))} — ${c.value(score.nextWorse.title)}`
    );
  } else {
    lines.push(`  ${c.label("Next worse".padEnd(14))} ${c.muted("— (you have run out of public table)")}`);
  }
  if (score.isPerfectCornetto) {
    lines.push(`  ${c.label("Distance to Cornetto".padEnd(20))} ${c.classification("0 — achieved")}`);
  } else {
    lines.push(
      `  ${c.label("Distance to Cornetto".padEnd(20))} ${c.danger(`${score.distanceToCornetto} point${score.distanceToCornetto === 1 ? "" : "s"} of regret`)}`
    );
  }
  lines.push(`  ${c.muted("Every dependency removed is one step closer to the Cornetto.")}`);

  // Survival stats — VHS-rental-card vibe.
  if (chast.survivalStats.length > 0) {
    lines.push("");
    lines.push(section(c, "ON THE BACK OF THE BOX", width));
    for (const stat of chast.survivalStats) {
      lines.push(`  ${c.label(stat.label.padEnd(34))} ${c.value(stat.value)}`);
    }
  }

  lines.push("");
  lines.push(section(c, "KEY METRICS", width));
  const s = result.summary;
  const metricRows: Array<[string, string]> = [
    ["Direct dependencies", String(s.directCount)],
    ["Dev dependencies", String(s.devCount)],
    ["Optional dependencies", String(s.optionalCount)],
    ["Peer dependencies", String(s.peerCount)],
    ["Transitive packages", String(s.transitiveCount)],
    ["Total unique packages", String(s.totalUniquePackages)],
    ["Maximum depth", String(s.maxDepth)],
    ["Duplicate package groups", String(s.duplicates.length)],
    ["Install scripts", String(s.installScriptPackages.length)],
    [
      "Git / tarball / file deps",
      `${s.gitSourcePackages.length} git, ${s.tarballSourcePackages.length} tarball, ${s.fileSourcePackages.length} file`,
    ],
    [
      "Install dir size",
      s.nodeModulesSize !== undefined ? formatBytes(s.nodeModulesSize) : "(not measured)",
    ],
    ["Lockfile size", formatBytes(s.lockfileSize)],
  ];
  for (const [k, v] of metricRows) {
    lines.push(`  ${c.label(k.padEnd(28))} ${c.value(v)}`);
  }

  lines.push("");
  lines.push(section(c, "SCORE FACTORS", width));
  for (const f of score.factors) {
    const label = f.label.padEnd(36).slice(0, 36);
    const valueStr = `${f.contribution.toFixed(1)}/${f.weight}`.padStart(8);
    const bar = renderMiniBar(f.contribution, f.weight, c, 20);
    lines.push(`  ${c.label(label)} ${c.muted(valueStr)}  ${bar}`);
    if (f.detail) lines.push(`    ${c.muted(`└─ ${f.detail}`)}`);
  }

  // ── Archetype / cursed chain / blast radius / achievements ──────────
  const archetype = inferArchetype(result, score);
  lines.push("");
  lines.push(section(c, "DEPENDENCY ARCHETYPE", width));
  lines.push(`  ${c.danger("✦")} ${c.value(archetype.title)}`);
  lines.push(`    ${c.muted(archetype.reason)}`);
  lines.push(`    ${c.label("Survival advice:")} ${c.value(archetype.advice)}`);

  const cursed = computeCursedChain(result);
  if (cursed && cursed.steps.length > 1) {
    lines.push("");
    lines.push(section(c, "MOST CURSED DEPENDENCY CHAIN", width));
    const trail = cursed.steps
      .map((step) =>
        step.marks.length > 0
          ? `${c.danger(`${step.name}@${step.version}`)}${c.muted(`[${step.marks.join(",")}]`)}`
          : c.value(`${step.name}@${step.version}`)
      )
      .join(c.muted(" → "));
    lines.push(`  ${trail}`);
    lines.push(`  ${c.muted(`Weight: ${cursed.weight} · ${cursed.comment}`)}`);
  }

  const blast = computeBlastRadius(result);
  if (blast.length > 0) {
    lines.push("");
    lines.push(section(c, "SINGLE PACKAGE BLAST RADIUS", width));
    for (const b of blast) {
      const headline = `  ${c.danger("◌")} ${c.value(`${b.name}@${b.version}`)}`;
      lines.push(headline);
      const fact = `Removing ${b.name} would eliminate ${b.exclusiveTransitives} package${b.exclusiveTransitives === 1 ? "" : "s"}, ${b.exclusiveDuplicateGroups} duplicate group${b.exclusiveDuplicateGroups === 1 ? "" : "s"}, and ${b.exclusiveInstallScripts} install script${b.exclusiveInstallScripts === 1 ? "" : "s"} (~${b.approxScoreContribution} pts).`;
      lines.push(`    ${c.muted(fact)}`);
    }
  }

  const achievements =
    options.achievements ?? computeAchievements(result, score);
  const earned = achievements.filter((a) => a.earned);
  if (achievements.length > 0) {
    lines.push("");
    lines.push(section(c, "COLLECTIBLE BADGES EARNED", width));
    lines.push(
      `  ${c.label("Classification")}  ${c.value(`${String(score.classification.score).padStart(3, "0")} · ${score.classification.title}`)} ${c.muted(`(${score.classification.rarity})`)}`
    );
    if (earned.length === 0) {
      lines.push(`  ${c.muted("No achievements earned in this scan.")}`);
    } else {
      for (const a of earned) {
        lines.push(
          `  ${c.danger(a.emoji)} ${c.value(a.title)} ${c.muted(`[${a.rarity}]`)}`
        );
        lines.push(`    ${c.muted(a.reason)}`);
        lines.push(
          `    ${c.muted(`![${a.title}](depocalypse-report/badges/achievement-${a.id}.svg)`)}`
        );
      }
    }
    // Near-misses: the three closest unearned achievements with concrete progress.
    const nearMisses: Array<{ a: AchievementBadge; miss: NearMiss }> = [];
    for (const a of achievements) {
      if (a.earned) continue;
      const rule = ACHIEVEMENT_RULES.find((r) => r.id === a.id);
      const miss = rule?.nearMiss?.(result, score);
      if (miss && miss.distance > 0) nearMisses.push({ a, miss });
    }
    nearMisses.sort((x, y) => x.miss.distance - y.miss.distance || x.a.id.localeCompare(y.a.id));
    const topMisses = nearMisses.slice(0, 3);
    if (topMisses.length > 0) {
      lines.push(`  ${c.label("Near misses (3 closest)")}`);
      for (const { a, miss } of topMisses) {
        lines.push(`  ${c.danger("…")} ${c.value(a.title)} ${c.muted(`[${a.rarity}]`)}`);
        lines.push(`    ${c.muted(`Current: ${miss.current}`)}`);
        lines.push(`    ${c.muted(`Requires: ${miss.requirement}`)}`);
        lines.push(`    ${c.muted(`How to earn: ${miss.howTo}`)}`);
      }
    }
    const locked = achievements.length - earned.length - topMisses.length;
    if (locked > 0) {
      lines.push(
        `  ${c.muted(`${locked} more achievement${locked === 1 ? "" : "s"} locked — run \`depocalypse badges --list\` to inspect.`)}`
      );
    }
  }

  if (s.heaviestBranches.length > 0) {
    lines.push("");
    lines.push(section(c, "HEAVIEST BRANCHES", width));
    for (const b of s.heaviestBranches.slice(0, 8)) {
      lines.push(
        `  ${c.danger("•")} ${c.value(`${b.rootDependency}@${b.rootVersion}`)} ${c.muted(`→ ${b.size} transitive`)}`
      );
      if (b.topPackages.length > 0) {
        lines.push(`    ${c.muted(b.topPackages.slice(0, 6).join(", "))}`);
      }
    }
  }

  if (s.duplicates.length > 0) {
    lines.push("");
    lines.push(section(c, "DUPLICATE PACKAGES", width));
    for (const d of s.duplicates.slice(0, 10)) {
      lines.push(
        `  ${c.danger("×")} ${c.value(d.name)} ${c.muted(`(${d.count} versions: ${d.versions.join(", ")})`)}`
      );
    }
    if (s.duplicates.length > 10) {
      lines.push(`  ${c.muted(`… ${s.duplicates.length - 10} more`)}`);
    }
  }

  if (s.installScriptPackages.length > 0) {
    lines.push("");
    lines.push(section(c, "INSTALL SCRIPTS", width));
    for (const p of s.installScriptPackages.slice(0, 10)) {
      lines.push(`  ${c.danger("!")} ${c.value(`${p.name}@${p.version}`)}`);
    }
    if (s.installScriptPackages.length > 10) {
      lines.push(`  ${c.muted(`… ${s.installScriptPackages.length - 10} more`)}`);
    }
  }

  if (s.gitSourcePackages.length + s.tarballSourcePackages.length + s.fileSourcePackages.length > 0) {
    lines.push("");
    lines.push(section(c, "EXOTIC SOURCES", width));
    for (const p of s.gitSourcePackages) {
      lines.push(`  ${c.danger("git")}     ${c.value(`${p.name}@${p.version}`)}`);
    }
    for (const p of s.tarballSourcePackages) {
      lines.push(`  ${c.danger("tarball")} ${c.value(`${p.name}@${p.version}`)}`);
    }
    for (const p of s.fileSourcePackages) {
      lines.push(`  ${c.danger("file")}    ${c.value(`${p.name}@${p.version}`)}`);
    }
  }

  if (s.suspiciousPackages.length > 0) {
    lines.push("");
    lines.push(section(c, "SUSPICIOUS NAMES", width));
    for (const p of s.suspiciousPackages.slice(0, 10)) {
      lines.push(
        `  ${c.danger("?")} ${c.value(`${p.name}@${p.version}`)} ${c.muted(`— ${p.reasons.join("; ")}`)}`
      );
    }
  }

  if (s.tersePackages.length > 0) {
    lines.push("");
    lines.push(section(c, "ODDLY TERSE NAMES", width));
    lines.push(`  ${c.muted("Informational only — short names are not scored as suspicious.")}`);
    const summary = s.tersePackages
      .slice(0, 12)
      .map((p) => `${p.name}@${p.version}`)
      .join(", ");
    lines.push(`  ${c.value(summary)}${s.tersePackages.length > 12 ? c.muted(` (+${s.tersePackages.length - 12} more)`) : ""}`);
  }

  if (s.staleHeuristic.length > 0) {
    lines.push("");
    lines.push(section(c, "DEPRECATED / RETIRED HEURISTIC", width));
    for (const p of s.staleHeuristic.slice(0, 10)) {
      lines.push(`  ${c.danger("☠")} ${c.value(`${p.name}@${p.version}`)}`);
    }
  }

  // License summary (top 6).
  const licenseEntries = Object.entries(s.licenseSummary).sort((a, b) => b[1] - a[1]);
  if (licenseEntries.length > 0) {
    lines.push("");
    lines.push(section(c, "LICENSE SUMMARY", width));
    for (const [lic, count] of licenseEntries.slice(0, 8)) {
      lines.push(`  ${c.label(lic.padEnd(18))} ${c.value(String(count))}`);
    }
    if (licenseEntries.length > 8) {
      lines.push(`  ${c.muted(`… ${licenseEntries.length - 8} more license groups`)}`);
    }
  }

  if (chast.prophecies.length > 0) {
    lines.push("");
    lines.push(section(c, "PROPHECIES & PORTENTS", width));
    for (const p of chast.prophecies) {
      lines.push(`  ${c.label(p.label)}`);
      lines.push(`    ${c.value(p.value)}`);
    }
  }

  lines.push("");
  lines.push(section(c, "DEVELOPER CHASTISEMENT", width));
  lines.push(`  ${c.headline(chast.headline)}`);
  for (const j of chast.jokes) {
    lines.push(`  ${c.danger("›")} ${c.value(j)}`);
  }

  if (chast.remediation.length > 0) {
    lines.push("");
    lines.push(section(c, "REMEDIATION", width));
    for (const r of chast.remediation) {
      lines.push(`  ${c.accent("→")} ${c.value(r)}`);
    }
  }

  lines.push("");
  lines.push(c.muted(divider(width, DIV)));
  lines.push("");
  return lines.join("\n");
}

function confidenceTag(
  c: ReturnType<typeof makeColorizer>,
  conf: "high" | "medium" | "low"
): string {
  const label = `[${conf} confidence]`;
  if (conf === "high") return c.accent(label);
  if (conf === "medium") return c.warn(label);
  return c.danger(label);
}

function supportedFeatureLines(feats: import("../ecosystems/types.js").SupportedFeatures): string[] {
  const map: Array<[boolean, string]> = [
    [feats.directDependencies, "direct deps"],
    [feats.devDependencies, "dev deps"],
    [feats.transitiveDependencies, "transitives"],
    [feats.dependencyGraph, "graph"],
    [feats.installScripts, "install scripts"],
    [feats.licenseInfo, "licenses"],
    [feats.exoticSources, "exotic sources"],
    [feats.duplicateDetection, "duplicates"],
    [feats.maxDepth, "max depth"],
    [feats.installDirSize, "install size"],
  ];
  return map.filter(([on]) => on).map(([, name]) => name);
}

function centred(width: number, content: string): string {
  // We can't easily measure string width including ANSI; estimate by stripping common escape sequences.
  const visible = content.replace(/\x1b\[[0-9;]*m/g, "");
  const pad = Math.max(0, Math.floor((width - visible.length) / 2));
  return `${" ".repeat(pad)}${content}`;
}

function titleBanner(width: number): string {
  const title = "  DEPOCALYPSE — DEPENDENCY HORROR SCAN  ";
  const padding = Math.max(0, width - title.length);
  const left = Math.floor(padding / 2);
  const right = padding - left;
  return `${" ".repeat(left)}${title}${" ".repeat(right)}`;
}

function section(c: ReturnType<typeof makeColorizer>, label: string, width: number): string {
  const wrapped = ` ${label} `;
  const remaining = Math.max(0, width - wrapped.length - 2);
  const left = "═".repeat(2);
  const right = "═".repeat(remaining);
  return c.section(`${left}${wrapped}${right}`);
}

function divider(width: number, char: string): string {
  return char.repeat(Math.max(0, width));
}

function renderGauge(score: number, c: ReturnType<typeof makeColorizer>, width: number): string {
  const filled = Math.round((Math.max(0, Math.min(100, score)) / 100) * width);
  const empty = width - filled;
  const gradient = c.gauge("█".repeat(filled));
  const blank = c.muted("░".repeat(empty));
  return `[${gradient}${blank}] ${c.label(`${score}%`)}`;
}

function renderMiniBar(
  value: number,
  weight: number,
  c: ReturnType<typeof makeColorizer>,
  width: number
): string {
  const ratio = weight === 0 ? 0 : Math.max(0, Math.min(1, value / weight));
  const filled = Math.round(ratio * width);
  return `${c.gauge("▓".repeat(filled))}${c.muted("░".repeat(width - filled))}`;
}

function makeColorizer(plain: boolean) {
  const id = (s: string) => s;
  if (plain) {
    return {
      title: id,
      label: id,
      value: id,
      muted: id,
      section: id,
      warn: id,
      danger: id,
      accent: id,
      bigScore: id,
      classification: id,
      headline: id,
      gauge: id,
    };
  }
  return {
    title: (s: string) => pc.bold(pc.red(s)),
    label: (s: string) => pc.dim(s),
    value: (s: string) => pc.white(s),
    muted: (s: string) => pc.dim(s),
    section: (s: string) => pc.bold(pc.magenta(s)),
    warn: (s: string) => pc.yellow(s),
    danger: (s: string) => pc.red(s),
    accent: (s: string) => pc.cyan(s),
    bigScore: (s: string) => pc.bold(pc.red(s)),
    classification: (s: string) => pc.bold(pc.yellow(s)),
    headline: (s: string) => pc.bold(pc.white(s)),
    gauge: (s: string) => pc.red(s),
  };
}
