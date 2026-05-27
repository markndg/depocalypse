import type { HorrorScore, ScanResult } from "../types.js";
import type { VisualThemeId } from "./filmThemes.js";
import type { AchievementRarity } from "./achievements.js";

/**
 * Result of evaluating an unearned rule for "how close did you come?"
 *
 * `distance` is a positive number describing the gap to earning the
 * badge (smaller is closer). `current` and `requirement` are
 * human-readable snapshots of the relevant metric, and `howTo` is the
 * one-line action that would close the gap.
 */
export interface NearMiss {
  current: string;
  requirement: string;
  howTo: string;
  /** Positive numeric "how far away from earning" — lower = closer. */
  distance: number;
}

/**
 * Definition of an achievement rule.
 *
 * Each rule is a pure function of `(ScanResult, HorrorScore)`. If the
 * thresholds are met it returns a `{ reason, metrics }` describing
 * exactly why it fired — those values land in `triggerMetrics` so
 * users (and CI dashboards) can audit what the rule saw.
 *
 * Rules may also implement `nearMiss` to report how close an unearned
 * scan came to earning the badge. The report uses these to surface
 * the three closest near-misses.
 *
 * Rules must never claim something the scanner cannot prove.
 */
export interface AchievementRule {
  id: string;
  title: string;
  rarity: AchievementRarity;
  description: string;
  visualThemeId: VisualThemeId;
  emoji: string;
  evaluate(
    result: ScanResult,
    score: HorrorScore
  ): { reason: string; metrics: Record<string, unknown> } | null;
  /** Optional progress reporter for unearned rules. */
  nearMiss?(result: ScanResult, score: HorrorScore): NearMiss | null;
}

function pickWorstDup(r: ScanResult): { name: string; count: number; versions: string[] } | null {
  if (r.summary.duplicates.length === 0) return null;
  return r.summary.duplicates.reduce(
    (m, d) => (m === null || d.count > m.count ? d : m),
    null as ReturnType<typeof pickWorstDup>
  );
}

