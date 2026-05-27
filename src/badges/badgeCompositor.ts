import type { FilmTheme, MotifId, ResolvedPalette, VisualThemeId } from "./filmThemes.js";

/**
 * 1200x300 collectible badge compositor.
 *
 * Produces a single, self-contained SVG string per classification. No
 * external assets, no fonts required, no canvas — just `<svg>`, paths,
 * gradients, masks, filters and patterns.
 *
 * Visual target: "tiny collectible horror poster / VHS sticker", not a
 * shields.io stripe.
 *
 * The compositor is split into:
 *   - Layout shells (one per {@link FilmTheme.layout}).
 *   - Reusable SVG primitives (CRT panel, BBFC certificate strip,
 *     warning tape, parchment scroll, cosmic void, ...).
 *   - A pure-SVG motif library (zombie hand, biohazard, puzzle box, ...).
 *
 * Every output is deterministic: identical inputs produce byte-identical
 * SVG. SVG ids are namespaced by `score` so multiple badges can sit in
 * the same HTML document without clashing defs.
 */

export const BADGE_WIDTH = 1200;
export const BADGE_HEIGHT = 300;

export interface ComposeOptions {
  /** Override the small brand label in the score panel. Default `depocalypse`. */
  brandLabel?: string;
  /** True for a muted, embossed "locked" rendering. */
  locked?: boolean;
  /** Override the score displayed on the right (used for the current scan). */
  displayScore?: number;
}

