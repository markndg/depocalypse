import type { Chastisement, HorrorScore, ScanResult, ThemeName } from "../types.js";
import { getTheme } from "./themes.js";
import { formatBytes } from "../utils/size.js";
import { buildGraph } from "../scanner/graph.js";
import { explainWhy } from "../scanner/why.js";
import type { AchievementBadge } from "../badges/achievements.js";
import { computeCursedChain, type CursedChain } from "../analysis/cursedChain.js";
import { computeBlastRadius, type BlastRadiusEntry } from "../analysis/blastRadius.js";
import { inferArchetype, type ArchetypeVerdict } from "../analysis/archetype.js";
import { ACHIEVEMENT_RULES, type NearMiss } from "../badges/achievementRules.js";

export interface HtmlOptions {
  theme: ThemeName;
  /** Achievements computed for this scan; rendered in the "earned" section. */
  achievements?: AchievementBadge[];
  /**
   * Filename (relative to `badges/`) of the README badge to embed. When
   * the score is a hero classification, this is the atlas-extracted PNG
   * (`readme.png`); otherwise it's the generated SVG (`readme.svg`).
   * Defaults to `readme.svg` for backward compatibility.
   */
  readmeBadgeFile?: string;
}

export function renderHtmlReport(
  result: ScanResult,
  score: HorrorScore,
  chast: Chastisement,
  options: HtmlOptions
): string {
  const theme = getTheme(options.theme);
  const s = result.summary;
  const achievements = options.achievements ?? [];
  const graph = buildGraph(result.packages, result.edges);
  const rootPaths = result.packages.filter((p) => p.isRoot || p.isWorkspace).map((p) => p.path);
  const archetype = inferArchetype(result, score);
  const cursedChain = computeCursedChain(result);
  const blastRadius = computeBlastRadius(result);
  // Client-side search index: name@version → precomputed "why" path (top one).
  const searchIndex = buildSearchIndex(result, graph, rootPaths);

  const dupRows = s.duplicates
    .slice(0, 30)
    .map(
      (d) => `<tr><td class="name">${esc(d.name)}</td><td>${d.count}</td><td>${esc(d.versions.join(", "))}</td></tr>`
    )
    .join("");

  const branchRows = s.heaviestBranches
    .slice(0, 12)
    .map(
      (b) => `<tr><td class="name">${esc(b.rootDependency)}</td><td>${esc(b.rootVersion)}</td><td>${b.size}</td><td class="muted">${esc(b.topPackages.slice(0, 6).join(", "))}</td></tr>`
    )
    .join("");

  const suspiciousRows = s.suspiciousPackages
    .slice(0, 40)
    .map(
      (p) => `<tr><td class="name">${esc(p.name)}</td><td>${esc(p.version)}</td><td class="muted">${esc(p.reasons.join("; "))}</td></tr>`
    )
    .join("");

  const installRows = s.installScriptPackages
    .slice(0, 40)
    .map(
      (p) => `<tr><td class="name">${esc(p.name)}</td><td>${esc(p.version)}</td><td class="muted">${esc(p.path)}</td></tr>`
    )
    .join("");

  const staleRows = s.staleHeuristic
    .slice(0, 40)
    .map((p) => `<tr><td class="name">${esc(p.name)}</td><td>${esc(p.version)}</td></tr>`) 
    .join("");

  const exoticRows = [
    ...s.gitSourcePackages.map((p) => ({ ...p, type: "git" })),
    ...s.tarballSourcePackages.map((p) => ({ ...p, type: "tarball" })),
    ...s.fileSourcePackages.map((p) => ({ ...p, type: "file" })),
  ]
    .slice(0, 40)
    .map(
      (p) => `<tr><td class="name">${esc(p.name)}</td><td>${esc(p.version)}</td><td>${esc(p.type)}</td></tr>`
    )
    .join("");

  const licenseEntries = Object.entries(s.licenseSummary).sort((a, b) => b[1] - a[1]);
  const maxLicenseCount = licenseEntries[0]?.[1] ?? 1;
  const licenseRows = licenseEntries
    .map(([lic, n]) => {
      const pct = Math.round((n / maxLicenseCount) * 100);
      return `<div class="licrow"><div class="liclabel">${esc(lic)}</div><div class="licbarbg"><div class="licbar" style="width:${pct}%"></div></div><div class="licnum">${n}</div></div>`;
    })
    .join("");

  // Precomputed "why" snippets for the most-incoming packages (top 8 excluding root).
  const indegree = new Map<string, number>();
  for (const edge of result.edges) {
    indegree.set(edge.toPath, (indegree.get(edge.toPath) ?? 0) + 1);
  }
  const topWhyTargets = [...indegree.entries()]
    .map(([path, n]) => ({ path, n, node: graph.byPath.get(path) }))
    .filter((x) => x.node && !x.node.isRoot && !x.node.isWorkspace)
    .sort((a, b) => b.n - a.n)
    .slice(0, 8);
  const whyBlocks = topWhyTargets
    .map(({ node }) => {
      if (!node) return "";
      const why = explainWhy(graph, rootPaths, node.name, { maxPathsPerMatch: 2 });
      const pathStrs = why.paths.slice(0, 2).map(
        (p) => `<code>${p.map((s) => `${esc(s.name)}@${esc(s.version)}`).join(" → ")}</code>`
      );
      return `
      <div class="whyitem">
        <div class="whyname">${esc(node.name)}@${esc(node.version)} <span class="muted">— pulled in by ${indegree.get(node.path) ?? 0} dependents</span></div>
        ${pathStrs.length === 0 ? '<div class="muted">no path found</div>' : pathStrs.join("")}
      </div>`;
    })
    .join("");

  // Dependency graph (limited collapsible tree, depth 2, root + direct deps + their direct deps).
  const treeJson = buildLimitedTree(result, graph, 2, 200);

  const factorRows = score.factors
    .map((f) => {
      const pct = Math.min(100, Math.round((f.contribution / Math.max(1, f.weight)) * 100));
      return `
      <div class="factor">
        <div class="frow">
          <div class="flabel">${esc(f.label)}</div>
          <div class="fvalue">${f.contribution.toFixed(1)} / ${f.weight}</div>
        </div>
        <div class="fbarbg"><div class="fbar" style="width:${pct}%"></div></div>
        ${f.detail ? `<div class="fdetail muted">${esc(f.detail)}</div>` : ""}
      </div>`;
    })
    .join("");

  const jokesHtml = chast.jokes.map((j) => `<li>${esc(j)}</li>`).join("");
  const remediationHtml = chast.remediation.map((r) => `<li>${esc(r)}</li>`).join("");

  const survivalHtml = chast.survivalStats
    .map(
      (m) =>
        `<div class="vhsstat"><div class="vhslabel">${esc(m.label)}</div><div class="vhsvalue">${esc(m.value)}</div></div>`
    )
    .join("");
  const prophecyHtml = chast.prophecies
    .map(
      (m) =>
        `<div class="prophecy"><div class="plabel">${esc(m.label)}</div><div class="pvalue">${esc(m.value)}</div></div>`
    )
    .join("");
  const secretBadge = score.classification.score > 100
    ? '<div class="secretmark">UNCLASSIFIED · RAW SCORE EXCEEDS 100</div>'
    : "";

  const collectibleHtml = renderCollectible(score, options.readmeBadgeFile ?? "readme.svg");
  const ecosystemHtml = renderEcosystemPanel(result, score);
  const achievementsHtml = renderAchievementsBlock(achievements, result, score);
  const archetypeHtml = renderArchetypeBlock(archetype);
  const cursedChainHtml = renderCursedChainBlock(cursedChain);
  const blastRadiusHtml = renderBlastRadiusBlock(blastRadius);
  const searchHtml = renderSearchBlock();

  const stylesheet = baseCss(theme) + (theme.extraCss ?? "");

  return `<!DOCTYPE html>
<html lang="en" data-theme="${theme.name}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Depocalypse — ${esc(result.rootName ?? "scan")}</title>
<style>${stylesheet}</style>
</head>
<body>
  <header class="hero">
    <div class="brand">
      <div class="logo">${theme.label === "VHS" ? "▶" : theme.label === "COSMIC" ? "✦" : theme.label === "SLASHER" ? "✚" : "❯_"}</div>
      <div>
        <h1>DEPOCALYPSE</h1>
        <p class="tagline">${esc(theme.tagline)}</p>
      </div>
    </div>
    <div class="meta">
      <div><span class="mlabel">PROJECT</span><span class="mvalue">${esc(result.rootName ?? "(unknown)")}@${esc(result.rootVersion ?? "0.0.0")}</span></div>
      <div><span class="mlabel">TOOL</span><span class="mvalue">${esc(result.packageManager)}${result.lockfileVersion !== undefined ? ` v${result.lockfileVersion}` : ""}</span></div>
      <div><span class="mlabel">GENERATED</span><span class="mvalue">${esc(result.generatedAt)}</span></div>
    </div>
  </header>

  <!-- Cinematic title card — the hero of the report. -->
  <section class="title-card">
    <div class="cert-strip">
      <div class="cert-rating">${esc(score.classification.certificate)}</div>
      <div class="cert-meta">DEPOCALYPSE · A DEPENDENCY HORROR · BRITISH BOARD OF NPM CLASSIFICATION</div>
    </div>
    <div class="film-title">
      <div class="film-emoji">${esc(score.classification.emoji)}</div>
      <div>
        <div class="film-level">CLASSIFICATION ${esc(String(score.total).padStart(3, "0"))} · ${esc(score.classification.rarity.toUpperCase())}</div>
        <div class="film-name">${esc(score.classification.title.toUpperCase())}</div>
        <div class="film-desc">${esc(score.classification.description)}</div>
        ${secretBadge}
      </div>
    </div>
    <div class="film-score">
      <div class="gauge-bg"><div class="gauge-fill" style="width:${score.total}%"></div></div>
      <div class="gauge-number">${score.total}<span class="of">/100</span> <span class="raw">raw ${score.rawTotal.toFixed(1)} · lower is better</span></div>
      <div class="gauge-threshold">Threshold ${score.threshold} · ${score.passed ? '<span class="ok">PASS</span>' : '<span class="fail">FAIL</span>'}</div>
    </div>
  </section>

  ${collectibleHtml}

  ${achievementsHtml}

  ${archetypeHtml}

  ${cursedChainHtml}

  ${blastRadiusHtml}

  <!-- Scanner confidence sits below the cinematic content so the hero stays the hero. -->
  ${ecosystemHtml}

  ${searchHtml}

  ${survivalHtml ? `
  <section class="block vhs">
    <h2>On the back of the box</h2>
    <div class="vhsgrid">${survivalHtml}</div>
  </section>` : ""}

  <section class="cards">
    ${metricCard("Direct deps", s.directCount.toString())}
    ${metricCard("Dev deps", s.devCount.toString())}
    ${metricCard("Optional deps", s.optionalCount.toString())}
    ${metricCard("Peer deps", s.peerCount.toString())}
    ${metricCard("Transitive", s.transitiveCount.toString())}
    ${metricCard("Total unique", s.totalUniquePackages.toString())}
    ${metricCard("Max depth", s.maxDepth.toString())}
    ${metricCard("Duplicates", s.duplicates.length.toString())}
    ${metricCard("Install scripts", s.installScriptPackages.length.toString())}
    ${metricCard("Git deps", s.gitSourcePackages.length.toString())}
    ${metricCard("Install dir", s.nodeModulesSize !== undefined ? formatBytes(s.nodeModulesSize) : "(skipped)")}
    ${metricCard("Lockfile", formatBytes(s.lockfileSize))}
  </section>

  ${prophecyHtml ? `
  <section class="block">
    <h2>Prophecies & portents</h2>
    <div class="prophecies">${prophecyHtml}</div>
  </section>` : ""}

  <section class="block">
    <h2>Developer Chastisement</h2>
    <div class="chastise">
      <p class="headline">${esc(chast.headline)}</p>
      <ul>${jokesHtml}</ul>
    </div>
  </section>

  <section class="block">
    <h2>Score factors</h2>
    <div class="factors">${factorRows}</div>
  </section>

  <section class="block">
    <h2>Dependency graph (top of tree)</h2>
    <p class="muted small">Click nodes to expand or collapse. Depth limited for readability.</p>
    <div id="graph"></div>
  </section>

  ${branchRows ? `
  <section class="block">
    <h2>Heaviest branches</h2>
    <table><thead><tr><th>Direct dep</th><th>Version</th><th>Transitive</th><th>Top packages</th></tr></thead><tbody>${branchRows}</tbody></table>
  </section>` : ""}

  ${dupRows ? `
  <section class="block">
    <h2>Duplicate packages</h2>
    <p class="muted small">Same name installed at multiple versions.</p>
    <table><thead><tr><th>Name</th><th>Copies</th><th>Versions</th></tr></thead><tbody>${dupRows}</tbody></table>
  </section>` : ""}

  ${suspiciousRows ? `
  <section class="block">
    <h2>Suspicious names</h2>
    <table><thead><tr><th>Name</th><th>Version</th><th>Why</th></tr></thead><tbody>${suspiciousRows}</tbody></table>
  </section>` : ""}

  ${s.tersePackages.length > 0 ? `
  <section class="block terse-block">
    <h2>Oddly terse names</h2>
    <p class="muted small">Informational only. Single- or two-character package names are a curiosity, not a security signal — they do not contribute to the score.</p>
    <p class="terse-list">${s.tersePackages.slice(0, 40).map((p) => `<span class="terse-chip">${esc(p.name)}@${esc(p.version)}</span>`).join("")}${s.tersePackages.length > 40 ? `<span class="muted small">  +${s.tersePackages.length - 40} more</span>` : ""}</p>
  </section>` : ""}

  ${installRows ? `
  <section class="block">
    <h2>Install scripts</h2>
    <p class="muted small">These packages run code on <code>npm install</code>.</p>
    <table><thead><tr><th>Name</th><th>Version</th><th>Install path</th></tr></thead><tbody>${installRows}</tbody></table>
  </section>` : ""}

  ${exoticRows ? `
  <section class="block">
    <h2>Exotic sources</h2>
    <p class="muted small">Packages not installed from the npm registry.</p>
    <table><thead><tr><th>Name</th><th>Version</th><th>Source</th></tr></thead><tbody>${exoticRows}</tbody></table>
  </section>` : ""}

  ${staleRows ? `
  <section class="block">
    <h2>Deprecated / retired heuristic</h2>
    <p class="muted small">Heuristic match against curated list of retired packages. Not a CVE check.</p>
    <table><thead><tr><th>Name</th><th>Version</th></tr></thead><tbody>${staleRows}</tbody></table>
  </section>` : ""}

  ${licenseRows ? `
  <section class="block">
    <h2>License summary</h2>
    <div class="licenses">${licenseRows}</div>
  </section>` : ""}

  ${whyBlocks ? `
  <section class="block">
    <h2>Why is this here?</h2>
    <p class="muted small">Precomputed dependency paths for the most-incoming transitive packages.</p>
    <div class="whylist">${whyBlocks}</div>
  </section>` : ""}

  ${remediationHtml ? `
  <section class="block">
    <h2>Remediation</h2>
    <ul class="remediation">${remediationHtml}</ul>
  </section>` : ""}

  <footer>
    <p>Generated by <strong>Depocalypse</strong>. Uses deterministic risk heuristics, not full vulnerability scanning. <span class="muted">Stay spooky.</span></p>
  </footer>

<script>
const DATA = ${JSON.stringify(treeJson)};
const PACKAGE_INDEX = ${JSON.stringify(searchIndex)};
${treeRendererJs()}
${searchRendererJs()}
// Tiny copy-to-clipboard for the README badge markdown.
for (const btn of document.querySelectorAll('.badge-copy-btn')) {
  btn.addEventListener('click', () => {
    const target = document.getElementById(btn.getAttribute('data-copy-target'));
    if (!target) return;
    const text = target.textContent || '';
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch {}
      document.body.removeChild(ta);
    }
    const orig = btn.textContent;
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = orig; }, 1400);
  });
}
</script>
</body>
</html>`;
}

