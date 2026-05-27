import type { Chastisement, HorrorScore, MetricLine, ScanResult } from "../types.js";
import { formatBytes } from "../utils/size.js";

/**
 * Generate deterministic, dryly British chastisement from a scan.
 *
 * Tone: weary senior engineer, mildly judgemental pub conversation,
 * deadpan motoring-journalist sarcasm, suburban-British narration. No
 * randomness; identical scans produce identical text so CI stays stable.
 *
 * When `noFun` is true, all jokes are replaced with neutral, factual
 * descriptions of the same signals.
 */
export function chastise(
  result: ScanResult,
  score: HorrorScore,
  noFun: boolean
): Chastisement {
  const s = result.summary;
  const jokes: string[] = [];
  const remediation: string[] = [];
  const factual: string[] = [];

  // Hidden tier first.
  if (score.classification.score > 100) {
    jokes.push(
      "This system cannot be repaired using known methods. We are quietly impressed and very, very afraid."
    );
    factual.push(
      `Raw score ${score.rawTotal} exceeds the public classification table. Project is structurally remarkable.`
    );
  }

  // Cornetto tier: clean code praise.
  if (score.isPerfectCornetto) {
    jokes.push(
      "A perfect zero. Cornetto Clean. We did not believe this was possible. Pour yourself a Cornetto."
    );
    factual.push("Score is exactly 0. All risk signals clear.");
  } else if (score.isCornettoTier) {
    jokes.push(
      `Score ${score.total} — Cornetto tier. Very tidy. We are genuinely impressed and slightly suspicious.`
    );
    factual.push(`Score ${score.total} qualifies as Cornetto tier.`);
  }

  if (s.totalUniquePackages > 1500) {
    jokes.push(
      `You appear to have imported every JavaScript utility ever conceived. The total stands at ${s.totalUniquePackages}.`
    );
  } else if (s.totalUniquePackages > 800) {
    jokes.push(
      `${s.totalUniquePackages} packages. This node_modules folder qualifies as regional infrastructure.`
    );
  } else if (s.totalUniquePackages > 400) {
    jokes.push(
      `You installed one markdown parser and accidentally summoned ${s.totalUniquePackages} transitive dependencies.`
    );
  } else if (s.totalUniquePackages > 150) {
    jokes.push(
      `${s.totalUniquePackages} unique packages. Modest, by modern standards. Still alarming.`
    );
  } else if (s.totalUniquePackages > 0) {
    jokes.push(`${s.totalUniquePackages} unique packages. One might call that restraint.`);
  }
  factual.push(`Total unique packages: ${s.totalUniquePackages}.`);

  if (s.duplicates.length > 0) {
    const worst = s.duplicates[0]!;
    if (worst.count >= 8) {
      jokes.push(
        `You have ${worst.count} copies of ${worst.name}. At this point you're simply collecting them.`
      );
    } else if (worst.count >= 4) {
      jokes.push(
        `${worst.count} versions of ${worst.name} coexist peacefully in node_modules, like cousins at a difficult wedding.`
      );
    } else {
      jokes.push(
        `${s.duplicates.length} package${s.duplicates.length === 1 ? "" : "s"} installed at multiple versions. Tidy, this is not.`
      );
    }
    factual.push(
      `${s.duplicates.length} duplicate package${s.duplicates.length === 1 ? "" : "s"} detected.`
    );
    remediation.push("Run `npm dedupe` to flatten duplicates where possible.");
  }

  if (s.installScriptPackages.length > 0) {
    const exampleName = s.installScriptPackages[0]?.name ?? "something";
    if (s.installScriptPackages.length >= 10) {
      jokes.push(
        `${s.installScriptPackages.length} packages run install scripts. Each install is a small festival of unsupervised shell execution.`
      );
    } else if (s.installScriptPackages.length >= 3) {
      jokes.push(
        `${s.installScriptPackages.length} install scripts detected, including ${exampleName}. Always reassuring.`
      );
    } else {
      jokes.push(
        `An install script was detected (${exampleName}). That's always reassuring.`
      );
    }
    factual.push(`${s.installScriptPackages.length} package(s) execute install scripts.`);
    remediation.push("Audit install scripts and consider `npm install --ignore-scripts` in CI.");
  }

  const exotic =
    s.gitSourcePackages.length + s.tarballSourcePackages.length + s.fileSourcePackages.length;
  if (s.gitSourcePackages.length > 0) {
    const ex = s.gitSourcePackages[0]!;
    jokes.push(
      `${ex.name} is installed directly from Git. Somewhere in this tree is a package maintained by a man in a shed.`
    );
    factual.push(`${s.gitSourcePackages.length} package(s) installed from git URLs.`);
    remediation.push(
      "Pin git dependencies to commit SHAs, or replace them with published registry releases."
    );
  }
  if (s.tarballSourcePackages.length > 0) {
    jokes.push(
      `${s.tarballSourcePackages.length} package${s.tarballSourcePackages.length === 1 ? "" : "s"} from raw tarballs. Trust, as ever, falls into a void.`
    );
    factual.push(`${s.tarballSourcePackages.length} tarball-sourced package(s).`);
    remediation.push(
      "Consider publishing internal tarballs to a private npm registry for integrity guarantees."
    );
  }
  if (s.fileSourcePackages.length > 0) {
    factual.push(`${s.fileSourcePackages.length} file:/link: source package(s).`);
  }
  if (exotic === 0) {
    factual.push("All packages came from the registry.");
  }

  if (s.staleHeuristic.length > 0) {
    const hasLeftPad = s.staleHeuristic.some((p) => p.name === "left-pad");
    const hasRequest = s.staleHeuristic.some((p) => p.name === "request");
    if (hasLeftPad) {
      jokes.push("Left-pad appears to be involved. Naturally.");
    }
    if (hasRequest) {
      jokes.push(
        "request is still here. It has not seen human contact since the coalition government."
      );
    }
    if (!hasLeftPad && !hasRequest) {
      const ex = s.staleHeuristic[0]!;
      jokes.push(
        `${ex.name} appears in your tree. Several dependencies are deprecated. Much like British Rail.`
      );
    }
    factual.push(`${s.staleHeuristic.length} package(s) match deprecated-name heuristics.`);
    remediation.push(
      "Replace deprecated packages: e.g. `request` → `undici`/`node-fetch`/built-in `fetch`, `node-uuid` → `uuid`, `tslint` → `eslint`."
    );
  }

  if (s.suspiciousPackages.length > 0) {
    const typo = s.suspiciousPackages.find((p) =>
      p.reasons.some((r) => r.startsWith("name is one edit away"))
    );
    if (typo) {
      jokes.push(
        `"${typo.name}". That spelling is one keystroke from something popular. We are choosing to comment no further.`
      );
    } else {
      const ex = s.suspiciousPackages[0]!;
      jokes.push(
        `"${ex.name}" is in your tree. Possibly fine. Probably fine. One does wonder.`
      );
    }
    factual.push(`${s.suspiciousPackages.length} suspicious-name package(s) flagged.`);
    remediation.push(
      "Verify suspicious-named packages were intentionally installed; check the npm page for each."
    );
  }

  if (s.maxDepth >= 14) {
    jokes.push(
      `Your dependency chain now exceeds the Northern Line. Maximum depth: ${s.maxDepth}.`
    );
  } else if (s.maxDepth >= 10) {
    jokes.push(
      `Dependencies nested ${s.maxDepth} levels deep. Somewhere down there a package is reading by candlelight.`
    );
  } else if (s.maxDepth >= 6) {
    jokes.push(
      `Maximum depth ${s.maxDepth}. Not yet a concern. Watch this space.`
    );
  }
  if (s.maxDepth > 0) factual.push(`Maximum dependency depth: ${s.maxDepth}.`);

  if (s.nodeModulesSize !== undefined) {
    const mb = s.nodeModulesSize / (1024 * 1024);
    if (mb > 1500) {
      jokes.push(
        `node_modules is ${formatBytes(s.nodeModulesSize)}. This node_modules folder qualifies as regional infrastructure.`
      );
    } else if (mb > 500) {
      jokes.push(
        `node_modules weighs ${formatBytes(s.nodeModulesSize)}. Heavy. The SSD makes a noise it didn't used to make.`
      );
    } else if (mb > 200) {
      jokes.push(
        `node_modules is ${formatBytes(s.nodeModulesSize)}. Generously sized. Like a Wetherspoons.`
      );
    }
    factual.push(`node_modules size: ${formatBytes(s.nodeModulesSize)}.`);
  }

  if (s.unknownLicenseCount > 0) {
    if (s.unknownLicenseCount >= 50) {
      jokes.push(
        `${s.unknownLicenseCount} packages decline to state a licence. Your legal team is, in a word, restive.`
      );
    } else {
      jokes.push(
        `${s.unknownLicenseCount} package${s.unknownLicenseCount === 1 ? "" : "s"} with unknown licence. Hope is, as ever, not a compliance strategy.`
      );
    }
    factual.push(`${s.unknownLicenseCount} package(s) lack a declared license.`);
    remediation.push(
      "Run `npx license-checker` or use SBOM tooling to enumerate exact license obligations."
    );
  }

  if (jokes.length === 0) {
    jokes.push(
      "This tree is, on balance, fine. Either it is small, or you have shown unusual self-restraint. We remain suspicious."
    );
  }

  // Motivational coda — always last, deterministic.
  if (!score.isPerfectCornetto) {
    jokes.push("Every dependency removed is one step closer to the Cornetto.");
  }

  const survivalStats = buildSurvivalStats(result, score);
  const prophecies = buildProphecies(result, score);
  const headline = buildHeadline(score, noFun);

  return {
    headline,
    jokes: noFun ? factual : jokes,
    remediation,
    survivalStats,
    prophecies,
  };
}