/** Compose a unique SVG badge for a film theme. */
export function composeBadge(theme: FilmTheme, options: ComposeOptions = {}): string {
  const brand = options.brandLabel ?? "depocalypse";
  const locked = Boolean(options.locked);
  const displayScore = options.displayScore ?? theme.score;
  const ns = `b${theme.score}`;

  const inner = pickLayout(theme, displayScore, brand, ns, locked);
  const grain = filmGrainFilter(ns, theme.distress);
  const ariaLabel = `Depocalypse classification ${displayScore} — ${theme.title}${locked ? " (locked)" : ""}`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${BADGE_WIDTH}" height="${BADGE_HEIGHT}" viewBox="0 0 ${BADGE_WIDTH} ${BADGE_HEIGHT}" role="img" aria-label="${escAttr(ariaLabel)}">
  <title>${escText(ariaLabel)}</title>
  <desc>${escText(`${theme.title} — ${theme.subtitle}. ${theme.description}`)}</desc>
  <defs>
    ${grain}
    ${sharedDefs(ns, theme)}
  </defs>
  <g${locked ? ' opacity="0.55" filter="grayscale(60%)"' : ""}>
    ${inner}
    ${locked ? lockedOverlay() : ""}
  </g>
</svg>`;
}

// ── Layout dispatcher ────────────────────────────────────────────────────

function pickLayout(
  theme: FilmTheme,
  displayScore: number,
  brand: string,
  ns: string,
  locked: boolean
): string {
  switch (theme.visualThemeId) {
    case "crt-terminal":
      return layoutCrtTerminal(theme, displayScore, brand, ns);
    case "police-evidence":
      return layoutPoliceEvidence(theme, displayScore, brand, ns);
    case "pub-sign-neon":
      return layoutPubSignNeon(theme, displayScore, brand, ns);
    case "vhs-rental-sticker":
      return layoutVhsRentalSticker(theme, displayScore, brand, ns);
    case "bbfc-certificate":
    case "public-information":
      return layoutPublicInformation(theme, displayScore, brand, ns);
    case "crimson-poster":
      return layoutCrimsonPoster(theme, displayScore, brand, ns);
    case "folk-parchment":
      return layoutFolkParchment(theme, displayScore, brand, ns);
    case "infection-warning":
      return layoutInfectionWarning(theme, displayScore, brand, ns);
    case "cosmic-void":
      return layoutCosmicVoid(theme, displayScore, brand, ns);
    case "industrial-failure-plate":
      return layoutIndustrialPlate(theme, displayScore, brand, ns, locked);
    case "nuclear-warning":
      return layoutNuclearWarning(theme, displayScore, brand, ns);
    case "battered-tape-spine":
      return layoutTapeSpine(theme, displayScore, brand, ns);
    case "military-ration":
      return layoutMilitaryRation(theme, displayScore, brand, ns);
    case "puzzle-box":
      return layoutPuzzleBox(theme, displayScore, brand, ns);
    case "cave-map":
      return layoutCaveMap(theme, displayScore, brand, ns);
    default:
      return layoutVhsRentalSticker(theme, displayScore, brand, ns);
  }
}

// ── Shared scaffolding ───────────────────────────────────────────────────

function sharedDefs(ns: string, theme: FilmTheme): string {
  const p = theme.palette;
  return `
    <linearGradient id="${ns}-bgshade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${p.background}" stop-opacity="1"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.35"/>
    </linearGradient>
    <linearGradient id="${ns}-glass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.16"/>
      <stop offset="0.5" stop-color="#fff" stop-opacity="0.02"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.25"/>
    </linearGradient>
    <pattern id="${ns}-scanlines" patternUnits="userSpaceOnUse" width="3" height="3">
      <rect width="3" height="3" fill="transparent"/>
      <rect width="3" height="1" fill="#000" fill-opacity="0.35"/>
    </pattern>
    <pattern id="${ns}-halftone" patternUnits="userSpaceOnUse" width="6" height="6">
      <circle cx="3" cy="3" r="1.1" fill="${p.accent}" fill-opacity="0.18"/>
    </pattern>
    <pattern id="${ns}-rust" patternUnits="userSpaceOnUse" width="40" height="40">
      <circle cx="6" cy="9" r="2" fill="#7a3a10" fill-opacity="0.55"/>
      <circle cx="22" cy="30" r="3" fill="#5a2a08" fill-opacity="0.55"/>
      <circle cx="33" cy="14" r="1.5" fill="#a85a2a" fill-opacity="0.4"/>
      <circle cx="14" cy="22" r="1" fill="#3a1a08" fill-opacity="0.5"/>
    </pattern>
    <pattern id="${ns}-tape" patternUnits="userSpaceOnUse" width="80" height="80" patternTransform="rotate(-12)">
      <rect width="80" height="80" fill="${p.surface}"/>
      <rect x="0" y="0" width="40" height="80" fill="#0a0a0a"/>
    </pattern>
    <pattern id="${ns}-parchment" patternUnits="userSpaceOnUse" width="80" height="80">
      <rect width="80" height="80" fill="${p.surface}"/>
      <path d="M0 20 Q20 22 40 18 T80 22" stroke="#8a6a3a" stroke-opacity="0.18" fill="none" stroke-width="0.6"/>
      <path d="M0 55 Q25 50 50 60 T80 55" stroke="#8a6a3a" stroke-opacity="0.14" fill="none" stroke-width="0.4"/>
    </pattern>
    <radialGradient id="${ns}-glow" cx="50%" cy="50%" r="60%">
      <stop offset="0" stop-color="${p.accent}" stop-opacity="0.6"/>
      <stop offset="0.6" stop-color="${p.accent}" stop-opacity="0.08"/>
      <stop offset="1" stop-color="${p.accent}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${ns}-vignette" cx="50%" cy="50%" r="75%">
      <stop offset="0.55" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.55"/>
    </radialGradient>
    <clipPath id="${ns}-clip"><rect width="${BADGE_WIDTH}" height="${BADGE_HEIGHT}" rx="14" ry="14"/></clipPath>`;
}

function filmGrainFilter(ns: string, distress: number): string {
  const baseFreq = (0.6 + distress / 200).toFixed(3);
  const opacity = Math.min(0.55, 0.05 + distress / 220).toFixed(3);
  return `
    <filter id="${ns}-grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="${baseFreq}" numOctaves="2" seed="${distress}" stitchTiles="stitch"/>
      <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${opacity} 0"/>
      <feComposite in2="SourceGraphic" operator="in"/>
    </filter>
    <filter id="${ns}-emboss">
      <feGaussianBlur stdDeviation="0.6"/>
    </filter>`;
}

function lockedOverlay(): string {
  return `
    <g pointer-events="none">
      <rect width="${BADGE_WIDTH}" height="${BADGE_HEIGHT}" fill="#000" fill-opacity="0.45"/>
      <g transform="translate(${BADGE_WIDTH / 2 - 60} ${BADGE_HEIGHT / 2 - 60})" stroke="#cfcfd6" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <rect x="20" y="56" width="80" height="60" rx="6" fill="#1c1c20" stroke="#cfcfd6"/>
        <path d="M40 56 V40 a20 20 0 0 1 40 0 V56"/>
        <circle cx="60" cy="86" r="6" fill="#cfcfd6" stroke="none"/>
      </g>
      <text x="${BADGE_WIDTH / 2}" y="${BADGE_HEIGHT - 30}" text-anchor="middle" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="22" letter-spacing="0.4em" fill="#cfcfd6" fill-opacity="0.85" font-weight="700">[ LOCKED ]</text>
    </g>`;
}

// ── Layout: art-left poster (default cinematic) ──────────────────────────

function layoutArtLeftCinematic(
  theme: FilmTheme,
  displayScore: number,
  brand: string,
  ns: string,
  /** Override art-panel background (a primitive can supply itself). */
  artBg: string,
  /** Inner SVG content rendered inside the art panel (icon/motif). */
  artContent: string,
  /** Optional override title-block background. */
  titleBg?: string,
  /** Optional decoration ribbon rendered at the bottom of the badge. */
  ribbon?: string
): string {
  const p = theme.palette;
  const stamp = stampBlock(theme, ns, 24, 24);
  const scorePanel = scoreColumn(theme, displayScore, brand, ns);
  const titleBlock = titleColumn(theme, ns, 380, 0, 580, BADGE_HEIGHT, titleBg);
  return `
    <g clip-path="url(#${ns}-clip)">
      <rect width="${BADGE_WIDTH}" height="${BADGE_HEIGHT}" fill="url(#${ns}-bgshade)"/>
      <!-- Art panel -->
      <g>
        <rect width="380" height="${BADGE_HEIGHT}" fill="${artBg}"/>
        ${patternOverlay(ns, theme.patternDensity, "left")}
        ${artContent}
        <rect width="380" height="${BADGE_HEIGHT}" fill="url(#${ns}-vignette)"/>
        ${stamp}
      </g>
      ${titleBlock}
      ${scorePanel}
      ${ribbon ?? ""}
      <rect width="${BADGE_WIDTH}" height="${BADGE_HEIGHT}" fill="url(#${ns}-glass)" pointer-events="none"/>
    </g>
    <rect width="${BADGE_WIDTH}" height="${BADGE_HEIGHT}" rx="14" ry="14" fill="none" stroke="${p.accent}" stroke-opacity="0.35" stroke-width="2"/>
    <!-- Grain layer kept outside the main clip for crispness on text. -->
    <rect width="${BADGE_WIDTH}" height="${BADGE_HEIGHT}" rx="14" ry="14" fill="#000" filter="url(#${ns}-grain)" pointer-events="none"/>`;
}

function patternOverlay(ns: string, density: number, where: "left" | "full" | "right"): string {
  if (density < 20) return "";
  const opacity = Math.min(0.4, density / 250).toFixed(2);
  const rect =
    where === "left"
      ? `<rect width="380" height="${BADGE_HEIGHT}" fill="url(#${ns}-scanlines)" opacity="${opacity}"/>`
      : where === "right"
      ? `<rect x="960" width="240" height="${BADGE_HEIGHT}" fill="url(#${ns}-scanlines)" opacity="${opacity}"/>`
      : `<rect width="${BADGE_WIDTH}" height="${BADGE_HEIGHT}" fill="url(#${ns}-scanlines)" opacity="${opacity}"/>`;
  return rect;
}

function titleColumn(
  theme: FilmTheme,
  ns: string,
  x: number,
  y: number,
  w: number,
  h: number,
  bg?: string
): string {
  const p = theme.palette;
  const title = theme.title.toUpperCase();
  const titleSize = title.length > 24 ? 36 : title.length > 16 ? 44 : 54;
  const subtitle = theme.subtitle.toUpperCase();
  // Native SVG text wrap — chosen because GitHub renders embedded SVGs
  // via <img> which strips <foreignObject> for security.
  const descLines = wrapText(theme.description, 56);
  const descY = 68 + titleSize + 50;
  return `
    <g transform="translate(${x} ${y})">
      ${bg ? `<rect width="${w}" height="${h}" fill="${bg}"/>` : ""}
      <text x="34" y="56" font-family="ui-monospace,'Courier New',Menlo,monospace" font-size="12" letter-spacing="0.42em" fill="${p.accent}">DEPOCALYPSE · CLASSIFICATION ${String(theme.score).padStart(3, "0")}</text>
      <line x1="34" y1="68" x2="${w - 34}" y2="68" stroke="${p.accent}" stroke-opacity="0.45" stroke-width="1"/>
      <text x="34" y="${68 + titleSize + 16}" font-family="Georgia,'Times New Roman',serif" font-size="${titleSize}" font-weight="700" fill="${p.text}" letter-spacing="0.02em">${escText(title)}</text>
      <text x="34" y="${68 + titleSize + 16 + 28}" font-family="ui-sans-serif,system-ui,Helvetica,Arial,sans-serif" font-size="16" font-weight="600" fill="${p.danger}" letter-spacing="0.18em">${escText(subtitle)}</text>
      <text x="34" y="${descY}" font-family="Georgia,'Times New Roman',serif" font-size="14" fill="${p.muted}" letter-spacing="0.01em">
        ${descLines
          .slice(0, 3)
          .map(
            (line, i) =>
              `<tspan x="34" dy="${i === 0 ? 0 : 18}">${escText(line)}</tspan>`
          )
          .join("")}
      </text>
    </g>`;
}

/**
 * Greedy word-wrap to a maximum character width per line. Pure CPU,
 * deterministic. We treat hyphenated words as a single token to avoid
 * splitting "Brit-ish".
 */
function wrapText(s: string, maxChars: number): string[] {
  const words = s.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (current.length === 0) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current.length > 0) lines.push(current);
  // Guarantee at least one line so the SVG renders something even on empty input.
  return lines.length > 0 ? lines : [""];
}

function scoreColumn(
  theme: FilmTheme,
  displayScore: number,
  brand: string,
  ns: string
): string {
  const p = theme.palette;
  const x = 960;
  const w = 240;
  return `
    <g transform="translate(${x} 0)">
      <rect width="${w}" height="${BADGE_HEIGHT}" fill="${p.surface}"/>
      <rect width="${w}" height="${BADGE_HEIGHT}" fill="url(#${ns}-halftone)" opacity="0.6"/>
      <rect width="${w}" height="${BADGE_HEIGHT}" fill="url(#${ns}-vignette)"/>
      <rect x="0" y="0" width="6" height="${BADGE_HEIGHT}" fill="${p.accent}"/>
      <text x="${w / 2}" y="56" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="11" letter-spacing="0.45em" fill="${p.accent}">SCORE</text>
      <text x="${w / 2}" y="172" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-size="148" font-weight="700" fill="${p.text}" letter-spacing="-0.02em">${String(Math.max(0, Math.min(101, displayScore))).padStart(2, "0")}</text>
      <text x="${w / 2}" y="200" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="12" letter-spacing="0.4em" fill="${p.muted}">/ 100 · LOWER BETTER</text>
      ${certificateStrip(theme, ns, w / 2, 234)}
      <text x="${w / 2}" y="${BADGE_HEIGHT - 14}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="10" letter-spacing="0.35em" fill="${p.muted}">${escText(brand.toUpperCase())}</text>
    </g>`;
}

function certificateStrip(theme: FilmTheme, ns: string, cx: number, cy: number): string {
  const p = theme.palette;
  const bg = theme.certificate === "REFUSED" ? p.danger : p.accent;
  const fg = theme.certificate === "REFUSED" ? "#fff" : pickContrast(bg);
  const txt = theme.certificate;
  const w = 90;
  const h = 26;
  return `
    <g transform="translate(${cx - w / 2} ${cy - h / 2})">
      <rect width="${w}" height="${h}" fill="${bg}" rx="3" ry="3"/>
      <text x="${w / 2}" y="${h / 2 + 5}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="15" letter-spacing="0.3em" fill="${fg}">${escText(txt)}</text>
    </g>
    <text x="${cx}" y="${cy + 28}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="9" letter-spacing="0.3em" fill="${p.muted}">${escText(theme.rarity.toUpperCase())}</text>`;
}

