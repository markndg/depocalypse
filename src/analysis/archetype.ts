import type { HorrorScore, ScanResult } from "../types.js";

/**
 * "Dependency archetype" — a one-line, deterministic personality
 * derived from the scan metrics. Lives in its own module so it can
 * be unit-tested independently of the rest of the report.
 *
 * Ordering matters: earlier rules win when several would match. We
 * order from most-specific (clean) to most-generic (catch-all).
 */

export type ArchetypeId =
  | "shed-maintainer"
  | "minimalist-with-trust-issues"
  | "stackoverflow-necromancer"
  | "weekend-microservice-incident"
  | "build-tool-goblin"
  | "framework-cathedral"
  | "startup-tar-pit"
  | "nationalised-utility"
  | "enterprise-cardigan";

export interface ArchetypeVerdict {
  id: ArchetypeId;
  title: string;
  reason: string;
  advice: string;
}

export function inferArchetype(result: ScanResult, score: HorrorScore): ArchetypeVerdict {
  const s = result.summary;
  const installs = s.installScriptPackages.length;
  const git = s.gitSourcePackages.length;
  const exotic = git + s.tarballSourcePackages.length + s.fileSourcePackages.length;
  const directTotal = s.directCount + s.devCount;
  const transitivePerDirect = directTotal === 0 ? 0 : s.transitiveCount / directTotal;
  const stale = s.staleHeuristic.length;
  const unknownLic = s.unknownLicenseCount;

  // 1. Shed Maintainer — clean, tidy, possibly suspiciously so.
  if (score.total <= 10 && s.totalUniquePackages <= 50) {
    return {
      id: "shed-maintainer",
      title: "The Shed Maintainer",
      reason: `Score ${score.total}, only ${s.totalUniquePackages} packages, no drama.`,
      advice:
        "Keep the shed tidy. Resist the urge to add a build tool to test if your test runner has a test runner.",
    };
  }

  // 2. Minimalist With Trust Issues — small project but with exotic deps.
  if (s.totalUniquePackages <= 60 && (exotic >= 1 || score.total >= 30)) {
    return {
      id: "minimalist-with-trust-issues",
      title: "The Minimalist With Trust Issues",
      reason: `${s.totalUniquePackages} packages but ${exotic} exotic source${exotic === 1 ? "" : "s"} and ${installs} install script${installs === 1 ? "" : "s"}.`,
      advice:
        "If you trust them so little you wrote your own, you definitely don't trust them enough to git-clone one from a stranger.",
    };
  }

  // 3. StackOverflow Necromancer — lots of deprecated heuristic hits.
  if (stale >= 5) {
    return {
      id: "stackoverflow-necromancer",
      title: "The StackOverflow Necromancer",
      reason: `${stale} packages match retired-name heuristics; you have summoned them back.`,
      advice:
        "Modern replacements exist. The accepted answer from 2014 was wrong. Bury request, leftpad, gulp-util, and node-sass with full honours.",
    };
  }

  // 4. Weekend Microservice Incident — many install scripts + git/file deps.
  if (installs >= 6 && git >= 1) {
    return {
      id: "weekend-microservice-incident",
      title: "The Weekend Microservice Incident",
      reason: `${installs} install scripts and ${git} git-sourced packages. Something happened on a Saturday.`,
      advice:
        "Migrate the git deps to published versions, audit the install scripts, and never let that branch near main again.",
    };
  }

  // 5. Build Tool Goblin — devDeps dwarf prod deps.
  if (s.devCount >= 20 && s.devCount >= s.directCount * 2 && s.directCount < 30) {
    return {
      id: "build-tool-goblin",
      title: "The Build Tool Goblin",
      reason: `${s.devCount} dev dependencies for only ${s.directCount} production dep${s.directCount === 1 ? "" : "s"}.`,
      advice:
        "You are not shipping a project, you are shipping a workshop. Consolidate the linters before they form a guild.",
    };
  }

  // 6. Framework Cathedral — small direct surface, massive transitive depth.
  if (s.directCount <= 10 && s.maxDepth >= 12 && s.totalUniquePackages >= 400) {
    return {
      id: "framework-cathedral",
      title: "The Framework Cathedral",
      reason: `${s.directCount} direct deps but depth ${s.maxDepth} and ${s.totalUniquePackages} total packages — one framework brought a town.`,
      advice:
        "Acknowledge the framework you have chosen. Stop pretending the dependency tree is yours.",
    };
  }

  // 7. Startup Tar Pit — huge transitive pull-through, lots of unknown licences.
  if (transitivePerDirect >= 25 && unknownLic >= 15) {
    return {
      id: "startup-tar-pit",
      title: "The Startup Tar Pit",
      reason: `${transitivePerDirect.toFixed(1)}× transitive packages per direct dep, ${unknownLic} unknown licences.`,
      advice:
        "Hold an inventory. Half of these were added to fix a demo. The demo is over.",
    };
  }

  // 8. Nationalised Utility — industrial-tier score (>=81), many packages.
  if (score.total >= 81 && s.totalUniquePackages >= 800) {
    return {
      id: "nationalised-utility",
      title: "The Nationalised Utility",
      reason: `Score ${score.total} with ${s.totalUniquePackages} packages — critical to too many things to safely change.`,
      advice:
        "Schedule the maintenance window, send the leaflet, and prepare the public-information broadcast.",
    };
  }

  // 9. Enterprise Cardigan — catch-all for the broad cursed middle.
  return {
    id: "enterprise-cardigan",
    title: "The Enterprise Cardigan",
    reason: `${s.totalUniquePackages} packages, depth ${s.maxDepth}, ${s.duplicates.length} duplicate group${s.duplicates.length === 1 ? "" : "s"}.`,
    advice:
      "Comfortable. Slightly woolly. Probably has somebody's name knitted into the back. Audit the duplicates first.",
  };
}