function buildHeadline(score: HorrorScore, noFun: boolean): string {
  const cl = score.classification;
  if (noFun) {
    return `Depocalypse score ${score.total}/100 (${cl.title}).`;
  }
  return `${cl.emoji}  ${cl.title} — score ${score.total}/100. ${cl.description}`;
}

/**
 * Faux cinematic survival metadata. All values are deterministic functions
 * of the scan summary.
 */
function buildSurvivalStats(result: ScanResult, score: HorrorScore): MetricLine[] {
  const s = result.summary;
  const survival = Math.max(0, Math.min(100, 100 - score.total));
  const backupMaintainers = Math.max(1, Math.ceil(Math.log2(Math.max(2, s.totalUniquePackages)) - 4));
  const regret = estimateRegretWindow(score.total, s.totalUniquePackages);
  const audience = audienceLine(score);

  return [
    { label: "Certificate", value: `${score.classification.certificate} — ${certificateNote(score)}` },
    { label: "Survival probability", value: `${survival}%` },
    { label: "Time until npm install regret", value: regret },
    {
      label: "Recommended backup maintainers",
      value: `${backupMaintainers} ${backupMaintainers === 1 ? "person" : "people"}, ideally on different continents`,
    },
    { label: "Recommended audience", value: audience },
  ];
}