function stampBlock(theme: FilmTheme, ns: string, x: number, y: number): string {
  if (!theme.stamp) return "";
  const txt = theme.stamp.toUpperCase();
  const w = 240;
  const h = 38;
  const tilt = -6 + ((theme.score * 17) % 9);
  return `
    <g transform="translate(${x} ${y}) rotate(${tilt})">
      <rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="${theme.palette.stamp}" stroke-width="2.5" stroke-opacity="0.85"/>
      <rect x="3" y="3" width="${w - 6}" height="${h - 6}" fill="none" stroke="${theme.palette.stamp}" stroke-width="1" stroke-opacity="0.4"/>
      <text x="${w / 2}" y="${h / 2 + 6}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="18" letter-spacing="0.25em" fill="${theme.palette.stamp}" fill-opacity="0.9">${escText(txt)}</text>
    </g>`;
}

// ── Specific layouts ────────────────────────────────────────────────────

function layoutCrtTerminal(theme: FilmTheme, displayScore: number, brand: string, ns: string): string {
  const p = theme.palette;
  const artBg = "#04140a";
  const motif = renderMotif(theme.motif, p, 190, 150);
  const lines = [
    "> depocalypse --scan",
    "[ ok ] manifests       parsed",
    "[ ok ] lockfile        parsed",
    "[ ok ] dependency tree clean",
    "[ ok ] residual horror neg",
    "> ./classify --rare",
  ];
  const terminalText = lines
    .map(
      (l, i) =>
        `<text x="20" y="${50 + i * 22}" font-family="ui-monospace,Menlo,monospace" font-size="13" fill="${p.accent}" fill-opacity="${i === 0 ? 0.95 : 0.7}">${escText(l)}</text>`
    )
    .join("");
  const artContent = `
    <g>
      <rect x="14" y="14" width="352" height="272" fill="#031a0a" stroke="${p.accent}" stroke-opacity="0.4" stroke-width="1"/>
      <rect x="14" y="14" width="352" height="272" fill="url(#${ns}-scanlines)" opacity="0.35"/>
      ${terminalText}
      <g transform="translate(${motif.x} ${motif.y})">${motif.svg}</g>
      <circle cx="40" cy="278" r="3" fill="${p.danger}"/>
      <text x="50" y="282" font-family="ui-monospace,Menlo,monospace" font-size="10" fill="${p.muted}">REC</text>
    </g>`;
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent);
}

function layoutPoliceEvidence(theme: FilmTheme, displayScore: number, brand: string, ns: string): string {
  const p = theme.palette;
  const artBg = p.surface;
  const motif = renderMotif(theme.motif, p, 190, 150);
  const artContent = `
    <g>
      <rect x="0" y="0" width="380" height="36" fill="${p.accent}"/>
      <text x="20" y="24" font-family="ui-monospace,Menlo,monospace" font-size="14" letter-spacing="0.3em" fill="#ffffff">EVIDENCE NO. ${String(theme.score).padStart(4, "0")}</text>
      <rect x="0" y="${BADGE_HEIGHT - 36}" width="380" height="36" fill="${p.danger}"/>
      <text x="20" y="${BADGE_HEIGHT - 12}" font-family="ui-monospace,Menlo,monospace" font-size="13" letter-spacing="0.3em" fill="#ffffff">DO NOT CROSS · LINE — POLICE · LINE</text>
      <g transform="translate(${motif.x} ${motif.y + 6})">${motif.svg}</g>
      <g font-family="Georgia,'Times New Roman',serif" fill="${p.text}" opacity="0.65">
        <text x="20" y="62" font-size="11" letter-spacing="0.2em">CASE TYPE</text>
        <text x="20" y="80" font-size="14" font-weight="700">DEPENDENCY HORROR</text>
        <text x="20" y="110" font-size="11" letter-spacing="0.2em">DATE</text>
        <text x="20" y="128" font-size="14" font-weight="700">PARISH</text>
      </g>
    </g>`;
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent);
}