function metricCard(label: string, value: string): string {
  return `<div class="card"><div class="cardlabel">${esc(label)}</div><div class="cardvalue">${esc(value)}</div></div>`;
}

function renderEcosystemPanel(result: ScanResult, score: HorrorScore): string {
  const featNames: Array<[keyof import("../ecosystems/types.js").SupportedFeatures, string]> = [
    ["directDependencies", "direct deps"],
    ["devDependencies", "dev deps"],
    ["transitiveDependencies", "transitives"],
    ["dependencyGraph", "graph"],
    ["installScripts", "install scripts"],
    ["licenseInfo", "licenses"],
    ["exoticSources", "exotic sources"],
    ["duplicateDetection", "duplicates"],
    ["maxDepth", "max depth"],
    ["installDirSize", "install size"],
  ];
  const supported = featNames
    .filter(([k]) => result.supportedFeatures[k])
    .map(([, label]) => `<span class="feat on">${esc(label)}</span>`)
    .join("");
  const missing = result.missingSignals
    .map((s) => `<li class="muted">${esc(s)}</li>`)
    .join("");
  const multiEcosystem =
    result.detectedEcosystems.length > 1
      ? `<div class="eco-detected"><strong>Also detected:</strong> ${result.detectedEcosystems
          .filter((d) => d.id !== result.ecosystem)
          .map((d) => `${esc(d.displayName)} (${esc(d.confidence)})`)
          .join(", ")}</div>`
      : "";
  const floorNote = score.floorApplied
    ? `<p class="muted small">Score floor applied — Cornetto Trilogy (0–2) is reserved for <strong>high</strong> confidence scans.</p>`
    : "";
  return `
  <section class="block scanner">
    <h2>Scanner</h2>
    <div class="scanner-grid">
      <div><span class="mlabel">ECOSYSTEM</span><span class="mvalue">${esc(result.ecosystemDisplayName)}</span></div>
      <div><span class="mlabel">SCAN CONFIDENCE</span><span class="mvalue conf conf-${result.confidence}">${esc(result.confidence)}</span></div>
      <div><span class="mlabel">SCORE CONFIDENCE</span><span class="mvalue conf conf-${score.confidence}">${esc(score.confidence)}</span></div>
      ${result.lockfileName ? `<div><span class="mlabel">LOCKFILE</span><span class="mvalue">${esc(result.lockfileName)}</span></div>` : ""}
    </div>
    ${multiEcosystem}
    <div class="feat-row"><span class="mlabel">SUPPORTED</span>${supported || '<span class="muted">none</span>'}</div>
    ${missing ? `<ul class="missing-signals">${missing}</ul>` : ""}
    ${floorNote}
  </section>`;
}