export const ACHIEVEMENT_RULES: AchievementRule[] = [
  // 1. Proper Little Project — small, clean, ≤ 25 packages, ≤ 30 score.
  {
    id: "proper-little-project",
    title: "Proper Little Project",
    rarity: "legendary",
    description: "Small. Tidy. Suspicious only because it is so quiet.",
    visualThemeId: "crt-terminal",
    emoji: "🍦",
    evaluate(r, s) {
      const total = r.summary.totalUniquePackages;
      const installs = r.summary.installScriptPackages.length;
      const exotic =
        r.summary.gitSourcePackages.length +
        r.summary.tarballSourcePackages.length +
        r.summary.fileSourcePackages.length;
      if (
        total <= 25 &&
        s.total <= 30 &&
        installs === 0 &&
        exotic === 0 &&
        r.summary.duplicates.length === 0
      ) {
        return {
          reason: `Only ${total} unique packages, no install scripts, no exotic sources, no duplicates.`,
          metrics: { totalUniquePackages: total, score: s.total, installs, exotic },
        };
      }
      return null;
    },
    nearMiss(r, s) {
      const total = r.summary.totalUniquePackages;
      const installs = r.summary.installScriptPackages.length;
      const exotic =
        r.summary.gitSourcePackages.length +
        r.summary.tarballSourcePackages.length +
        r.summary.fileSourcePackages.length;
      const dups = r.summary.duplicates.length;
      const overTotal = Math.max(0, total - 25);
      const overScore = Math.max(0, s.total - 30);
      const distance = overTotal + overScore + installs * 4 + exotic * 4 + dups * 4;
      if (distance === 0) return null;
      const blockers: string[] = [];
      if (overTotal > 0) blockers.push(`${overTotal} too many packages`);
      if (overScore > 0) blockers.push(`score ${s.total}, target ≤ 30`);
      if (installs > 0) blockers.push(`${installs} install scripts`);
      if (exotic > 0) blockers.push(`${exotic} exotic sources`);
      if (dups > 0) blockers.push(`${dups} duplicate groups`);
      return {
        current: `${total} pkgs, score ${s.total}, ${installs} scripts, ${exotic} exotic, ${dups} dups`,
        requirement: "≤ 25 pkgs, ≤ 30 score, 0 install scripts, 0 exotic, 0 duplicates",
        howTo: `Remove the offending dependencies: ${blockers.join("; ")}.`,
        distance,
      };
    },
  },

  // 2. Dependency Necromancer — 5+ deprecated/retired heuristic matches.
  {
    id: "dependency-necromancer",
    title: "Dependency Necromancer",
    rarity: "cursed",
    description: "Pulling old packages out of their npm graves.",
    visualThemeId: "folk-parchment",
    emoji: "🕯",
    evaluate(r) {
      const stale = r.summary.staleHeuristic.length;
      if (stale >= 5) {
        return {
          reason: `${stale} deprecated / retired packages found.`,
          metrics: { staleCount: stale, names: r.summary.staleHeuristic.map((s) => s.name) },
        };
      }
      return null;
    },
    nearMiss(r) {
      const stale = r.summary.staleHeuristic.length;
      const distance = Math.max(0, 5 - stale);
      if (distance === 0) return null;
      return {
        current: `${stale}/5 deprecated packages`,
        requirement: "≥ 5 deprecated packages",
        howTo: "Add (or fail to remove) more retired packages like request, left-pad, node-uuid, tslint.",
        distance,
      };
    },
  },

  // 3. National Infrastructure — 1500+ unique packages.
  {
    id: "national-infrastructure",
    title: "National Infrastructure",
    rarity: "cursed",
    description: "Critical to too many things. Cannot be safely turned off.",
    visualThemeId: "public-information",
    emoji: "🏛",
    evaluate(r) {
      const total = r.summary.totalUniquePackages;
      if (total >= 1500) {
        return {
          reason: `${total} unique packages installed; cannot be safely turned off.`,
          metrics: { totalUniquePackages: total },
        };
      }
      return null;
    },
    nearMiss(r) {
      const total = r.summary.totalUniquePackages;
      const distance = Math.max(0, 1500 - total);
      if (distance === 0) return null;
      return {
        current: `${total}/1500 packages`,
        requirement: "≥ 1500 unique packages",
        howTo: "Adopt another framework, perhaps two, possibly a state management library.",
        distance,
      };
    },
  },

  // 4. Video Nasty — score ≥ 81 (cursed tier).
  {
    id: "video-nasty",
    title: "Video Nasty",
    rarity: "illegal-after-watershed",
    description: "Banned in three regions. Watch only with the lights on.",
    visualThemeId: "vhs-rental-sticker",
    emoji: "📼",
    evaluate(_r, s) {
      if (s.total >= 81) {
        return {
          reason: `Horror score ${s.total} — comfortably in the cursed tier.`,
          metrics: { score: s.total, rarity: s.classification.rarity },
        };
      }
      return null;
    },
    nearMiss(_r, s) {
      const distance = Math.max(0, 81 - s.total);
      if (distance === 0) return null;
      return {
        current: `score ${s.total}/100`,
        requirement: "score ≥ 81",
        howTo: "Pile on the install scripts and duplicate packages until the score crosses 81.",
        distance,
      };
    },
  },

  // 5. Technical Sorcery — depth ≥ 12 levels.
  {
    id: "technical-sorcery",
    title: "Technical Sorcery",
    rarity: "rare",
    description: "Dependency tree deep enough to contain a small civilisation.",
    visualThemeId: "puzzle-box",
    emoji: "🔮",
    evaluate(r) {
      const depth = r.summary.maxDepth;
      if (depth >= 12) {
        return {
          reason: `Maximum dependency depth ${depth}.`,
          metrics: { maxDepth: depth },
        };
      }
      return null;
    },
    nearMiss(r) {
      const depth = r.summary.maxDepth;
      const distance = Math.max(0, 12 - depth);
      if (distance === 0) return null;
      return {
        current: `depth ${depth}/12`,
        requirement: "max dependency depth ≥ 12",
        howTo: "Add a transitive that adds a transitive that adds a transitive.",
        distance,
      };
    },
  },

  // 6. Downloaded From A Forum — 3+ git-source packages.
  {
    id: "downloaded-from-a-forum",
    title: "Downloaded From A Forum",
    rarity: "rare",
    description: "Found on a forum, copied across, installed without reading.",
    visualThemeId: "vhs-rental-sticker",
    emoji: "💾",
    evaluate(r) {
      const git = r.summary.gitSourcePackages.length;
      if (git >= 3) {
        return {
          reason: `${git} packages installed from a git URL.`,
          metrics: {
            gitSourceCount: git,
            packages: r.summary.gitSourcePackages.map((p) => p.name),
          },
        };
      }
      return null;
    },
    nearMiss(r) {
      const git = r.summary.gitSourcePackages.length;
      const distance = Math.max(0, 3 - git);
      if (distance === 0) return null;
      return {
        current: `${git}/3 git-sourced packages`,
        requirement: "≥ 3 packages installed from git URLs",
        howTo: "Replace another dependency with a git+ssh URL from somebody's fork.",
        distance,
      };
    },
  },

  // 7. Install Script Summoner — 10+ install-script packages.
  {
    id: "install-script-summoner",
    title: "Install Script Summoner",
    rarity: "cursed",
    description: "Ten or more packages run code during install. The household trembles.",
    visualThemeId: "infection-warning",
    emoji: "⚗",
    evaluate(r) {
      const scripts = r.summary.installScriptPackages.length;
      if (scripts >= 10) {
        return {
          reason: `${scripts} packages run scripts on install.`,
          metrics: { installScriptCount: scripts },
        };
      }
      return null;
    },
    nearMiss(r) {
      const scripts = r.summary.installScriptPackages.length;
      const distance = Math.max(0, 10 - scripts);
      if (distance === 0) return null;
      return {
        current: `${scripts}/10 install-script packages`,
        requirement: "≥ 10 packages that run code during install",
        howTo: "Install another native module with a preinstall, install, or postinstall script.",
        distance,
      };
    },
  },

  // 8. Northern Line — dependency depth ≥ 10. *Not* duplicates.
  {
    id: "northern-line",
    title: "Northern Line",
    rarity: "uncommon",
    description: "An impressively long line. Eventually it loops back on itself.",
    visualThemeId: "industrial-failure-plate",
    emoji: "🚇",
    evaluate(r) {
      const depth = r.summary.maxDepth;
      if (depth >= 10) {
        return {
          reason: `Maximum dependency depth ${depth} — long enough to need its own service.`,
          metrics: { maxDepth: depth },
        };
      }
      return null;
    },
    nearMiss(r) {
      const depth = r.summary.maxDepth;
      const distance = Math.max(0, 10 - depth);
      if (distance === 0) return null;
      return {
        current: `depth ${depth}/10`,
        requirement: "max dependency depth ≥ 10",
        howTo: "One more deeply nested transitive will get you there.",
        distance,
      };
    },
  },

  // 9. StackOverflow Folk Archive — score 41..65 (the cursed-village sweet spot).
  {
    id: "stackoverflow-folk-archive",
    title: "StackOverflow Folk Archive",
    rarity: "uncommon",
    description: "Built from answers, rituals, and one accepted comment from 2014.",
    visualThemeId: "folk-parchment",
    emoji: "📜",
    evaluate(r, s) {
      const unknownLic = r.summary.unknownLicenseCount;
      if (s.total >= 41 && s.total <= 65 && unknownLic >= 20) {
        return {
          reason: `Folk-horror score ${s.total} with ${unknownLic} unknown-licence packages.`,
          metrics: { score: s.total, unknownLicenseCount: unknownLic },
        };
      }
      return null;
    },
    nearMiss(r, s) {
      const unknownLic = r.summary.unknownLicenseCount;
      const inBand = s.total >= 41 && s.total <= 65;
      const licDistance = Math.max(0, 20 - unknownLic);
      const scoreDistance = inBand
        ? 0
        : s.total < 41
        ? 41 - s.total
        : s.total - 65;
      const distance = licDistance + scoreDistance;
      if (distance === 0) return null;
      return {
        current: `score ${s.total}, ${unknownLic} unknown licences`,
        requirement: "score 41–65 AND ≥ 20 unknown licences",
        howTo: "Land between crimson-gothic and folk-horror, with at least 20 unlicensed packages.",
        distance,
      };
    },
  },

  // 10. Left Pad Memorial Edition — any literal "left-pad" or "leftpad" in deps.
  {
    id: "left-pad-memorial-edition",
    title: "Left Pad Memorial Edition",
    rarity: "legendary",
    description: "Includes left-pad. In this household? In 2026?",
    visualThemeId: "battered-tape-spine",
    emoji: "🪦",
    evaluate(r) {
      const names = new Set(r.packages.map((p) => p.name.toLowerCase()));
      if (names.has("left-pad") || names.has("leftpad")) {
        return {
          reason: "left-pad is present in the dependency tree.",
          metrics: { hasLeftPad: true },
        };
      }
      return null;
    },
  },

  // 11. VHS Rental — pnpm lockfile + project size ≤ 500 packages.
  {
    id: "vhs-rental",
    title: "VHS Rental",
    rarity: "common",
    description: "Convenient, regional, slightly grainy. Please rewind before returning.",
    visualThemeId: "vhs-rental-sticker",
    emoji: "📼",
    evaluate(r) {
      if (r.packageManager === "pnpm" && r.summary.totalUniquePackages <= 500) {
        return {
          reason: `pnpm project with ${r.summary.totalUniquePackages} packages.`,
          metrics: { packageManager: r.packageManager, total: r.summary.totalUniquePackages },
        };
      }
      return null;
    },
  },

  // 12. Critical Pub Discussion — 10+ duplicate package groups.
  {
    id: "critical-pub-discussion",
    title: "Critical Pub Discussion",
    rarity: "uncommon",
    description: "Multiple groups, multiple versions, nobody can hear themselves think.",
    visualThemeId: "pub-sign-neon",
    emoji: "🍺",
    evaluate(r) {
      const groups = r.summary.duplicates.length;
      if (groups >= 10) {
        return {
          reason: `${groups} packages installed at multiple versions simultaneously.`,
          metrics: { duplicateGroups: groups },
        };
      }
      return null;
    },
    nearMiss(r) {
      const groups = r.summary.duplicates.length;
      const distance = Math.max(0, 10 - groups);
      if (distance === 0) return null;
      return {
        current: `${groups}/10 duplicate groups`,
        requirement: "≥ 10 packages installed at multiple versions",
        howTo: "Run `npm dedupe` — backwards. Or add another conflicting peer dep.",
        distance,
      };
    },
  },

  // 13. Cursed But Efficient — score ≤ 25 with maxDepth ≥ 8.
  {
    id: "cursed-but-efficient",
    title: "Cursed But Efficient",
    rarity: "rare",
    description: "Deep tree. Few packages. The maths is suspiciously fine.",
    visualThemeId: "cave-map",
    emoji: "🕯",
    evaluate(r, s) {
      if (s.total <= 25 && r.summary.maxDepth >= 8) {
        return {
          reason: `Score ${s.total} despite depth ${r.summary.maxDepth}.`,
          metrics: { score: s.total, maxDepth: r.summary.maxDepth },
        };
      }
      return null;
    },
    nearMiss(r, s) {
      const overScore = Math.max(0, s.total - 25);
      const underDepth = Math.max(0, 8 - r.summary.maxDepth);
      const distance = overScore + underDepth;
      if (distance === 0) return null;
      return {
        current: `score ${s.total}, depth ${r.summary.maxDepth}`,
        requirement: "score ≤ 25 AND depth ≥ 8",
        howTo: "Keep the score low but pull in one library that ships its own ecosystem.",
        distance,
      };
    },
  },

  // 14. Corporate Séance — 30+ unknown-licence packages.
  {
    id: "corporate-seance",
    title: "Corporate Séance",
    rarity: "rare",
    description: "Licences? In this economy? Speak to the void instead.",
    visualThemeId: "crimson-poster",
    emoji: "🕴",
    evaluate(r) {
      const unknown = r.summary.unknownLicenseCount;
      if (unknown >= 30) {
        return {
          reason: `${unknown} packages declare no licence.`,
          metrics: { unknownLicenseCount: unknown },
        };
      }
      return null;
    },
    nearMiss(r) {
      const unknown = r.summary.unknownLicenseCount;
      const distance = Math.max(0, 30 - unknown);
      if (distance === 0) return null;
      return {
        current: `${unknown}/30 unknown-licence packages`,
        requirement: "≥ 30 packages with no declared licence",
        howTo: "Install more packages from people who never quite got around to picking a licence.",
        distance,
      };
    },
  },

  // 15. Duplicate Sanctuary — any single package installed at ≥ 4 versions.
  {
    id: "duplicate-sanctuary",
    title: "Duplicate Sanctuary",
    rarity: "uncommon",
    description: "At this point you are simply collecting them.",
    visualThemeId: "folk-parchment",
    emoji: "🗂",
    evaluate(r) {
      const worst = pickWorstDup(r);
      if (worst && worst.count >= 4) {
        return {
          reason: `${worst.name} installed at ${worst.count} versions (${worst.versions.join(", ")}).`,
          metrics: {
            worstName: worst.name,
            worstCount: worst.count,
            worstVersions: worst.versions,
          },
        };
      }
      return null;
    },
    nearMiss(r) {
      const worst = pickWorstDup(r);
      const have = worst?.count ?? 0;
      const distance = Math.max(0, 4 - have);
      if (distance === 0) return null;
      return {
        current: worst
          ? `${worst.name} at ${worst.count} versions`
          : "no duplicates yet",
        requirement: "≥ 4 versions of one package",
        howTo: "Add one more conflicting peer range and let npm pick a fourth version.",
        distance,
      };
    },
  },
];