function layoutPubSignNeon(theme: FilmTheme, displayScore: number, brand: string, ns: string): string {
  const p = theme.palette;
  const artBg = p.background;
  const motif = renderMotif(theme.motif, p, 190, 150);
  const artContent = `
    <g>
      <rect x="0" y="0" width="380" height="${BADGE_HEIGHT}" fill="url(#${ns}-glow)"/>
      <ellipse cx="190" cy="${BADGE_HEIGHT - 30}" rx="170" ry="14" fill="${p.accent}" opacity="0.18"/>
      <g transform="translate(${motif.x} ${motif.y})">${motif.svg}</g>
      <g font-family="Georgia,'Times New Roman',serif" text-anchor="middle">
        <text x="190" y="56" font-size="20" letter-spacing="0.18em" fill="${p.accent}" filter="url(#${ns}-emboss)">— THE —</text>
        <text x="190" y="${BADGE_HEIGHT - 56}" font-size="22" letter-spacing="0.32em" fill="${p.accent}">FREE HOUSE</text>
      </g>
    </g>`;
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent);
}

function layoutVhsRentalSticker(theme: FilmTheme, displayScore: number, brand: string, ns: string): string {
  const p = theme.palette;
  const artBg = p.surface;
  const motif = renderMotif(theme.motif, p, 190, 150);
  const artContent = `
    <g>
      <rect x="0" y="0" width="380" height="${BADGE_HEIGHT}" fill="${p.background}"/>
      <rect x="18" y="18" width="344" height="264" fill="${p.surface}" rx="4" ry="4"/>
      <rect x="18" y="18" width="344" height="40" fill="${p.accent}"/>
      <text x="32" y="44" font-family="ui-monospace,Menlo,monospace" font-size="13" letter-spacing="0.35em" fill="#0a0a0a">RENTAL · BE KIND, REWIND</text>
      <g transform="translate(${motif.x} ${motif.y + 10})">${motif.svg}</g>
      <g font-family="ui-monospace,Menlo,monospace" font-size="11" fill="${p.muted}">
        <text x="34" y="${BADGE_HEIGHT - 60}">RETURN BY: ${escText(rentalDueDate(theme.score))}</text>
        <text x="34" y="${BADGE_HEIGHT - 42}">SHELF: ${escText(shelfCode(theme.score))}</text>
        <text x="34" y="${BADGE_HEIGHT - 24}">NIGHT: 1 · LATE: 50p</text>
      </g>
    </g>`;
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent);
}

function layoutPublicInformation(theme: FilmTheme, displayScore: number, brand: string, ns: string): string {
  const p = theme.palette;
  const motif = renderMotif(theme.motif, p, 190, 150);
  const artBg = p.surface;
  const artContent = `
    <g>
      <rect x="0" y="0" width="380" height="36" fill="${p.accent}"/>
      <text x="190" y="24" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="14" letter-spacing="0.4em" fill="${p.surface}">CIVIL DEFENCE</text>
      <g transform="translate(${motif.x} ${motif.y + 4})">${motif.svg}</g>
      <text x="190" y="${BADGE_HEIGHT - 34}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-size="13" letter-spacing="0.2em" fill="${p.text}">CIVIL DEFENCE · LEAFLET ${String(theme.score).padStart(2, "0")}</text>
      <line x1="20" y1="${BADGE_HEIGHT - 18}" x2="360" y2="${BADGE_HEIGHT - 18}" stroke="${p.text}" stroke-opacity="0.4"/>
    </g>`;
  // Title block uses the parchment-style surface to match the leaflet.
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent, p.background);
}

function layoutFolkParchment(theme: FilmTheme, displayScore: number, brand: string, ns: string): string {
  const p = theme.palette;
  const motif = renderMotif(theme.motif, p, 190, 150);
  const artBg = "transparent";
  const artContent = `
    <g>
      <rect x="0" y="0" width="380" height="${BADGE_HEIGHT}" fill="url(#${ns}-parchment)"/>
      <g transform="translate(${motif.x} ${motif.y})">${motif.svg}</g>
      <text x="190" y="46" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-style="italic" font-size="14" fill="${p.accent}">— BY ORDER OF THE PARISH —</text>
      <text x="190" y="${BADGE_HEIGHT - 28}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-size="13" letter-spacing="0.25em" fill="${p.muted}">SUMMER ISLE · NOTICE</text>
    </g>`;
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent, p.background);
}

function layoutInfectionWarning(theme: FilmTheme, displayScore: number, brand: string, ns: string): string {
  const p = theme.palette;
  const motif = renderMotif(theme.motif, p, 190, 150);
  const artBg = p.background;
  const tapeStripe = `
    <g>
      <rect x="0" y="0" width="380" height="44" fill="url(#${ns}-tape)"/>
      <rect x="0" y="${BADGE_HEIGHT - 44}" width="380" height="44" fill="url(#${ns}-tape)"/>
      <text x="190" y="28" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="14" letter-spacing="0.5em" fill="${p.danger}">BIOHAZARD · QUARANTINE</text>
      <text x="190" y="${BADGE_HEIGHT - 18}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="13" letter-spacing="0.45em" fill="${p.danger}">RAGE · DO NOT INSTALL</text>
    </g>`;
  const artContent = `
    <g>
      <rect x="0" y="44" width="380" height="${BADGE_HEIGHT - 88}" fill="${p.surface}"/>
      ${tapeStripe}
      <g transform="translate(${motif.x} ${motif.y - 4})">${motif.svg}</g>
    </g>`;
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent);
}

function layoutCosmicVoid(theme: FilmTheme, displayScore: number, brand: string, ns: string): string {
  const p = theme.palette;
  const artBg = "#01000a";
  const stars = starField(ns, theme.score, 50);
  const motif = renderMotif(theme.motif, p, 190, 150);
  const artContent = `
    <g>
      ${stars}
      <circle cx="190" cy="150" r="120" fill="url(#${ns}-glow)"/>
      <g transform="translate(${motif.x} ${motif.y})">${motif.svg}</g>
      <text x="190" y="${BADGE_HEIGHT - 22}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="11" letter-spacing="0.4em" fill="${p.muted}">EVENT · 0x${String(theme.score).padStart(2, "0")}</text>
    </g>`;
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent);
}

function layoutIndustrialPlate(
  theme: FilmTheme,
  displayScore: number,
  brand: string,
  ns: string,
  _locked: boolean
): string {
  const p = theme.palette;
  const artBg = p.surface;
  const motif = renderMotif(theme.motif, p, 190, 150);
  const rivets = [12, 60, 320, 368]
    .map((x) =>
      [16, 284].map((y) => `<circle cx="${x}" cy="${y}" r="5" fill="#3a2a18" stroke="#160c08" stroke-width="1.5"/>`).join("")
    )
    .join("");
  const artContent = `
    <g>
      <rect x="0" y="0" width="380" height="${BADGE_HEIGHT}" fill="${p.surface}"/>
      <rect x="0" y="0" width="380" height="${BADGE_HEIGHT}" fill="url(#${ns}-rust)" opacity="0.55"/>
      ${rivets}
      <g transform="translate(${motif.x} ${motif.y})">${motif.svg}</g>
      <text x="190" y="${BADGE_HEIGHT - 22}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="14" letter-spacing="0.35em" fill="${p.danger}">REFUSED · CANNOT BE REPAIRED</text>
    </g>`;
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent);
}