function renderCollectible(score: HorrorScore, readmeBadgeFile: string): string {
  const cur = score.classification;
  const prev = score.nextBetter;
  const next = score.nextWorse;
  const currentBlock = `
    <div class="collect-card current ${esc(cur.rarity)}">
      <div class="collect-badge-emoji">${esc(cur.emoji)}</div>
      <div class="collect-card-score">${esc(String(score.total).padStart(3, "0"))}</div>
      <div class="collect-card-title">${esc(cur.title)}</div>
      <div class="collect-card-sub">${esc(cur.subtitle)}</div>
      <div class="collect-card-rarity">${esc(cur.rarity)}</div>
    </div>`;
  const prevBlock = prev
    ? `
    <div class="collect-card adjacent ${esc(prev.rarity)}">
      <div class="collect-card-arrow">← cleaner</div>
      <div class="collect-badge-emoji small">${esc(prev.emoji)}</div>
      <div class="collect-card-score small">${esc(String(prev.score).padStart(3, "0"))}</div>
      <div class="collect-card-title small">${esc(prev.title)}</div>
    </div>`
    : `<div class="collect-card adjacent locked"><div class="collect-card-arrow">← cleaner</div><div class="collect-locked">Gold standard. Nothing cleaner.</div></div>`;
  const nextBlock = next
    ? `
    <div class="collect-card adjacent ${esc(next.rarity)}">
      <div class="collect-card-arrow">worse →</div>
      <div class="collect-badge-emoji small">${esc(next.emoji)}</div>
      <div class="collect-card-score small">${esc(String(next.score).padStart(3, "0"))}</div>
      <div class="collect-card-title small">${esc(next.title)}</div>
    </div>`
    : `<div class="collect-card adjacent locked"><div class="collect-card-arrow">worse →</div><div class="collect-locked">No further public classification.</div></div>`;
  const distanceText = score.isPerfectCornetto
    ? '<span class="ok">0 — achieved</span>'
    : `${score.distanceToCornetto} point${score.distanceToCornetto === 1 ? "" : "s"} of regret`;
  const isPng = readmeBadgeFile.endsWith(".png");
  const formatLabel = isPng ? "premium PNG (atlas)" : "generated SVG";
  const markdownSnippet = `![Depocalypse — ${cur.title} (${score.total}/100)](depocalypse-report/badges/${readmeBadgeFile})`;
  return `
  <section class="block collectible">
    <h2>Collectible classification</h2>
    <p class="muted small">Every score from 0 to 100 unlocks a different badge. Lower is better. Cornetto Trilogy (0/1/2) is rare and earned, not given.</p>

    <div class="badge-showcase">
      <div class="badge-readme">
        <div class="badge-label">README badge — drop into any README <span class="muted small">(${esc(formatLabel)})</span>:</div>
        <a class="badge-frame" href="badges/${esc(readmeBadgeFile)}"><img src="badges/${esc(readmeBadgeFile)}" alt="${esc(cur.title)} README badge" /></a>
        <div class="badge-copy">
          <code id="badge-md">${esc(markdownSnippet)}</code>
          <button type="button" class="badge-copy-btn" data-copy-target="badge-md">Copy markdown</button>
        </div>
      </div>
      <details class="badge-poster">
        <summary>Show collector poster (1200×300)</summary>
        <a class="badge-frame poster" href="badges/poster.svg"><img src="badges/poster.svg" alt="${esc(cur.title)} collector poster" /></a>
        <p class="muted small">The cinematic 1200×300 poster sits in <code>badges/poster.svg</code>. Use it for blog posts, release notes, and screenshots.</p>
      </details>
    </div>

    <div class="collect-row">
      ${prevBlock}
      ${currentBlock}
      ${nextBlock}
    </div>
    <p class="collect-distance">Distance to Cornetto Clean: <strong>${distanceText}</strong></p>
    <p class="collect-motto"><em>Every dependency removed is one step closer to the Cornetto.</em></p>
  </section>`;
}