function certificateNote(score: HorrorScore): string {
  switch (score.classification.rarity) {
    case "legendary-clean":
      return "Approved by everyone, including the kettle.";
    case "clean":
      return "A modest tree. Tea remains available.";
    case "mild":
      return "Mildly unsettling. Suitable with biscuits.";
    case "unsettling":
      return "Cause for concern. Lights on.";
    case "grim":
      return "Things are getting worse.";
    case "cursed":
      return "Cursed code. Recommend a second opinion.";
    case "catastrophic":
      return score.classification.score > 100
        ? "Not classified for public distribution. Print room only."
        : "Catastrophic. There is no recovery plan.";
  }
}

function estimateRegretWindow(score: number, totalUnique: number): string {
  if (score >= 91) return "approximately seven seconds, give or take a sob";
  if (score >= 81) return "before the kettle boils";
  if (score >= 71) return "by Tuesday";
  if (score >= 61) return "next sprint, perhaps two";
  if (score >= 51) return "before the next release branch";
  if (score >= 41) return "a fortnight, at the outside";
  if (score >= 31) return "during the next dependency upgrade";
  if (score >= 21) {
    return totalUnique > 100 ? "the first time someone asks 'why is this here'" : "eventually";
  }
  if (score >= 11) return "you will, briefly, forget this exists";
  return "no regret detected. Suspiciously calm.";
}