function layoutNuclearWarning(theme: FilmTheme, displayScore: number, brand: string, ns: string): string {
  const p = theme.palette;
  const motif = renderMotif("nuclear-trefoil", p, 190, 150);
  const artBg = p.surface;
  const stripe = (y: number) =>
    `<rect x="0" y="${y}" width="380" height="20" fill="${p.danger}"/>`;
  const artContent = `
    <g>
      ${stripe(0)}
      ${stripe(BADGE_HEIGHT - 20)}
      <text x="190" y="14" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="11" letter-spacing="0.45em" fill="#fff">FALLOUT · DO NOT ENTER</text>
      <text x="190" y="${BADGE_HEIGHT - 6}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="11" letter-spacing="0.45em" fill="#fff">NO RECOVERY PLAN</text>
      <g transform="translate(${motif.x} ${motif.y})">${motif.svg}</g>
    </g>`;
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent);
}

function layoutTapeSpine(theme: FilmTheme, displayScore: number, brand: string, ns: string): string {
  const p = theme.palette;
  const motif = renderMotif(theme.motif, p, 190, 150);
  const artBg = p.background;
  const artContent = `
    <g>
      <rect x="20" y="20" width="340" height="260" fill="${p.surface}" rx="4" ry="4"/>
      <rect x="20" y="20" width="340" height="48" fill="${p.accent}"/>
      <text x="190" y="50" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="20" letter-spacing="0.35em" fill="#0a0a0a">VHS</text>
      <g transform="translate(${motif.x} ${motif.y + 4})">${motif.svg}</g>
      <text x="190" y="${BADGE_HEIGHT - 32}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="11" letter-spacing="0.4em" fill="${p.muted}">SPINE LABEL · TRACKING UNSTABLE</text>
    </g>`;
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent);
}

function layoutCrimsonPoster(theme: FilmTheme, displayScore: number, brand: string, ns: string): string {
  const p = theme.palette;
  const motif = renderMotif(theme.motif, p, 190, 150);
  const artBg = p.background;
  const artContent = `
    <g>
      <rect x="0" y="0" width="380" height="${BADGE_HEIGHT}" fill="${p.background}"/>
      <ellipse cx="190" cy="150" rx="160" ry="120" fill="url(#${ns}-glow)"/>
      <g transform="translate(${motif.x} ${motif.y})">${motif.svg}</g>
      <text x="190" y="${BADGE_HEIGHT - 24}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-style="italic" font-size="14" letter-spacing="0.18em" fill="${p.accent}">A HAMMER PRESENTATION</text>
    </g>`;
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent);
}

function layoutMilitaryRation(theme: FilmTheme, displayScore: number, brand: string, ns: string): string {
  const p = theme.palette;
  const motif = renderMotif(theme.motif, p, 190, 150);
  const artBg = p.surface;
  const artContent = `
    <g>
      <rect x="0" y="0" width="380" height="${BADGE_HEIGHT}" fill="${p.surface}"/>
      <rect x="0" y="36" width="380" height="2" fill="${p.accent}" opacity="0.6"/>
      <rect x="0" y="${BADGE_HEIGHT - 38}" width="380" height="2" fill="${p.accent}" opacity="0.6"/>
      <text x="20" y="24" font-family="ui-monospace,Menlo,monospace" font-size="13" letter-spacing="0.4em" fill="${p.accent}">FIELD ISSUE · 24HR PACK</text>
      <g transform="translate(${motif.x} ${motif.y + 4})">${motif.svg}</g>
      <text x="20" y="${BADGE_HEIGHT - 16}" font-family="ui-monospace,Menlo,monospace" font-size="11" letter-spacing="0.35em" fill="${p.muted}">LOT ${escText(lotCode(theme.score))} · NTO/${escText(String(theme.score).padStart(3, "0"))}</text>
    </g>`;
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent);
}

function layoutPuzzleBox(theme: FilmTheme, displayScore: number, brand: string, ns: string): string {
  const p = theme.palette;
  const motif = renderMotif("puzzle-cube", p, 190, 150);
  const artBg = p.surface;
  const artContent = `
    <g>
      <rect x="0" y="0" width="380" height="${BADGE_HEIGHT}" fill="${p.surface}"/>
      <rect x="0" y="0" width="380" height="${BADGE_HEIGHT}" fill="url(#${ns}-halftone)" opacity="0.5"/>
      <g transform="translate(${motif.x} ${motif.y})">${motif.svg}</g>
      <text x="190" y="46" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-style="italic" font-size="14" fill="${p.accent}">— THE LAMENT CONFIGURATION —</text>
      <text x="190" y="${BADGE_HEIGHT - 24}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-size="12" letter-spacing="0.4em" fill="${p.muted}">PUZZLE SOLVED</text>
    </g>`;
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent);
}

function layoutCaveMap(theme: FilmTheme, displayScore: number, brand: string, ns: string): string {
  const p = theme.palette;
  const motif = renderMotif("cave-headlamp", p, 190, 150);
  const artBg = p.background;
  const artContent = `
    <g>
      <rect x="0" y="0" width="380" height="${BADGE_HEIGHT}" fill="${p.background}"/>
      <path d="M0 110 Q60 80 110 100 T220 90 T360 120 V200 Q300 220 240 200 T120 220 T0 190 Z" fill="${p.surface}" opacity="0.85"/>
      <g transform="translate(${motif.x} ${motif.y})">${motif.svg}</g>
      <text x="190" y="${BADGE_HEIGHT - 22}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="11" letter-spacing="0.4em" fill="${p.accent}">DEPTH ${escText(String(theme.score * 7).padStart(4, "0"))} m</text>
    </g>`;
  return layoutArtLeftCinematic(theme, displayScore, brand, ns, artBg, artContent);
}

// ── Motif library (pure SVG paths) ───────────────────────────────────────

interface MotifRender {
  /** SVG fragment. */
  svg: string;
  /** X offset within the art panel. */
  x: number;
  /** Y offset within the art panel. */
  y: number;
}