function esc(s: string | number | undefined | null): string {
  if (s === undefined || s === null) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface TreeNode {
  name: string;
  version: string;
  kind?: string;
  children: TreeNode[];
  truncated?: boolean;
}

/**
 * Build a small, deterministic dependency tree (root → direct → children),
 * limited by depth and total node count to keep HTML small.
 */
function buildLimitedTree(
  result: ScanResult,
  graph: ReturnType<typeof buildGraph>,
  maxDepth: number,
  maxNodes: number
): TreeNode {
  const root: TreeNode = {
    name: result.rootName ?? "(root)",
    version: result.rootVersion ?? "0.0.0",
    children: [],
  };
  let total = 1;

  function expand(fromPath: string, into: TreeNode, depth: number): void {
    if (depth >= maxDepth) return;
    if (total >= maxNodes) {
      into.truncated = true;
      return;
    }
    const edges = (graph.outgoing.get(fromPath) ?? []).slice().sort((a, b) =>
      a.depName.localeCompare(b.depName)
    );
    for (const edge of edges) {
      if (total >= maxNodes) {
        into.truncated = true;
        return;
      }
      const child = graph.byPath.get(edge.toPath);
      if (!child) continue;
      const childNode: TreeNode = {
        name: child.name,
        version: child.version,
        kind: edge.kind,
        children: [],
      };
      into.children.push(childNode);
      total++;
      expand(edge.toPath, childNode, depth + 1);
    }
  }
  expand("", root, 0);
  return root;
}

function treeRendererJs(): string {
  return `
function renderTree(container, node, depth) {
  const el = document.createElement('div');
  el.className = 'tnode depth-' + depth + (node.kind ? ' kind-' + node.kind : '');
  const head = document.createElement('div');
  head.className = 'thead';
  const toggle = document.createElement('span');
  toggle.className = 'ttoggle';
  toggle.textContent = node.children && node.children.length ? '▸' : '·';
  const label = document.createElement('span');
  label.className = 'tlabel';
  label.textContent = node.name + '@' + node.version + (node.kind && node.kind !== 'prod' ? ' (' + node.kind + ')' : '');
  head.appendChild(toggle);
  head.appendChild(label);
  el.appendChild(head);
  if (node.children && node.children.length) {
    const list = document.createElement('div');
    list.className = 'tchildren collapsed';
    for (const c of node.children) renderTree(list, c, depth + 1);
    if (node.truncated) {
      const more = document.createElement('div');
      more.className = 'tmore';
      more.textContent = '… more truncated for size';
      list.appendChild(more);
    }
    el.appendChild(list);
    head.addEventListener('click', () => {
      list.classList.toggle('collapsed');
      toggle.textContent = list.classList.contains('collapsed') ? '▸' : '▾';
    });
  }
  container.appendChild(el);
}
const graphEl = document.getElementById('graph');
if (graphEl && DATA) {
  renderTree(graphEl, DATA, 0);
  const top = graphEl.querySelector('.tchildren');
  if (top) { top.classList.remove('collapsed'); const tg = graphEl.querySelector('.ttoggle'); if (tg) tg.textContent = '▾'; }
}
`;
}

function baseCss(theme: {
  background: string;
  text: string;
  muted: string;
  surface: string;
  accent: string;
  danger: string;
  headingFont: string;
  bodyFont: string;
  gaugeGradient: string;
}): string {
  return `
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  background: ${theme.background};
  color: ${theme.text};
  font-family: ${theme.bodyFont};
  line-height: 1.5;
  min-height: 100vh;
  padding: 32px 24px 64px;
}
h1, h2, h3 {
  font-family: ${theme.headingFont};
  color: ${theme.accent};
  margin: 0 0 12px;
}
h1 { font-size: 48px; letter-spacing: 0.08em; }
h2 { font-size: 22px; margin-top: 0; letter-spacing: 0.04em; }
a { color: ${theme.accent}; }
code { font-family: 'Menlo', 'Consolas', monospace; background: rgba(255,255,255,0.06); padding: 1px 6px; border-radius: 4px; color: ${theme.text}; }
.muted { color: ${theme.muted}; }
.small { font-size: 13px; }
.hero { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; margin-bottom: 32px; flex-wrap: wrap; }
.brand { display: flex; align-items: center; gap: 18px; }
.logo { font-size: 56px; color: ${theme.danger}; line-height: 1; }
.tagline { color: ${theme.muted}; margin: 4px 0 0; letter-spacing: 0.04em; }
.meta { display: grid; grid-template-columns: auto auto; gap: 6px 16px; font-size: 13px; }
.meta .mlabel { color: ${theme.muted}; margin-right: 8px; }
.meta .mvalue { color: ${theme.text}; }
.meta > div { display: contents; }
/* ----- Cinematic title card (crimson-gothic studio / VHS rental sleeve) ----- */
.title-card {
  position: relative;
  background: ${theme.surface};
  border: 1px solid ${theme.muted};
  padding: 0;
  border-radius: 14px;
  margin-bottom: 28px;
  overflow: hidden;
  isolation: isolate;
}
.title-card::before {
  content: "";
  position: absolute; inset: 0;
  pointer-events: none;
  background-image:
    repeating-linear-gradient(0deg, rgba(255,255,255,0.025) 0 1px, transparent 1px 3px),
    radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%);
  mix-blend-mode: overlay;
  z-index: 1;
}
.title-card > * { position: relative; z-index: 2; }
.cert-strip {
  display: flex; align-items: center; gap: 16px;
  padding: 10px 18px;
  background: rgba(0,0,0,0.45);
  border-bottom: 1px solid rgba(255,255,255,0.08);
  font-size: 11px; letter-spacing: 0.22em; text-transform: uppercase;
  color: ${theme.muted};
}
.cert-rating {
  display: inline-block;
  background: #ffd24a;
  color: #100404;
  font-family: ${theme.headingFont};
  font-weight: 700;
  font-size: 22px;
  padding: 2px 12px;
  border-radius: 4px;
  letter-spacing: 0.05em;
  box-shadow: 0 0 0 2px #000 inset;
}
.cert-meta { flex: 1; }
.film-title { display: flex; align-items: center; gap: 22px; padding: 36px 28px 18px; }
.film-emoji { font-size: 88px; line-height: 1; filter: drop-shadow(0 0 12px rgba(255,45,45,0.4)); }
.film-level { color: ${theme.muted}; font-size: 11px; letter-spacing: 0.3em; }
.film-name { font-family: ${theme.headingFont}; font-size: 56px; color: ${theme.danger}; line-height: 1.05; margin: 6px 0 8px; letter-spacing: 0.04em; text-shadow: 0 0 18px rgba(255,45,45,0.35); }
.film-desc { color: ${theme.text}; opacity: 0.92; font-style: italic; }
.secretmark { margin-top: 10px; display: inline-block; padding: 4px 10px; border: 1px dashed ${theme.danger}; color: ${theme.danger}; font-size: 11px; letter-spacing: 0.25em; }
.film-score { padding: 8px 28px 28px; }
.gauge-bg { width: 100%; height: 18px; background: rgba(255,255,255,0.08); border-radius: 999px; overflow: hidden; margin-bottom: 10px; border: 1px solid rgba(255,255,255,0.08); }
.gauge-fill { height: 100%; background: ${theme.gaugeGradient}; }
.gauge-number { font-family: ${theme.headingFont}; font-size: 56px; color: ${theme.danger}; line-height: 1; }
.gauge-number .of { font-size: 22px; color: ${theme.muted}; }
.gauge-number .raw { font-size: 13px; color: ${theme.muted}; letter-spacing: 0.1em; margin-left: 8px; font-family: 'Menlo', monospace; }
.gauge-threshold { color: ${theme.muted}; margin-top: 4px; font-size: 13px; }
.gauge-threshold .ok { color: #6cffa0; }
.gauge-threshold .fail { color: ${theme.danger}; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; margin-bottom: 28px; }
.card { background: ${theme.surface}; border: 1px solid rgba(255,255,255,0.06); padding: 14px 16px; border-radius: 10px; }
.cardlabel { font-size: 11px; letter-spacing: 0.15em; color: ${theme.muted}; text-transform: uppercase; }
.cardvalue { font-size: 22px; color: ${theme.accent}; font-family: ${theme.headingFont}; margin-top: 4px; }
.block { background: ${theme.surface}; border: 1px solid rgba(255,255,255,0.06); padding: 22px 24px; border-radius: 12px; margin-bottom: 22px; }
.vhs.block { background: linear-gradient(180deg, ${theme.surface} 0%, rgba(0,0,0,0.4) 100%); border: 1px solid rgba(255,255,255,0.08); }
.vhsgrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; }
.vhsstat { background: rgba(0,0,0,0.35); border-left: 3px solid ${theme.danger}; padding: 10px 14px; border-radius: 4px; }
.vhslabel { font-size: 10px; letter-spacing: 0.24em; text-transform: uppercase; color: ${theme.muted}; }
.vhsvalue { color: ${theme.text}; margin-top: 4px; font-size: 14px; }
.prophecies { display: grid; gap: 10px; }
.prophecy { background: rgba(255,255,255,0.03); border: 1px dashed rgba(255,255,255,0.1); padding: 10px 14px; border-radius: 6px; }
.prophecy .plabel { font-family: ${theme.headingFont}; color: ${theme.accent}; font-size: 14px; letter-spacing: 0.1em; }
.prophecy .pvalue { color: ${theme.text}; opacity: 0.9; margin-top: 4px; font-size: 14px; }
.scanner { border-left: 3px solid ${theme.accent}; }
.scanner-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px 24px; margin-bottom: 12px; }
.feat-row { margin: 12px 0; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.feat { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; background: rgba(255,255,255,0.08); }
.feat.on { background: rgba(0,200,120,0.2); color: #7dffb0; }
.missing-signals { margin: 8px 0 0; padding-left: 20px; font-size: 13px; }
.conf-high { color: #7dffb0; }
.conf-medium { color: #ffd24a; }
.conf-low { color: ${theme.danger}; }
.eco-detected { margin: 8px 0; font-size: 13px; }
.collectible { background: linear-gradient(180deg, ${theme.surface} 0%, rgba(0,0,0,0.5) 100%); }
.collect-row { display: grid; grid-template-columns: 1fr 1.4fr 1fr; gap: 16px; margin: 16px 0 12px; align-items: stretch; }
.collect-card { border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 18px 14px; text-align: center; background: rgba(0,0,0,0.3); display: flex; flex-direction: column; justify-content: center; gap: 4px; }
.collect-card.current { border: 2px solid ${theme.danger}; background: rgba(0,0,0,0.55); box-shadow: 0 0 28px rgba(255,45,45,0.25); }
.collect-card.legendary-clean { border-color: #ffd24a; }
.collect-card.current.legendary-clean { box-shadow: 0 0 32px rgba(255,210,74,0.45); }
.collect-card.locked { color: ${theme.muted}; font-style: italic; }
.collect-card-arrow { font-size: 10px; letter-spacing: 0.22em; color: ${theme.muted}; text-transform: uppercase; }
.collect-card-score { font-family: 'Menlo', monospace; font-size: 36px; color: ${theme.accent}; }
.collect-card-score.small { font-size: 22px; }
.collect-badge-emoji { font-size: 48px; line-height: 1; }
.collect-badge-emoji.small { font-size: 30px; }
.collect-card-title { font-family: ${theme.headingFont}; font-size: 18px; color: ${theme.danger}; }
.collect-card-title.small { font-size: 14px; color: ${theme.text}; }
.collect-card-sub { color: ${theme.muted}; font-size: 12px; }
.collect-card-rarity { font-size: 10px; letter-spacing: 0.2em; color: ${theme.muted}; text-transform: uppercase; }
.collect-locked { color: ${theme.muted}; padding: 12px; font-size: 13px; }
.collect-distance { color: ${theme.text}; margin: 6px 0; }
.collect-distance .ok { color: #6cffa0; }
.badge-showcase { display: flex; flex-direction: column; gap: 14px; margin: 18px 0 12px; }
.badge-label { font-family: ${theme.headingFont}; font-size: 11px; letter-spacing: 0.28em; text-transform: uppercase; color: ${theme.accent}; margin-bottom: 6px; }
.badge-frame { display: inline-block; background: #000; border-radius: 8px; overflow: hidden; max-width: 460px; box-shadow: 0 6px 20px rgba(0,0,0,0.45); }
.badge-frame img { display: block; width: 100%; height: auto; }
.badge-frame.poster { max-width: 100%; margin-top: 8px; }
.badge-copy { display: flex; align-items: center; gap: 10px; margin-top: 8px; flex-wrap: wrap; }
.badge-copy code { background: rgba(0,0,0,0.55); padding: 6px 10px; border-radius: 4px; font-family: ui-monospace, Menlo, monospace; font-size: 11px; color: ${theme.text}; border: 1px solid rgba(255,255,255,0.08); }
.badge-copy-btn { background: ${theme.danger}; color: #100404; border: none; padding: 6px 14px; border-radius: 4px; cursor: pointer; font-family: ${theme.headingFont}; font-size: 11px; letter-spacing: 0.2em; text-transform: uppercase; }
.badge-copy-btn:hover { background: ${theme.accent}; }
.badge-poster { background: rgba(0,0,0,0.2); padding: 10px 14px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08); }
.badge-poster summary { cursor: pointer; font-family: ${theme.headingFont}; letter-spacing: 0.22em; text-transform: uppercase; font-size: 12px; color: ${theme.muted}; }
.badge-poster[open] summary { color: ${theme.accent}; margin-bottom: 6px; }
.collect-motto { color: ${theme.muted}; text-align: center; margin: 4px 0 0; }
.chastise .headline { font-family: ${theme.headingFont}; font-size: 20px; color: ${theme.danger}; margin: 0 0 12px; }
.chastise ul { padding-left: 18px; margin: 0; }
.chastise li { margin: 4px 0; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th { text-align: left; color: ${theme.muted}; font-weight: 500; padding: 6px 8px; border-bottom: 1px solid rgba(255,255,255,0.1); letter-spacing: 0.1em; text-transform: uppercase; font-size: 11px; }
td { padding: 6px 8px; border-bottom: 1px solid rgba(255,255,255,0.04); vertical-align: top; }
td.name { color: ${theme.accent}; font-family: 'Menlo', monospace; }
.factors { display: grid; gap: 10px; }
.factor .frow { display: flex; justify-content: space-between; font-size: 14px; }
.factor .flabel { color: ${theme.text}; }
.factor .fvalue { color: ${theme.muted}; font-family: 'Menlo', monospace; }
.factor .fbarbg { background: rgba(255,255,255,0.07); height: 8px; border-radius: 999px; overflow: hidden; margin-top: 4px; }
.factor .fbar { height: 100%; background: ${theme.gaugeGradient}; }
.factor .fdetail { font-size: 12px; margin-top: 4px; }
.licenses { display: grid; gap: 8px; }
.licrow { display: grid; grid-template-columns: 140px 1fr 40px; align-items: center; gap: 10px; font-size: 13px; }
.liclabel { color: ${theme.text}; font-family: 'Menlo', monospace; }
.licbarbg { background: rgba(255,255,255,0.06); height: 10px; border-radius: 999px; overflow: hidden; }
.licbar { height: 100%; background: ${theme.accent}; }
.licnum { text-align: right; color: ${theme.muted}; font-family: 'Menlo', monospace; }
.whylist { display: grid; gap: 12px; }
.whyitem { background: rgba(255,255,255,0.03); padding: 10px 12px; border-radius: 8px; }
.whyname { color: ${theme.text}; margin-bottom: 4px; font-family: 'Menlo', monospace; font-size: 13px; }
.whyitem code { display: block; margin-top: 4px; font-size: 12px; line-height: 1.6; white-space: pre-wrap; word-break: break-all; }
#graph { font-family: 'Menlo', monospace; font-size: 13px; max-height: 540px; overflow: auto; padding: 8px 4px; }
.tnode { padding: 2px 0; }
.thead { cursor: pointer; display: flex; gap: 6px; align-items: center; user-select: none; }
.thead:hover .tlabel { color: ${theme.danger}; }
.ttoggle { color: ${theme.muted}; width: 14px; display: inline-block; }
.tlabel { color: ${theme.text}; }
.kind-dev > .thead .tlabel { color: ${theme.muted}; }
.kind-optional > .thead .tlabel { font-style: italic; }
.tchildren { padding-left: 18px; border-left: 1px solid rgba(255,255,255,0.06); margin-left: 6px; }
.tchildren.collapsed { display: none; }
.tmore { color: ${theme.muted}; padding: 4px 0; }
.remediation { padding-left: 18px; }
.remediation li { margin: 6px 0; }
footer { text-align: center; color: ${theme.muted}; margin-top: 32px; font-size: 13px; }
/* Collectible badges earned */
.achv-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 16px; }
.achv-card { background: rgba(0,0,0,0.35); border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.achv-card.earned { border-color: ${theme.danger}; box-shadow: 0 0 24px rgba(255,45,45,0.18); }
.achv-card.legendary { border-color: #ffd24a; box-shadow: 0 0 24px rgba(255,210,74,0.2); }
.achv-card.locked { opacity: 0.55; }
.achv-head { display: flex; justify-content: space-between; gap: 8px; align-items: center; }
.achv-title { font-family: ${theme.headingFont}; color: ${theme.danger}; font-size: 16px; }
.achv-card.locked .achv-title { color: ${theme.muted}; }
.achv-rarity { font-size: 10px; letter-spacing: 0.22em; text-transform: uppercase; color: ${theme.muted}; }
.achv-reason { font-size: 13px; color: ${theme.text}; opacity: 0.85; }
.achv-svg img { width: 100%; height: auto; border-radius: 6px; background: #000; display: block; }
.achv-snippet { font-family: 'Menlo', monospace; font-size: 11px; color: ${theme.muted}; background: rgba(255,255,255,0.04); border-radius: 4px; padding: 6px 8px; word-break: break-all; }
.achv-section { font-size: 13px; letter-spacing: 0.22em; color: ${theme.muted}; margin: 22px 0 10px; text-transform: uppercase; }
.achv-card.near-miss { border-color: rgba(255,210,74,0.35); background: rgba(40,30,4,0.45); opacity: 0.95; }
.achv-card.near-miss .achv-title { color: #ffd24a; }
.achv-card.locked .achv-title { color: ${theme.muted}; }
.achv-silhouette { aspect-ratio: 4 / 1; background: linear-gradient(180deg, rgba(0,0,0,0.6), rgba(0,0,0,0.3)); border: 1px dashed rgba(255,255,255,0.18); border-radius: 6px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
.achv-silhouette-mark { font-family: ${theme.headingFont}; font-size: 36px; color: rgba(255,255,255,0.18); letter-spacing: 0.1em; }
.achv-silhouette-label { font-family: ${theme.headingFont}; font-size: 11px; letter-spacing: 0.32em; color: ${theme.muted}; }
.achv-card.near-miss .achv-silhouette { border-color: rgba(255,210,74,0.4); }
.achv-card.near-miss .achv-silhouette-mark { color: rgba(255,210,74,0.55); }
.achv-card.near-miss .achv-silhouette-label { color: #ffd24a; }
.achv-progress { list-style: none; padding: 0; margin: 0; display: grid; gap: 4px; font-size: 12px; }
.achv-progress li { display: grid; grid-template-columns: 110px 1fr; gap: 8px; color: ${theme.text}; }
.achv-progress-label { color: ${theme.muted}; letter-spacing: 0.16em; font-size: 10px; text-transform: uppercase; align-self: center; }
.terse-list { display: flex; flex-wrap: wrap; gap: 4px; margin: 0; padding: 0; }
.terse-chip { font-family: 'Menlo', monospace; font-size: 11px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08); border-radius: 4px; padding: 2px 8px; color: ${theme.text}; }
/* Archetype */
.archetype { background: linear-gradient(135deg, ${theme.surface} 0%, rgba(0,0,0,0.5) 100%); border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 22px 24px; margin-bottom: 22px; }
.archetype-title { font-family: ${theme.headingFont}; color: ${theme.danger}; font-size: 28px; letter-spacing: 0.04em; margin: 0 0 10px; }
.archetype-section { color: ${theme.muted}; font-size: 11px; letter-spacing: 0.28em; text-transform: uppercase; margin: 12px 0 4px; }
.archetype p { margin: 0; color: ${theme.text}; }
/* Cursed chain */
.cursed { background: rgba(40,4,4,0.55); border: 1px solid rgba(255,80,80,0.35); border-radius: 12px; padding: 22px 24px; margin-bottom: 22px; }
.cursed-trail { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-family: 'Menlo', monospace; font-size: 14px; margin: 12px 0; }
.cursed-step { background: rgba(0,0,0,0.45); border: 1px solid rgba(255,255,255,0.1); padding: 4px 10px; border-radius: 4px; color: ${theme.text}; }
.cursed-step.has-marks { border-color: ${theme.danger}; color: ${theme.danger}; }
.cursed-marks { font-size: 10px; color: ${theme.muted}; letter-spacing: 0.18em; margin-left: 4px; }
.cursed-arrow { color: ${theme.muted}; }
.cursed-comment { font-style: italic; color: ${theme.danger}; margin-top: 8px; }
/* Blast radius */
.blast-table td.num { font-family: 'Menlo', monospace; text-align: right; color: ${theme.accent}; }
.blast-table td.note { color: ${theme.muted}; font-size: 12px; }
/* Search */
.search { background: ${theme.surface}; border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 22px 24px; margin-bottom: 22px; }
.search input { width: 100%; padding: 10px 14px; background: rgba(0,0,0,0.45); color: ${theme.text}; border: 1px solid rgba(255,255,255,0.12); border-radius: 6px; font-family: 'Menlo', monospace; font-size: 14px; }
.search-results { margin-top: 12px; max-height: 320px; overflow: auto; display: grid; gap: 6px; }
.search-result { background: rgba(0,0,0,0.35); padding: 8px 12px; border-radius: 6px; font-family: 'Menlo', monospace; font-size: 13px; }
.search-result .path { color: ${theme.muted}; font-size: 11px; margin-top: 2px; white-space: pre-wrap; word-break: break-all; }
.search-empty { color: ${theme.muted}; font-style: italic; padding: 8px; }
`;
}

// ── New v2 report sections ───────────────────────────────────────────────

interface SearchEntry {
  key: string;
  name: string;
  version: string;
  paths: string[];
}

/**
 * Precomputed `name@version` index for the client-side search box.
 * Limited to ~600 packages and 1 path per package so the inline JSON
 * stays under tens of kilobytes for huge projects.
 */
function buildSearchIndex(
  result: ScanResult,
  graph: ReturnType<typeof buildGraph>,
  rootPaths: string[]
): SearchEntry[] {
  const seen = new Map<string, SearchEntry>();
  for (const p of result.packages) {
    if (p.isRoot || p.isWorkspace) continue;
    const key = `${p.name}@${p.version}`;
    if (seen.has(key)) continue;
    const why = explainWhy(graph, rootPaths, p.name, {
      version: p.version,
      maxPathsPerMatch: 1,
    });
    const paths = why.paths
      .slice(0, 1)
      .map((path) =>
        path.map((step) => `${step.name}@${step.version}`).join(" → ")
      );
    seen.set(key, { key, name: p.name, version: p.version, paths });
    if (seen.size >= 600) break;
  }
  return [...seen.values()].sort((a, b) =>
    a.name.localeCompare(b.name) || a.version.localeCompare(b.version)
  );
}

function renderAchievementsBlock(
  achievements: AchievementBadge[],
  result: ScanResult,
  score: HorrorScore
): string {
  if (!achievements || achievements.length === 0) return "";
  const earned = achievements.filter((a) => a.earned);
  const locked = achievements.filter((a) => !a.earned);

  // Earned cards: show the actual collectible SVG.
  const earnedCards = earned
    .map((a) => {
      const stateClass = a.rarity === "legendary" ? "earned legendary" : "earned";
      const svgPath = a.svgPath ?? `badges/achievement-${a.id}.svg`;
      const snippet = `![${esc(a.title)}](${esc(svgPath)})`;
      return `<div class="achv-card ${stateClass}">
  <div class="achv-head">
    <div class="achv-title">${esc(a.emoji)} ${esc(a.title)}</div>
    <div class="achv-rarity">${esc(a.rarity)}</div>
  </div>
  <div class="achv-reason">${esc(a.reason)}</div>
  <a class="achv-svg" href="${esc(svgPath)}"><img loading="lazy" src="${esc(svgPath)}" alt="${esc(a.title)} badge"/></a>
  <div class="achv-snippet">${esc(snippet)}</div>
</div>`;
    })
    .join("\n");

  // Near-miss cards: the three closest unearned achievements with concrete progress.
  const nearMisses = collectNearMisses(achievements, result, score, 3);
  const nearMissCards = nearMisses
    .map(
      ({ a, miss }) => `<div class="achv-card near-miss">
  <div class="achv-head">
    <div class="achv-title">${esc(a.emoji)} ${esc(a.title)}</div>
    <div class="achv-rarity">${esc(a.rarity)}</div>
  </div>
  <div class="achv-silhouette">
    <div class="achv-silhouette-mark">?</div>
    <div class="achv-silhouette-label">NEAR MISS</div>
  </div>
  <ul class="achv-progress">
    <li><span class="achv-progress-label">Current</span><span>${esc(miss.current)}</span></li>
    <li><span class="achv-progress-label">Requires</span><span>${esc(miss.requirement)}</span></li>
    <li><span class="achv-progress-label">How to earn</span><span>${esc(miss.howTo)}</span></li>
  </ul>
</div>`
    )
    .join("\n");

  // Locked silhouette cards: no SVG art, just a placeholder.
  const lockedOnly = locked.filter(
    (a) => !nearMisses.some((nm) => nm.a.id === a.id)
  );
  const lockedCards = lockedOnly
    .map(
      (a) => `<div class="achv-card locked">
  <div class="achv-head">
    <div class="achv-title">${esc(a.emoji)} ${esc(a.title)}</div>
    <div class="achv-rarity">${esc(a.rarity)}</div>
  </div>
  <div class="achv-silhouette">
    <div class="achv-silhouette-mark">?</div>
    <div class="achv-silhouette-label">LOCKED</div>
  </div>
  <div class="achv-reason">${esc(a.description)}</div>
</div>`
    )
    .join("\n");

  return `
  <section class="block collectible">
    <h2>Collectible badges earned</h2>
    <p class="muted small">Achievement badges are awarded deterministically from actual scan metrics. ${earned.length} of ${achievements.length} earned for <em>${esc(result.rootName ?? "this project")}</em>.</p>
    ${
      earned.length > 0
        ? `<div class="achv-grid">${earnedCards}</div>`
        : `<p class="muted small">No achievements earned in this scan.</p>`
    }
    ${
      nearMisses.length > 0
        ? `<h3 class="achv-section">Near misses</h3>
    <div class="achv-grid">${nearMissCards}</div>`
        : ""
    }
    ${
      lockedCards
        ? `<h3 class="achv-section">Locked</h3>
    <div class="achv-grid">${lockedCards}</div>`
        : ""
    }
  </section>`;
}

/**
 * Find the closest three unearned achievements. Rules that don't
 * implement `nearMiss` (binary triggers like Left Pad Memorial Edition)
 * are skipped — there is nothing meaningful to display for them.
 */
function collectNearMisses(
  achievements: AchievementBadge[],
  result: ScanResult,
  score: HorrorScore,
  limit: number
): Array<{ a: AchievementBadge; miss: NearMiss }> {
  const out: Array<{ a: AchievementBadge; miss: NearMiss }> = [];
  for (const a of achievements) {
    if (a.earned) continue;
    const rule = ACHIEVEMENT_RULES.find((r) => r.id === a.id);
    if (!rule || !rule.nearMiss) continue;
    const miss = rule.nearMiss(result, score);
    if (!miss || miss.distance <= 0) continue;
    out.push({ a, miss });
  }
  out.sort((x, y) => x.miss.distance - y.miss.distance || x.a.id.localeCompare(y.a.id));
  return out.slice(0, limit);
}

function renderArchetypeBlock(a: ArchetypeVerdict): string {
  return `
  <section class="archetype">
    <div class="archetype-section">Dependency archetype</div>
    <h2 class="archetype-title">${esc(a.title)}</h2>
    <div class="archetype-section">Why</div>
    <p>${esc(a.reason)}</p>
    <div class="archetype-section">Survival advice</div>
    <p>${esc(a.advice)}</p>
  </section>`;
}

function renderCursedChainBlock(chain: CursedChain | null): string {
  if (!chain || chain.steps.length <= 1) return "";
  const steps = chain.steps
    .map((step, i) => {
      const isLast = i === chain.steps.length - 1;
      const cls = step.marks.length > 0 ? "cursed-step has-marks" : "cursed-step";
      const marks = step.marks.length > 0 ? `<span class="cursed-marks">${esc(step.marks.join(" · "))}</span>` : "";
      return `<span class="${cls}">${esc(step.name)}@${esc(step.version)}${marks}</span>${
        isLast ? "" : '<span class="cursed-arrow">→</span>'
      }`;
    })
    .join("");
  return `
  <section class="cursed">
    <h2 style="color:${"#ff6a6a"}">Most cursed dependency chain</h2>
    <p class="muted small">Risk-weighted path from a workspace root through every install script, suspicious name, duplicate, and deprecated package. Weight ${chain.weight}.</p>
    <div class="cursed-trail">${steps}</div>
    <p class="cursed-comment">${esc(chain.comment)}</p>
  </section>`;
}

function renderBlastRadiusBlock(entries: BlastRadiusEntry[]): string {
  if (entries.length === 0) return "";
  const rows = entries
    .map(
      (e) => `<tr>
  <td class="name">${esc(e.name)}</td>
  <td>${esc(e.version)}</td>
  <td class="num">${e.exclusiveTransitives}</td>
  <td class="num">${e.exclusiveDuplicateGroups}</td>
  <td class="num">${e.exclusiveInstallScripts}</td>
  <td class="num">${e.exclusiveSuspicious}</td>
  <td class="num">${e.approxScoreContribution}</td>
  <td class="note">Removing <strong>${esc(e.name)}</strong> would eliminate ${e.exclusiveTransitives} package${e.exclusiveTransitives === 1 ? "" : "s"}, ${e.exclusiveDuplicateGroups} duplicate group${e.exclusiveDuplicateGroups === 1 ? "" : "s"}, ${e.exclusiveInstallScripts} install script${e.exclusiveInstallScripts === 1 ? "" : "s"}.</td>
</tr>`
    )
    .join("");
  return `
  <section class="block">
    <h2>Single package blast radius</h2>
    <p class="muted small">For each direct dependency: how many packages, duplicate groups, and install scripts are reachable <em>exclusively</em> through it. Removing a dep would delete its exclusive set.</p>
    <table class="blast-table">
      <thead>
        <tr><th>Name</th><th>Version</th><th>Pkgs</th><th>Dups</th><th>Scripts</th><th>Suspicious</th><th>~Pts</th><th>Removing this would…</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  </section>`;
}

function renderSearchBlock(): string {
  return `
  <section class="search">
    <h2>How did we get here?</h2>
    <p class="muted small">Search for any package in the dependency tree. The path back to a workspace root is precomputed; no server required.</p>
    <input id="pkg-search" type="search" placeholder="Search packages — e.g. lodash" autocomplete="off" spellcheck="false" />
    <div id="pkg-results" class="search-results"></div>
  </section>`;
}

function searchRendererJs(): string {
  // Self-contained client search. Indexed array is iterated linearly —
  // even at 600 entries each keystroke is well under a millisecond.
  return `
const searchEl = document.getElementById('pkg-search');
const resultsEl = document.getElementById('pkg-results');
function escapeHtml(s){return String(s).replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function runSearch(q){
  if (!resultsEl) return;
  const norm = (q||'').trim().toLowerCase();
  if (!norm) { resultsEl.innerHTML = '<div class="search-empty">Start typing a package name to see how it ended up in your tree.</div>'; return; }
  const matches = PACKAGE_INDEX.filter((p) => p.name.toLowerCase().includes(norm) || p.key.toLowerCase().includes(norm)).slice(0, 40);
  if (matches.length === 0) { resultsEl.innerHTML = '<div class="search-empty">No matching packages.</div>'; return; }
  resultsEl.innerHTML = matches.map((m) => {
    const path = m.paths[0] ? '<div class="path">' + escapeHtml(m.paths[0]) + '</div>' : '<div class="path">(workspace-linked or root)</div>';
    return '<div class="search-result"><div>' + escapeHtml(m.name) + '@' + escapeHtml(m.version) + '</div>' + path + '</div>';
  }).join('');
}
if (searchEl) {
  searchEl.addEventListener('input', (e) => runSearch(e.target.value));
  runSearch('');
}
`;
}