function audienceLine(score: HorrorScore): string {
  if (score.classification.score > 100) return "Print room only. Do not screen.";
  if (score.total >= 81) return "Public information broadcast. Drawing curtains advised.";
  if (score.total >= 61) return "Late-night BBC Two. Discretion advised.";
  if (score.total >= 41) return "Channel 4 after the watershed.";
  if (score.total >= 21) return "BBC Four. Mildly alarming.";
  return "General release. Suitable with cup of tea.";
}

/**
 * Funny themed metadata sections — each deterministically derived from real
 * findings, never random. Returns one MetricLine per prophecy section.
 */
function buildProphecies(result: ScanResult, score: HorrorScore): MetricLine[] {
  const s = result.summary;
  const exotic =
    s.gitSourcePackages.length + s.tarballSourcePackages.length + s.fileSourcePackages.length;
  const lines: MetricLine[] = [];

  lines.push({
    label: "Architectural Regret Forecast",
    value: regretForecast(score.total, s.duplicates.length),
  });
  lines.push({
    label: "Supply Chain Séance",
    value: supplyChainSeance(exotic, s.installScriptPackages.length),
  });
  lines.push({
    label: "Dependency Necromancy Index",
    value: necromancyIndex(s.staleHeuristic.length, s.duplicates.length),
  });
  lines.push({
    label: "Likelihood of Junior Dev Panic",
    value: juniorPanic(score.total, s.maxDepth),
  });
  lines.push({
    label: "Probability somebody added this from Stack Overflow at 2am",
    value: stackOverflowOdds(s.suspiciousPackages.length, s.devCount, s.totalUniquePackages),
  });

  return lines;
}

function regretForecast(score: number, dupes: number): string {
  if (score >= 81) return "Total. Existential. Generational.";
  if (score >= 61) return `Sustained showers of regret with intermittent panic. ${dupes} duplicate fronts approaching.`;
  if (score >= 41) return "Patchy regret, clearing by Thursday. Bring a refactor.";
  if (score >= 21) return "Mostly fine. Local regret over isolated dependencies.";
  return "Calm and settled. Pack a jumper anyway.";
}

function supplyChainSeance(exotic: number, installScripts: number): string {
  if (exotic + installScripts === 0) return "Channel clear. Spirits at rest.";
  if (exotic >= 3 || installScripts >= 10) {
    return `${exotic} otherworldly sources, ${installScripts} install rituals. The board is moving on its own.`;
  }
  if (exotic > 0) {
    return `${exotic} non-registry source${exotic === 1 ? "" : "s"} detected. Faint knocking from the postinstall hook.`;
  }
  return `${installScripts} install script${installScripts === 1 ? "" : "s"}. We are not alone in the lifecycle.`;
}

function necromancyIndex(stale: number, dupes: number): string {
  const raw = stale * 3 + Math.min(dupes, 10);
  if (raw === 0) return "0/100 — no corpses reanimating today.";
  if (raw < 6) return `${Math.min(99, raw * 6)}/100 — a faint twitching from node_modules.`;
  if (raw < 12) return `${Math.min(99, raw * 6)}/100 — recognisable shambling. Best avoided.`;
  return `${Math.min(99, raw * 6)}/100 — the deprecated are voting.`;
}

function juniorPanic(score: number, depth: number): string {
  const base = score + depth * 2;
  if (base < 30) return "Low. They might even enjoy this.";
  if (base < 60) return "Moderate. Expect some doomscrolling of error stacks.";
  if (base < 90) return "Elevated. Tea will be required. Repeatedly.";
  return "Critical. Recommend you stand near them, supportively, saying nothing.";
}

function stackOverflowOdds(suspicious: number, devCount: number, total: number): string {
  const odds = Math.min(99, suspicious * 12 + Math.floor(devCount / 2) + Math.floor(total / 80));
  if (odds < 15) return `${odds}% — you appear to have read the docs.`;
  if (odds < 35) return `${odds}% — at least one snippet is suspected.`;
  if (odds < 65) return `${odds}% — several lines bear the unmistakable polish of an accepted answer.`;
  return `${odds}% — this codebase is, in places, a Stack Overflow folk archive.`;
}