function renderMotif(id: MotifId, p: ResolvedPalette, cx: number, cy: number): MotifRender {
  const draw = (svg: string): MotifRender => ({ svg, x: cx - 80, y: cy - 80 });
  switch (id) {
    case "zombie-hand":
      return draw(zombieHand(p));
    case "police-chevron":
      return draw(policeChevron(p));
    case "glowing-pint":
      return draw(glowingPint(p));
    case "biohazard":
      return draw(biohazard(p));
    case "wolf-and-moon":
      return draw(wolfAndMoon(p));
    case "puzzle-cube":
      return draw(puzzleCube(p));
    case "wicker-sun":
      return draw(wickerSun(p));
    case "gravitational-ring":
      return draw(gravitationalRing(p));
    case "cave-headlamp":
      return draw(caveHeadlamp(p));
    case "nuclear-trefoil":
      return draw(nuclearTrefoil(p));
    case "stamped-refused":
      return draw(stampedRefused(p));
    case "vhs-reels":
      return draw(vhsReels(p));
    case "candelabra":
      return draw(candelabra(p));
    case "broken-television":
      return draw(brokenTelevision(p));
    case "watchtower":
      return draw(watchtower(p));
    case "crow-and-spire":
      return draw(crowAndSpire(p));
    case "petri-dish":
      return draw(petriDish(p));
    case "scarecrow":
      return draw(scarecrow(p));
    case "monolith":
      return draw(monolith(p));
    case "fallout-shelter":
      return draw(falloutShelter(p));
    case "rusted-gear":
      return draw(rustedGear(p));
    case "haunted-doll":
      return draw(hauntedDoll(p));
    case "tape-spine":
      return draw(vhsReels(p));
    case "bbfc-stamp":
      return draw(stampedRefused(p));
  }
}

// Motif primitives operate inside a 160x160 box at the origin.

function zombieHand(p: ResolvedPalette): string {
  return `
    <g stroke="${p.danger}" stroke-width="3" fill="${p.danger}" stroke-linecap="round" stroke-linejoin="round" opacity="0.9">
      <path d="M70 130 Q60 100 60 70 L60 30 Q60 22 68 22 Q76 22 76 30 L76 70" fill="${p.danger}"/>
      <path d="M80 70 L80 22 Q80 14 88 14 Q96 14 96 22 L96 70" fill="${p.danger}"/>
      <path d="M100 70 L100 26 Q100 18 108 18 Q116 18 116 26 L116 72" fill="${p.danger}"/>
      <path d="M120 78 L120 38 Q120 30 128 30 Q136 30 136 38 L136 84" fill="${p.danger}"/>
      <path d="M50 110 Q40 120 40 130 L40 150 Q40 158 48 158 L130 158 Q140 158 140 148 L140 110 Q130 96 110 100 Q92 104 70 100 Q56 96 50 110 Z" fill="${p.danger}"/>
      <line x1="70" y1="120" x2="120" y2="120" stroke="#400" stroke-width="2"/>
      <line x1="78" y1="135" x2="118" y2="135" stroke="#400" stroke-width="2"/>
    </g>`;
}

function policeChevron(p: ResolvedPalette): string {
  return `
    <g>
      <rect x="20" y="40" width="120" height="80" fill="${p.accent}"/>
      <path d="M20 80 L40 60 L60 80 L80 60 L100 80 L120 60 L140 80 L140 100 L120 80 L100 100 L80 80 L60 100 L40 80 L20 100 Z" fill="${p.danger}"/>
      <text x="80" y="140" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="18" letter-spacing="0.3em" fill="${p.accent}">POLICE</text>
    </g>`;
}

function glowingPint(p: ResolvedPalette): string {
  return `
    <g>
      <ellipse cx="80" cy="148" rx="50" ry="6" fill="${p.danger}" opacity="0.5"/>
      <path d="M50 40 L110 40 L102 144 Q102 152 94 152 L66 152 Q58 152 58 144 Z" fill="${p.accent}" fill-opacity="0.25" stroke="${p.accent}" stroke-width="2"/>
      <path d="M54 56 L106 56 L100 100 L60 100 Z" fill="${p.danger}" fill-opacity="0.85"/>
      <ellipse cx="80" cy="56" rx="26" ry="6" fill="${p.text}" opacity="0.85"/>
      <ellipse cx="74" cy="54" rx="8" ry="2" fill="#fff" opacity="0.7"/>
    </g>`;
}

function biohazard(p: ResolvedPalette): string {
  return `
    <g transform="translate(80 80)" fill="${p.accent}" stroke="${p.accent}" stroke-width="2">
      <circle r="48" fill="none" stroke="${p.accent}" stroke-width="6"/>
      ${[0, 120, 240]
        .map(
          (a) => `
        <g transform="rotate(${a})">
          <circle cx="0" cy="-40" r="14" fill="${p.accent}"/>
          <path d="M -10 -34 Q 0 0 10 -34 Z" fill="${p.background}"/>
        </g>`
        )
        .join("")}
      <circle r="10" fill="${p.background}"/>
      <circle r="6" fill="${p.accent}"/>
    </g>`;
}

function wolfAndMoon(p: ResolvedPalette): string {
  return `
    <g>
      <circle cx="120" cy="50" r="32" fill="${p.muted}" fill-opacity="0.6"/>
      <circle cx="130" cy="44" r="4" fill="${p.muted}" fill-opacity="0.9"/>
      <circle cx="114" cy="58" r="3" fill="${p.muted}" fill-opacity="0.9"/>
      <path d="M20 150 L40 110 L60 140 L80 100 L100 140 L120 110 L140 150 Z" fill="${p.background}" stroke="${p.accent}" stroke-width="1.5"/>
      <g fill="${p.background}" stroke="${p.text}" stroke-width="1.5">
        <path d="M60 130 Q80 80 100 130 L96 134 L92 110 L88 134 L84 110 L80 138 L76 110 L72 134 L68 110 L64 134 Z"/>
      </g>
      <circle cx="78" cy="106" r="2" fill="${p.danger}"/>
      <circle cx="88" cy="106" r="2" fill="${p.danger}"/>
    </g>`;
}

function puzzleCube(p: ResolvedPalette): string {
  return `
    <g stroke="${p.accent}" stroke-width="1.5" fill="${p.surface}" stroke-linejoin="round">
      <rect x="40" y="40" width="80" height="80" fill="${p.background}"/>
      ${[0, 20, 40, 60].map((y) => `<line x1="40" y1="${40 + y}" x2="120" y2="${40 + y}"/>`).join("")}
      ${[0, 20, 40, 60].map((x) => `<line x1="${40 + x}" y1="40" x2="${40 + x}" y2="120"/>`).join("")}
      <path d="M55 55 L65 55 L65 65 L55 65 Z M85 75 L95 75 L95 85 L85 85 Z" fill="${p.danger}"/>
      <g stroke="${p.accent}" stroke-width="0.8">
        <line x1="40" y1="40" x2="20" y2="20"/>
        <line x1="120" y1="40" x2="140" y2="20"/>
        <line x1="40" y1="120" x2="20" y2="140"/>
        <line x1="120" y1="120" x2="140" y2="140"/>
      </g>
    </g>`;
}

function wickerSun(p: ResolvedPalette): string {
  const rays = Array.from({ length: 12 }, (_, i) => {
    const a = (i * 30 * Math.PI) / 180;
    const x1 = 80 + Math.cos(a) * 36;
    const y1 = 80 + Math.sin(a) * 36;
    const x2 = 80 + Math.cos(a) * 64;
    const y2 = 80 + Math.sin(a) * 64;
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${p.accent}" stroke-width="3" stroke-linecap="round"/>`;
  }).join("");
  return `
    <g>
      ${rays}
      <circle cx="80" cy="80" r="30" fill="${p.background}" stroke="${p.accent}" stroke-width="3"/>
      <path d="M70 76 Q80 90 90 76 M68 70 L72 74 M88 70 L92 74" stroke="${p.text}" stroke-width="2" fill="none"/>
    </g>`;
}

function gravitationalRing(p: ResolvedPalette): string {
  return `
    <g transform="translate(80 80)">
      <circle r="56" fill="none" stroke="${p.danger}" stroke-opacity="0.45" stroke-width="2"/>
      <circle r="44" fill="none" stroke="${p.danger}" stroke-opacity="0.7" stroke-width="3"/>
      <ellipse rx="68" ry="14" fill="none" stroke="${p.danger}" stroke-width="2" transform="rotate(20)"/>
      <ellipse rx="58" ry="9" fill="none" stroke="${p.danger}" stroke-opacity="0.6" stroke-width="1.5" transform="rotate(-25)"/>
      <circle r="14" fill="#000"/>
    </g>`;
}

function caveHeadlamp(p: ResolvedPalette): string {
  return `
    <g>
      <polygon points="80,40 30,150 130,150" fill="${p.accent}" fill-opacity="0.18"/>
      <polygon points="80,40 50,150 110,150" fill="${p.accent}" fill-opacity="0.35"/>
      <circle cx="80" cy="40" r="10" fill="${p.accent}"/>
      <path d="M40 150 Q60 130 80 145 Q100 130 120 150" stroke="${p.danger}" stroke-width="2" fill="none"/>
    </g>`;
}

function nuclearTrefoil(p: ResolvedPalette): string {
  return `
    <g transform="translate(80 80)" fill="${p.danger}">
      <circle r="14" fill="${p.danger}"/>
      ${[0, 120, 240]
        .map(
          (a) =>
            `<path transform="rotate(${a})" d="M -28 -48 A 56 56 0 0 1 28 -48 L 14 -22 A 28 28 0 0 0 -14 -22 Z" fill="${p.danger}"/>`
        )
        .join("")}
      <circle r="58" fill="none" stroke="${p.danger}" stroke-width="2" stroke-dasharray="3 4"/>
    </g>`;
}

function stampedRefused(p: ResolvedPalette): string {
  return `
    <g transform="translate(80 80) rotate(-8)">
      <rect x="-70" y="-26" width="140" height="52" fill="none" stroke="${p.danger}" stroke-width="4"/>
      <text x="0" y="8" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="28" letter-spacing="0.18em" fill="${p.danger}">REFUSED</text>
    </g>`;
}

function vhsReels(p: ResolvedPalette): string {
  return `
    <g stroke="${p.accent}" stroke-width="2.5" fill="${p.background}">
      <circle cx="50" cy="80" r="28"/>
      <circle cx="50" cy="80" r="8" fill="${p.accent}"/>
      <circle cx="110" cy="80" r="28"/>
      <circle cx="110" cy="80" r="8" fill="${p.accent}"/>
      <line x1="50" y1="80" x2="110" y2="80" stroke="${p.danger}" stroke-width="2"/>
      <rect x="20" y="120" width="120" height="6" fill="${p.danger}" opacity="0.55"/>
    </g>`;
}

function candelabra(p: ResolvedPalette): string {
  return `
    <g stroke="${p.accent}" stroke-width="2" fill="${p.background}">
      <line x1="80" y1="60" x2="80" y2="140"/>
      <line x1="40" y1="90" x2="40" y2="140"/>
      <line x1="120" y1="90" x2="120" y2="140"/>
      <path d="M30 90 Q40 70 50 90" fill="none"/>
      <path d="M110 90 Q120 70 130 90" fill="none"/>
      <path d="M70 50 Q80 30 90 50" fill="none"/>
      <g fill="${p.danger}">
        <ellipse cx="40" cy="80" rx="3" ry="6"/>
        <ellipse cx="80" cy="46" rx="3" ry="6"/>
        <ellipse cx="120" cy="80" rx="3" ry="6"/>
      </g>
      <rect x="50" y="140" width="60" height="6" fill="${p.accent}"/>
    </g>`;
}

function brokenTelevision(p: ResolvedPalette): string {
  return `
    <g>
      <rect x="20" y="30" width="120" height="100" rx="8" ry="8" fill="${p.background}" stroke="${p.accent}" stroke-width="3"/>
      <rect x="30" y="40" width="100" height="80" fill="${p.surface}"/>
      <path d="M30 100 L60 70 L80 95 L110 50 L130 90 L130 120 L30 120 Z" fill="${p.danger}" opacity="0.6"/>
      <line x1="30" y1="60" x2="130" y2="62" stroke="${p.accent}" stroke-opacity="0.3"/>
      <line x1="30" y1="78" x2="130" y2="80" stroke="${p.accent}" stroke-opacity="0.3"/>
      <line x1="30" y1="96" x2="130" y2="98" stroke="${p.accent}" stroke-opacity="0.3"/>
      <circle cx="60" cy="142" r="3" fill="${p.danger}"/>
      <circle cx="100" cy="142" r="3" fill="${p.danger}"/>
    </g>`;
}

function watchtower(p: ResolvedPalette): string {
  return `
    <g stroke="${p.accent}" stroke-width="2" fill="${p.surface}">
      <path d="M30 150 L60 50 L100 50 L130 150 Z"/>
      <rect x="60" y="50" width="40" height="22" fill="${p.background}"/>
      <line x1="80" y1="30" x2="80" y2="50" stroke="${p.accent}"/>
      <circle cx="80" cy="28" r="3" fill="${p.danger}"/>
      <line x1="50" y1="100" x2="110" y2="100" stroke-opacity="0.4"/>
    </g>`;
}

function crowAndSpire(p: ResolvedPalette): string {
  return `
    <g stroke="${p.accent}" stroke-width="2" fill="${p.background}">
      <path d="M70 150 L80 40 L90 150 Z" fill="${p.surface}"/>
      <circle cx="80" cy="40" r="3" fill="${p.danger}"/>
      <g fill="${p.text}">
        <path d="M20 80 Q30 70 40 80 Q50 70 60 80 L55 84 L50 82 L40 86 L30 82 L25 84 Z"/>
        <circle cx="35" cy="74" r="2" fill="${p.danger}"/>
      </g>
    </g>`;
}

function petriDish(p: ResolvedPalette): string {
  return `
    <g>
      <circle cx="80" cy="80" r="56" fill="${p.background}" stroke="${p.accent}" stroke-width="3"/>
      <circle cx="80" cy="80" r="46" fill="${p.surface}" fill-opacity="0.5"/>
      <g fill="${p.danger}" opacity="0.85">
        <circle cx="60" cy="70" r="6"/>
        <circle cx="90" cy="60" r="4"/>
        <circle cx="100" cy="90" r="7"/>
        <circle cx="70" cy="100" r="5"/>
        <circle cx="80" cy="80" r="3"/>
      </g>
    </g>`;
}

function scarecrow(p: ResolvedPalette): string {
  return `
    <g stroke="${p.accent}" stroke-width="2" fill="${p.surface}">
      <line x1="80" y1="40" x2="80" y2="140" stroke="${p.accent}"/>
      <line x1="40" y1="80" x2="120" y2="80" stroke="${p.accent}"/>
      <circle cx="80" cy="50" r="14" fill="${p.background}"/>
      <line x1="74" y1="48" x2="78" y2="52" stroke="${p.danger}"/>
      <line x1="78" y1="48" x2="74" y2="52" stroke="${p.danger}"/>
      <line x1="82" y1="48" x2="86" y2="52" stroke="${p.danger}"/>
      <line x1="86" y1="48" x2="82" y2="52" stroke="${p.danger}"/>
      <path d="M72 56 Q80 62 88 56" stroke="${p.danger}" fill="none"/>
      <path d="M40 80 L36 100 M120 80 L124 100" stroke="${p.accent}"/>
    </g>`;
}

function monolith(p: ResolvedPalette): string {
  return `
    <g>
      <rect x="62" y="20" width="36" height="130" fill="#000" stroke="${p.danger}" stroke-width="1.5"/>
      <rect x="62" y="20" width="36" height="130" fill="${p.danger}" opacity="0.1"/>
      <line x1="80" y1="160" x2="40" y2="170" stroke="${p.danger}" opacity="0.4"/>
      <line x1="80" y1="160" x2="120" y2="170" stroke="${p.danger}" opacity="0.4"/>
    </g>`;
}

function falloutShelter(p: ResolvedPalette): string {
  return `
    <g>
      <rect x="20" y="30" width="120" height="100" fill="${p.danger}"/>
      <g fill="${p.surface}" transform="translate(80 80)">
        ${[0, 120, 240]
          .map(
            (a) =>
              `<path transform="rotate(${a})" d="M -16 -34 A 34 34 0 0 1 16 -34 L 8 -14 A 16 16 0 0 0 -8 -14 Z"/>`
          )
          .join("")}
        <circle r="6"/>
      </g>
      <text x="80" y="146" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="11" letter-spacing="0.3em" fill="${p.text}">SHELTER</text>
    </g>`;
}

function rustedGear(p: ResolvedPalette): string {
  const teeth = Array.from({ length: 12 }, (_, i) => {
    const a = (i * 30 * Math.PI) / 180;
    const x = 80 + Math.cos(a) * 50;
    const y = 80 + Math.sin(a) * 50;
    return `<rect x="${(x - 6).toFixed(1)}" y="${(y - 6).toFixed(1)}" width="12" height="12" transform="rotate(${i * 30} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${p.surface}" stroke="${p.danger}" stroke-width="1.5"/>`;
  }).join("");
  return `
    <g>
      ${teeth}
      <circle cx="80" cy="80" r="40" fill="${p.surface}" stroke="${p.danger}" stroke-width="3"/>
      <circle cx="80" cy="80" r="14" fill="${p.background}" stroke="${p.danger}" stroke-width="2"/>
      <line x1="60" y1="60" x2="100" y2="100" stroke="${p.danger}" stroke-width="2" opacity="0.6"/>
    </g>`;
}

function hauntedDoll(p: ResolvedPalette): string {
  return `
    <g>
      <ellipse cx="80" cy="60" rx="26" ry="30" fill="${p.surface}" stroke="${p.accent}" stroke-width="2"/>
      <circle cx="70" cy="58" r="3" fill="${p.danger}"/>
      <circle cx="90" cy="58" r="3" fill="${p.danger}"/>
      <path d="M72 74 Q80 80 88 74" stroke="${p.text}" fill="none"/>
      <path d="M58 92 L102 92 L94 150 L66 150 Z" fill="${p.surface}" stroke="${p.accent}" stroke-width="2"/>
      <line x1="80" y1="92" x2="80" y2="150" stroke="${p.accent}" opacity="0.4"/>
    </g>`;
}

// ── Helpers ──────────────────────────────────────────────────────────────

function starField(ns: string, score: number, count: number): string {
  // Deterministic LCG seeded by score so the same badge has the same stars.
  let seed = (score + 1) * 9301 + 49297;
  const next = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const stars: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = Math.round(next() * 360 + 10);
    const y = Math.round(next() * 280 + 10);
    const r = (next() * 1.2 + 0.4).toFixed(2);
    const opacity = (0.3 + next() * 0.6).toFixed(2);
    stars.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" fill-opacity="${opacity}"/>`);
  }
  return `<g>${stars.join("")}</g>`;
}

function rentalDueDate(score: number): string {
  // Generates a plausible due-date string that varies per score.
  const day = (score % 28) + 1;
  const monthIndex = (Math.floor(score / 28) + 9) % 12;
  const months = [
    "JAN",
    "FEB",
    "MAR",
    "APR",
    "MAY",
    "JUN",
    "JUL",
    "AUG",
    "SEP",
    "OCT",
    "NOV",
    "DEC",
  ];
  const year = 1986 + (score % 8);
  return `${String(day).padStart(2, "0")} ${months[monthIndex]} ${year}`;
}

function shelfCode(score: number): string {
  const letters = ["A", "B", "C", "D", "E", "F", "G", "H"];
  return `${letters[score % letters.length]}-${String(score * 3).padStart(3, "0")}`;
}

function lotCode(score: number): string {
  return `M${String(score * 7).padStart(4, "0")}`;
}

function pickContrast(hex: string): string {
  const { r, g, b } = (() => {
    const h = hex.replace("#", "");
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
    };
  })();
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.55 ? "#0a0a0a" : "#ffffff";
}

/**
 * Escape a string for safe inclusion in SVG text/CDATA. Strict — drops
 * angle brackets, quotes, ampersands, and any control characters that
 * would break parsing. Used everywhere user-supplied content reaches
 * the SVG (titles, descriptions, brand labels, stamps).
 */
export function escText(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/[\x00-\x1f]/g, "");
}

/** Escape for use inside an attribute value. */
export function escAttr(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/[\x00-\x1f]/g, "");
}

// Re-export so badge.ts / tests can use the same primitives without
// fishing them out of the file via internal imports.
export type { FilmTheme, VisualThemeId } from "./filmThemes.js";
