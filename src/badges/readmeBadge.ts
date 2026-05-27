import type { HorrorClassification } from "../types.js";
import {
  bbfcCertificate,
  chipLabel,
  clippedTagPath,
  defs,
  escAttr,
  escText,
  glowFilter,
  grainFilter,
  hazardStripesPattern,
  motifs,
  parchmentPattern,
  pickContrast,
  rustPattern,
  scanlinePattern,
  stampLabel,
  vhsTrackingPattern,
} from "./svgPrimitives.js";
import {
  getBadgeTheme,
  themeForAchievementRarity,
  type FilmBadgeFamily,
  type FilmBadgeTheme,
} from "./filmThemeRegistry.js";

/**
 * 420×120 README badge — the compact, README-embeddable artefact.
 *
 * Each badge is a tiny film object: a VHS spine, an evidence label,
 * a public-information leaflet, a rusted plate. The layout is
 * selected from `theme.family`; everything else (palette, motif,
 * stamp, distress) comes from the theme registry so the same code
 * path can render every classification.
 *
 * Output rules (never compromised):
 *
 *   - Pure SVG. No external assets, fonts, or images.
 *   - Self-contained `<defs>` per badge with namespaced ids so
 *     multiple badges can coexist on one page without clashing.
 *   - Text is always rendered as `<text>`/`<tspan>` (GitHub strips
 *     `<foreignObject>`).
 *   - All dynamic strings are passed through `escText`/`escAttr`.
 */

export const README_BADGE_WIDTH = 420;
export const README_BADGE_HEIGHT = 120;

export interface ReadmeBadgeInput {
  classification: HorrorClassification;
  /** The numeric score actually displayed (handles raw > 100). */
  scoreShown: number;
  /** Locked rendering — keep colours but de-saturate and add overlay. */
  locked?: boolean;
}

export function renderReadmeBadge(input: ReadmeBadgeInput): string {
  const theme = getBadgeTheme(input.classification);
  return composeReadmeBadge({
    theme,
    title: input.classification.title,
    subtitle: input.classification.subtitle,
    description: input.classification.description,
    scoreShown: input.scoreShown,
    certificate: input.classification.certificate,
    locked: input.locked ?? false,
    accentLabel: "depocalypse · lower is better",
  });
}

export interface AchievementReadmeBadgeInput {
  id: string;
  title: string;
  description: string;
  rarity:
    | "common"
    | "uncommon"
    | "rare"
    | "cursed"
    | "legendary"
    | "illegal-after-watershed";
  emoji: string;
  earned: boolean;
}

export function renderAchievementReadmeBadge(input: AchievementReadmeBadgeInput): string {
  const theme = themeForAchievementRarity(input.rarity);
  return composeReadmeBadge({
    theme,
    title: input.title,
    subtitle: `Depocalypse achievement · ${input.rarity}`,
    description: input.description,
    scoreShown: input.earned ? 100 : 0,
    certificate: scoreToCertificateLabel(input.rarity),
    locked: !input.earned,
    accentLabel: "depocalypse · achievement",
    overrideIcon: input.emoji,
    suppressScore: true,
  });
}

interface ComposeReadmeBadge {
  theme: FilmBadgeTheme;
  title: string;
  subtitle: string;
  description: string;
  scoreShown: number;
  certificate: string;
  locked: boolean;
  accentLabel: string;
  overrideIcon?: string;
  suppressScore?: boolean;
}

function composeReadmeBadge(input: ComposeReadmeBadge): string {
  const { theme } = input;
  // Namespace defs ids per badge using a stable hash so we can render
  // many on one page without id collisions.
  const ns = `r${stableHash(`${theme.id}-${input.title}-${input.scoreShown}`)}`;
  const layout = layoutForFamily(theme.family);
  const body = layout({ ...input, ns });
  const lockedOverlay = input.locked
    ? `<g aria-hidden="true">
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="rgba(0,0,0,0.6)"/>
  <text x="${README_BADGE_WIDTH / 2}" y="${README_BADGE_HEIGHT / 2 + 6}" text-anchor="middle" fill="#ffffff" font-family="'Impact', 'Arial Black', sans-serif" font-weight="900" font-size="36" letter-spacing="0.32em">[ LOCKED ]</text>
</g>`
    : "";

  const lockedSuffix = input.locked ? " (locked)" : "";
  const ariaLabel = input.suppressScore
    ? `Depocalypse achievement — ${input.title}${lockedSuffix}`
    : `Depocalypse classification ${input.scoreShown}/100 — ${input.title}${lockedSuffix}`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" viewBox="0 0 ${README_BADGE_WIDTH} ${README_BADGE_HEIGHT}" role="img" aria-label="${escAttr(ariaLabel)}">
  <title>${escText(ariaLabel)}</title>
  <desc>${escText(input.description)}</desc>
${body}
${lockedOverlay}
</svg>`;
}

// ── Layout dispatcher ───────────────────────────────────────────────────

interface LayoutContext extends ComposeReadmeBadge {
  ns: string;
}

type Layout = (ctx: LayoutContext) => string;

function layoutForFamily(family: FilmBadgeFamily): Layout {
  switch (family) {
    case "cornetto-clean":
      return layoutCrtSticker;
    case "police-evidence":
      return layoutEvidenceLabel;
    case "pub-alien":
      return layoutPubSign;
    case "ghost-story":
      return layoutVhsSpine;
    case "crimson-gothic":
      return layoutCrimsonPosterStrip;
    case "infection":
      return layoutHazardLabel;
    case "folk-horror":
      return layoutParchmentNotice;
    case "cosmic":
      return layoutCosmicCard;
    case "cave":
      return layoutCaveTicket;
    case "public-information":
      return layoutNuclearLeaflet;
    case "industrial-failure":
      return layoutIndustrialPlate;
  }
}

// ── Shared sub-blocks ───────────────────────────────────────────────────

/**
 * Right-hand score column. Score is the headline number; below it
 * sits the BBFC-style certificate and the rarity marker.
 */
function scoreColumn(ctx: LayoutContext, x: number): string {
  if (ctx.suppressScore) {
    return `<g transform="translate(${x},0)">
  ${bbfcCertificate(50, 36, 44, ctx.certificate, {
    fill: ctx.theme.palette.accent,
    text: pickContrast(ctx.theme.palette.accent),
    border: ctx.theme.palette.fg,
    style: ctx.theme.certificateStyle === "bbfc" ? "square" : "square",
  })}
  ${chipLabel(8, 80, 84, 22, ctx.theme.rarityMarker ?? ctx.theme.stamp, {
    fill: ctx.theme.palette.danger,
    text: pickContrast(ctx.theme.palette.danger),
    border: ctx.theme.palette.fg,
  })}
</g>`;
  }
  const big = String(ctx.scoreShown).padStart(3, "0");
  return `<g transform="translate(${x},0)">
  <text x="50" y="56" text-anchor="middle" fill="${escAttr(ctx.theme.palette.accent)}" font-family="ui-monospace, Menlo, Consolas, monospace" font-weight="700" font-size="44" letter-spacing="0.04em">${escText(big)}</text>
  <text x="50" y="74" text-anchor="middle" fill="${escAttr(ctx.theme.palette.muted)}" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="9" letter-spacing="0.3em">/ 100</text>
  ${bbfcCertificate(50, 96, 18, ctx.certificate, {
    fill: ctx.theme.palette.accent,
    text: pickContrast(ctx.theme.palette.accent),
    border: ctx.theme.palette.fg,
    style: "square",
  })}
</g>`;
}

/**
 * Title + subtitle block — vertically constrained to leave room for
 * a stamp at y=84..104 and a footer at y=114.
 *
 * Layout bands:
 *
 *   y = 16..30   small contextual header (drawn by each layout)
 *   y = 32..72   title (1 or 2 lines)
 *   y = 72..82   subtitle (small)
 *   y = 84..104  stamp panel (drawn by each layout)
 *   y = 114      Depocalypse footer
 */
function titleBlock(ctx: LayoutContext, x: number, width: number): string {
  const title = ctx.title.toUpperCase();
  // Two-line ceiling. Smaller font sizes than before so 2-line titles
  // never crash into the stamp band.
  const fontSize = title.length > 24 ? 16 : title.length > 16 ? 19 : 24;
  const lineHeight = Math.round(fontSize * 1.0);
  const lines = wrapTitle(title, fontSize, width);
  const yTop = lines.length === 1 ? 50 : 42;
  const titleTspans = lines
    .map(
      (line, i) =>
        `<tspan x="${x}" dy="${i === 0 ? 0 : lineHeight}">${escText(line)}</tspan>`
    )
    .join("");
  const subtitleY = yTop + (lines.length - 1) * lineHeight + 12;
  return `<g>
  <text x="${x}" y="${yTop}" fill="${escAttr(ctx.theme.palette.fg)}" font-family="'Helvetica Neue','Arial Black','Impact',sans-serif" font-weight="900" font-size="${fontSize}" letter-spacing="0.02em">${titleTspans}</text>
  <text x="${x}" y="${subtitleY}" fill="${escAttr(ctx.theme.palette.muted)}" font-family="ui-monospace, Menlo, monospace" font-size="9" letter-spacing="0.16em">${escText(ctx.subtitle.toUpperCase())}</text>
</g>`;
}

/** Greedy two-line wrap targeted at fixed pixel widths. */
function wrapTitle(title: string, fontSize: number, maxWidth: number): string[] {
  // Approximate character width for the chosen font size; weight 900
  // condensed sans is roughly 0.55× font-size.
  const approxChar = fontSize * 0.55;
  const maxChars = Math.max(8, Math.floor(maxWidth / approxChar));
  const words = title.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === 1) break;
    }
  }
  if (current && lines.length < 2) lines.push(current);
  if (lines.length === 0) lines.push(title);
  return lines.slice(0, 2);
}

/** Footer microcopy line. */
function footerLine(ctx: LayoutContext, x: number, y: number): string {
  return `<text x="${x}" y="${y}" fill="${escAttr(ctx.theme.palette.muted)}" font-family="ui-monospace, Menlo, monospace" font-size="8" letter-spacing="0.22em">${escText(ctx.accentLabel.toUpperCase())}</text>`;
}

/** Background grain — used on most badges, opacity scaled by distress. */
function grainOverlay(ctx: LayoutContext): string {
  const opacity = Math.min(0.32, 0.05 + ctx.theme.distress / 220);
  return `<rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" filter="url(#${ctx.ns}-grain)" opacity="${opacity.toFixed(2)}"/>`;
}

// ── Layouts ─────────────────────────────────────────────────────────────

/** Cornetto Clean — green CRT sticker. */
function layoutCrtSticker(ctx: LayoutContext): string {
  const ns = ctx.ns;
  const palette = ctx.theme.palette;
  return `${defs(
    grainFilter(`${ns}-grain`, 0.22, 0.9, 3),
    scanlinePattern(`${ns}-scan`, 3, "rgba(125,255,176,0.08)"),
    glowFilter(`${ns}-glow`, 6)
  )}
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="${escAttr(palette.bg)}"/>
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="url(#${ns}-scan)"/>
  <!-- CRT panel -->
  <rect x="12" y="12" width="${README_BADGE_WIDTH - 24}" height="${README_BADGE_HEIGHT - 24}" rx="6" fill="rgba(0,0,0,0.35)" stroke="${escAttr(palette.accent)}" stroke-width="1.2"/>
  <!-- Header bar -->
  <rect x="12" y="12" width="${README_BADGE_WIDTH - 24}" height="14" fill="${escAttr(palette.accent)}" opacity="0.18"/>
  <text x="22" y="22" fill="${escAttr(palette.accent)}" font-family="ui-monospace, Menlo, monospace" font-size="8" letter-spacing="0.32em">DEPOCALYPSE // SECURE CHANNEL</text>
  <text x="${README_BADGE_WIDTH - 22}" y="22" text-anchor="end" fill="${escAttr(palette.accent)}" font-family="ui-monospace, Menlo, monospace" font-size="8" letter-spacing="0.32em">CORNETTO</text>

  <!-- Score column right -->
  ${scoreColumn(ctx, README_BADGE_WIDTH - 110)}

  <!-- Title block left -->
  ${titleBlock(ctx, 24, 240)}

  <!-- Stamp -->
  ${stampLabel(24, 84, 130, 22, ctx.theme.stamp, { colour: palette.accent, outline: palette.accent, rotation: -3 })}

  <!-- Motif top-right -->
  <g filter="url(#${ns}-glow)" opacity="0.55">
    ${motifs[ctx.theme.motif]?.({
      cx: 282,
      cy: 56,
      size: 56,
      accent: palette.accent2,
      shadow: palette.bg,
    }) ?? ""}
  </g>

  ${grainOverlay(ctx)}
  ${footerLine(ctx, 24, README_BADGE_HEIGHT - 6)}`;
}

/** Greater Good — police evidence label with red/blue tape. */
function layoutEvidenceLabel(ctx: LayoutContext): string {
  const ns = ctx.ns;
  const palette = ctx.theme.palette;
  const stripe = palette.accent;
  const stripe2 = palette.accent2;
  return `${defs(grainFilter(`${ns}-grain`, 0.14, 0.95, 5))}
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="${escAttr(palette.bg)}"/>
  <!-- Diagonal evidence stripe -->
  <g>
    <polygon points="0,0 80,0 50,${README_BADGE_HEIGHT} 0,${README_BADGE_HEIGHT}" fill="${escAttr(stripe)}" opacity="0.85"/>
    <polygon points="${README_BADGE_WIDTH},${README_BADGE_HEIGHT} ${README_BADGE_WIDTH - 80},${README_BADGE_HEIGHT} ${README_BADGE_WIDTH - 50},0 ${README_BADGE_WIDTH},0" fill="${escAttr(stripe2)}" opacity="0.85"/>
    <rect x="60" y="0" width="${README_BADGE_WIDTH - 120}" height="${README_BADGE_HEIGHT}" fill="${escAttr(palette.bg)}"/>
  </g>

  <!-- Centre panel -->
  <path d="${clippedTagPath(64, 14, README_BADGE_WIDTH - 128, README_BADGE_HEIGHT - 28, 16, 4)}" fill="rgba(255,255,255,0.04)" stroke="${escAttr(palette.fg)}" stroke-width="1.2"/>
  <text x="76" y="24" fill="${escAttr(palette.fg)}" font-family="ui-monospace, Menlo, monospace" font-size="8" letter-spacing="0.32em">CASE FILE · PARISH</text>

  ${titleBlock(ctx, 76, 200)}
  ${stampLabel(76, 84, 130, 22, ctx.theme.stamp, { colour: palette.accent2, outline: palette.accent2 })}

  ${scoreColumn(ctx, README_BADGE_WIDTH - 110)}
  <g opacity="0.5">
    ${motifs["police-chevron"]?.({
      cx: 30,
      cy: README_BADGE_HEIGHT / 2,
      size: 60,
      accent: palette.fg,
      shadow: palette.bg,
    }) ?? ""}
  </g>
  ${grainOverlay(ctx)}
  ${footerLine(ctx, 76, README_BADGE_HEIGHT - 6)}`;
}

/** Last Orders — pub neon sign with cosmic glow. */
function layoutPubSign(ctx: LayoutContext): string {
  const ns = ctx.ns;
  const palette = ctx.theme.palette;
  return `${defs(
    grainFilter(`${ns}-grain`, 0.18, 0.9, 8),
    glowFilter(`${ns}-glow`, 6)
  )}
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="${escAttr(palette.bg)}"/>
  <!-- Wood-grain pub board -->
  <rect x="10" y="14" width="${README_BADGE_WIDTH - 20}" height="${README_BADGE_HEIGHT - 28}" rx="6" fill="rgba(255,255,255,0.04)" stroke="${escAttr(palette.accent)}" stroke-width="1.5"/>
  <!-- Two hanging chains -->
  <line x1="60" y1="0" x2="60" y2="14" stroke="${escAttr(palette.muted)}" stroke-width="2"/>
  <line x1="${README_BADGE_WIDTH - 60}" y1="0" x2="${README_BADGE_WIDTH - 60}" y2="14" stroke="${escAttr(palette.muted)}" stroke-width="2"/>

  <!-- Neon glow rim -->
  <g filter="url(#${ns}-glow)" opacity="0.65">
    <rect x="14" y="18" width="${README_BADGE_WIDTH - 28}" height="${README_BADGE_HEIGHT - 36}" rx="4" fill="none" stroke="${escAttr(palette.accent)}" stroke-width="2"/>
  </g>

  <text x="24" y="24" fill="${escAttr(palette.accent)}" font-family="ui-monospace, Menlo, monospace" font-size="8" letter-spacing="0.32em">THE WORLD'S END</text>
  ${titleBlock(ctx, 24, 220)}
  ${stampLabel(24, 84, 130, 22, ctx.theme.stamp, { colour: palette.accent, outline: palette.accent, rotation: -4 })}

  ${scoreColumn(ctx, README_BADGE_WIDTH - 110)}
  <g filter="url(#${ns}-glow)" opacity="0.65">
    ${motifs["glowing-pint"]?.({
      cx: 282,
      cy: README_BADGE_HEIGHT / 2,
      size: 60,
      accent: palette.accent,
      shadow: palette.bg,
    }) ?? ""}
  </g>
  ${grainOverlay(ctx)}
  ${footerLine(ctx, 24, README_BADGE_HEIGHT - 6)}`;
}

/** Ghost-story VHS spine — slim panel with VHS tracking lines. */
function layoutVhsSpine(ctx: LayoutContext): string {
  const ns = ctx.ns;
  const palette = ctx.theme.palette;
  return `${defs(
    grainFilter(`${ns}-grain`, 0.2, 0.9, 12),
    vhsTrackingPattern(`${ns}-vhs`, `rgba(154,166,255,0.08)`)
  )}
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="${escAttr(palette.bg)}"/>
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="url(#${ns}-vhs)"/>

  <!-- Tape spine -->
  <rect x="14" y="14" width="${README_BADGE_WIDTH - 28}" height="${README_BADGE_HEIGHT - 28}" rx="3" fill="rgba(0,0,0,0.55)" stroke="${escAttr(palette.accent)}" stroke-width="1"/>
  <rect x="14" y="14" width="${README_BADGE_WIDTH - 28}" height="14" fill="${escAttr(palette.accent)}" opacity="0.6"/>
  <text x="22" y="24" fill="${escAttr(palette.bg)}" font-family="'Impact', 'Arial Black', sans-serif" font-weight="900" font-size="11" letter-spacing="0.3em">DEPOCALYPSE · VHS</text>

  ${titleBlock(ctx, 24, 200)}
  ${stampLabel(24, 84, 130, 22, ctx.theme.stamp, { colour: palette.accent, outline: palette.accent, rotation: -2 })}

  ${scoreColumn(ctx, README_BADGE_WIDTH - 110)}
  <g opacity="0.5">
    ${motifs[ctx.theme.motif]?.({
      cx: 282,
      cy: README_BADGE_HEIGHT / 2,
      size: 56,
      accent: palette.accent2,
      shadow: palette.bg,
    }) ?? ""}
  </g>
  ${grainOverlay(ctx)}
  ${footerLine(ctx, 24, README_BADGE_HEIGHT - 6)}`;
}

/** Crimson Gothic — poster strip with red bleed (studio horror homage). */
function layoutCrimsonPosterStrip(ctx: LayoutContext): string {
  const ns = ctx.ns;
  const palette = ctx.theme.palette;
  return `${defs(grainFilter(`${ns}-grain`, 0.22, 0.95, 13))}
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="${escAttr(palette.bg)}"/>
  <!-- Vertical red drip -->
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="6" fill="${escAttr(palette.accent2)}"/>
  <path d="M0 6 Q 30 22 0 38 Z" fill="${escAttr(palette.accent2)}"/>
  <path d="M${README_BADGE_WIDTH} 6 Q ${README_BADGE_WIDTH - 30} 22 ${README_BADGE_WIDTH} 38 Z" fill="${escAttr(palette.accent2)}"/>

  <!-- Poster panel -->
  <rect x="14" y="14" width="${README_BADGE_WIDTH - 28}" height="${README_BADGE_HEIGHT - 28}" rx="3" fill="rgba(255,255,255,0.03)" stroke="${escAttr(palette.accent)}" stroke-width="1"/>

  <text x="24" y="24" fill="${escAttr(palette.accent)}" font-family="ui-monospace, Menlo, monospace" font-size="8" letter-spacing="0.32em">CASTLE PRESENTS</text>
  ${titleBlock(ctx, 24, 220)}
  ${stampLabel(24, 84, 140, 22, ctx.theme.stamp, { colour: palette.accent2, outline: palette.accent2, rotation: -5 })}

  ${scoreColumn(ctx, README_BADGE_WIDTH - 110)}
  <g opacity="0.55">
    ${motifs[ctx.theme.motif]?.({
      cx: 282,
      cy: README_BADGE_HEIGHT / 2,
      size: 56,
      accent: palette.accent,
      shadow: palette.bg,
    }) ?? ""}
  </g>
  ${grainOverlay(ctx)}
  ${footerLine(ctx, 24, README_BADGE_HEIGHT - 6)}`;
}

/** Infection Detected — yellow/black hazard stripes. */
function layoutHazardLabel(ctx: LayoutContext): string {
  const ns = ctx.ns;
  const palette = ctx.theme.palette;
  return `${defs(
    grainFilter(`${ns}-grain`, 0.16, 0.9, 23),
    hazardStripesPattern(`${ns}-hazard`, palette.bg, palette.accent, 12, 12)
  )}
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="${escAttr(palette.bg)}"/>
  <!-- Top + bottom hazard stripes -->
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="14" fill="url(#${ns}-hazard)"/>
  <rect x="0" y="${README_BADGE_HEIGHT - 14}" width="${README_BADGE_WIDTH}" height="14" fill="url(#${ns}-hazard)"/>

  <!-- Warning panel -->
  <rect x="14" y="20" width="${README_BADGE_WIDTH - 28}" height="${README_BADGE_HEIGHT - 40}" rx="3" fill="rgba(0,0,0,0.55)" stroke="${escAttr(palette.accent)}" stroke-width="1.4"/>

  <text x="24" y="32" fill="${escAttr(palette.accent)}" font-family="ui-monospace, Menlo, monospace" font-size="8" letter-spacing="0.32em">⚠ BIOHAZARD CONTAINMENT</text>
  ${titleBlock(ctx, 24, 220)}
  ${stampLabel(24, 80, 130, 22, ctx.theme.stamp, { colour: palette.accent2, outline: palette.accent2, rotation: -6 })}

  ${scoreColumn(ctx, README_BADGE_WIDTH - 110)}
  <g opacity="0.6">
    ${motifs[ctx.theme.motif]?.({
      cx: 282,
      cy: README_BADGE_HEIGHT / 2,
      size: 60,
      accent: palette.accent,
      shadow: palette.bg,
    }) ?? ""}
  </g>
  ${grainOverlay(ctx)}
  ${footerLine(ctx, 24, README_BADGE_HEIGHT - 6)}`;
}

/** Folk horror — parchment with rural notice typography. */
function layoutParchmentNotice(ctx: LayoutContext): string {
  const ns = ctx.ns;
  const palette = ctx.theme.palette;
  return `${defs(
    grainFilter(`${ns}-grain`, 0.18, 0.9, 31),
    parchmentPattern(`${ns}-paper`, "#e8d4a0", "#7a5a2a")
  )}
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="url(#${ns}-paper)"/>
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="rgba(122,90,42,0.12)"/>

  <text x="24" y="28" fill="${escAttr(palette.danger)}" font-family="'Times New Roman', 'Georgia', serif" font-style="italic" font-weight="700" font-size="11" letter-spacing="0.18em">— PARISH NOTICE —</text>
  ${titleBlock(ctx, 24, 220)}
  ${stampLabel(24, 82, 140, 22, ctx.theme.stamp, { colour: palette.danger, outline: palette.danger, rotation: -4 })}

  ${scoreColumn(ctx, README_BADGE_WIDTH - 110)}
  <g opacity="0.6">
    ${motifs[ctx.theme.motif]?.({
      cx: 282,
      cy: README_BADGE_HEIGHT / 2,
      size: 60,
      accent: palette.danger,
      shadow: palette.muted,
    }) ?? ""}
  </g>
  ${grainOverlay(ctx)}
  <text x="24" y="${README_BADGE_HEIGHT - 6}" fill="${escAttr(palette.danger)}" font-family="'Times New Roman', 'Georgia', serif" font-style="italic" font-size="8" letter-spacing="0.22em">${escText(ctx.accentLabel.toUpperCase())}</text>`;
}

/** Seen Things — deep space card. */
function layoutCosmicCard(ctx: LayoutContext): string {
  const ns = ctx.ns;
  const palette = ctx.theme.palette;
  return `${defs(
    grainFilter(`${ns}-grain`, 0.2, 1.1, 47),
    glowFilter(`${ns}-glow`, 5)
  )}
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="${escAttr(palette.bg)}"/>
  <!-- Stars -->
  ${stars(ctx, 32, palette.fg)}
  <!-- Outer ring -->
  <g filter="url(#${ns}-glow)">
    <circle cx="${README_BADGE_WIDTH - 56}" cy="${README_BADGE_HEIGHT / 2}" r="36" fill="none" stroke="${escAttr(palette.accent)}" stroke-width="1.4"/>
  </g>

  <rect x="14" y="14" width="${README_BADGE_WIDTH - 28}" height="${README_BADGE_HEIGHT - 28}" rx="3" fill="rgba(0,0,0,0.4)" stroke="${escAttr(palette.accent2)}" stroke-width="0.8"/>
  <text x="24" y="24" fill="${escAttr(palette.accent2)}" font-family="ui-monospace, Menlo, monospace" font-size="8" letter-spacing="0.32em">EVENT HORIZON · DARK STAR</text>
  ${titleBlock(ctx, 24, 220)}
  ${stampLabel(24, 84, 140, 22, ctx.theme.stamp, { colour: palette.accent, outline: palette.accent, rotation: -3 })}

  ${scoreColumn(ctx, README_BADGE_WIDTH - 110)}
  ${grainOverlay(ctx)}
  ${footerLine(ctx, 24, README_BADGE_HEIGHT - 6)}`;
}

function stars(ctx: LayoutContext, count: number, colour: string): string {
  let s = "";
  let seed = 71;
  for (let i = 0; i < count; i++) {
    seed = (seed * 9301 + 49297) % 233280;
    const x = (seed % README_BADGE_WIDTH);
    seed = (seed * 9301 + 49297) % 233280;
    const y = (seed % README_BADGE_HEIGHT);
    const r = (((seed % 5) + 1) / 8).toFixed(2);
    s += `<circle cx="${x}" cy="${y}" r="${r}" fill="${escAttr(colour)}" opacity="0.7"/>`;
  }
  // Suppress unused parameter linter — keeps the API consistent.
  void ctx;
  return s;
}

/** Cave — slim ticket strip with headlamp beam. */
function layoutCaveTicket(ctx: LayoutContext): string {
  const ns = ctx.ns;
  const palette = ctx.theme.palette;
  return `${defs(grainFilter(`${ns}-grain`, 0.22, 1.0, 51))}
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="${escAttr(palette.bg)}"/>
  <!-- Headlamp beam -->
  <polygon points="0,${README_BADGE_HEIGHT} ${README_BADGE_WIDTH},0 ${README_BADGE_WIDTH},${README_BADGE_HEIGHT}" fill="${escAttr(palette.accent)}" opacity="0.05"/>
  <polygon points="0,${README_BADGE_HEIGHT} ${README_BADGE_WIDTH * 0.55},0 ${README_BADGE_WIDTH * 0.65},0 0,${README_BADGE_HEIGHT * 0.7}" fill="${escAttr(palette.accent)}" opacity="0.08"/>

  <rect x="14" y="14" width="${README_BADGE_WIDTH - 28}" height="${README_BADGE_HEIGHT - 28}" rx="2" fill="rgba(0,0,0,0.55)" stroke="${escAttr(palette.accent)}" stroke-width="1"/>
  <text x="24" y="24" fill="${escAttr(palette.accent)}" font-family="ui-monospace, Menlo, monospace" font-size="8" letter-spacing="0.32em">DESCENT · SURVEY 13</text>
  ${titleBlock(ctx, 24, 220)}
  ${stampLabel(24, 84, 140, 22, ctx.theme.stamp, { colour: palette.accent2, outline: palette.accent2, rotation: -4 })}

  ${scoreColumn(ctx, README_BADGE_WIDTH - 110)}
  <g opacity="0.7">
    ${motifs["cave-headlamp"]?.({
      cx: 282,
      cy: README_BADGE_HEIGHT / 2,
      size: 60,
      accent: palette.accent,
      shadow: palette.bg,
    }) ?? ""}
  </g>
  ${grainOverlay(ctx)}
  ${footerLine(ctx, 24, README_BADGE_HEIGHT - 6)}`;
}

/** No Recovery Plan / public information — civil defence leaflet. */
function layoutNuclearLeaflet(ctx: LayoutContext): string {
  const ns = ctx.ns;
  const palette = ctx.theme.palette;
  return `${defs(
    grainFilter(`${ns}-grain`, 0.18, 0.95, 67),
    parchmentPattern(`${ns}-paper`, "#e8d8a8", "#5a4218")
  )}
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="url(#${ns}-paper)"/>
  <!-- Top + bottom black bars -->
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="16" fill="${escAttr(palette.bg)}"/>
  <rect x="0" y="${README_BADGE_HEIGHT - 14}" width="${README_BADGE_WIDTH}" height="14" fill="${escAttr(palette.bg)}"/>
  <text x="24" y="11" fill="${escAttr(palette.accent2)}" font-family="'Helvetica Neue', Arial, sans-serif" font-weight="900" font-size="9" letter-spacing="0.4em">CIVIL DEFENCE</text>
  <text x="${README_BADGE_WIDTH - 24}" y="11" text-anchor="end" fill="${escAttr(palette.accent2)}" font-family="ui-monospace, Menlo, monospace" font-size="8" letter-spacing="0.32em">MINISTRY · DEPOCALYPSE</text>

  <text x="24" y="28" fill="${escAttr(palette.accent)}" font-family="'Helvetica Neue', Arial, sans-serif" font-weight="900" font-size="9" letter-spacing="0.32em">CIVIL DEFENCE NOTICE</text>
  ${titleBlock(ctx, 24, 220)}
  ${stampLabel(24, 86, 160, 20, ctx.theme.stamp, { colour: palette.accent, outline: palette.accent, rotation: 0 })}

  ${scoreColumn(ctx, README_BADGE_WIDTH - 110)}
  <g opacity="0.65">
    ${motifs["nuclear-trefoil"]?.({
      cx: 282,
      cy: README_BADGE_HEIGHT / 2,
      size: 60,
      accent: palette.accent,
      shadow: palette.muted,
    }) ?? ""}
  </g>
  ${grainOverlay(ctx)}
  <text x="24" y="${README_BADGE_HEIGHT - 4}" fill="${escAttr(palette.fg)}" font-family="'Helvetica Neue', Arial, sans-serif" font-weight="700" font-size="8" letter-spacing="0.32em">${escText(ctx.accentLabel.toUpperCase())}</text>`;
}

/** Beyond Repair — rusted industrial failure plate. */
function layoutIndustrialPlate(ctx: LayoutContext): string {
  const ns = ctx.ns;
  const palette = ctx.theme.palette;
  return `${defs(
    grainFilter(`${ns}-grain`, 0.24, 0.85, 79),
    rustPattern(`${ns}-rust`, palette.bg, palette.muted)
  )}
  <rect x="0" y="0" width="${README_BADGE_WIDTH}" height="${README_BADGE_HEIGHT}" fill="url(#${ns}-rust)"/>
  <!-- Bolt corners -->
  ${[
    [14, 14],
    [README_BADGE_WIDTH - 14, 14],
    [14, README_BADGE_HEIGHT - 14],
    [README_BADGE_WIDTH - 14, README_BADGE_HEIGHT - 14],
  ]
    .map(
      ([cx, cy]) =>
        `<circle cx="${cx}" cy="${cy}" r="4" fill="${escAttr(palette.muted)}" stroke="${escAttr(palette.bg)}" stroke-width="1"/>`
    )
    .join("")}

  <!-- Engraved panel -->
  <rect x="28" y="20" width="${README_BADGE_WIDTH - 56}" height="${README_BADGE_HEIGHT - 40}" fill="rgba(0,0,0,0.42)" stroke="${escAttr(palette.fg)}" stroke-width="1"/>
  <text x="38" y="30" fill="${escAttr(palette.fg)}" font-family="ui-monospace, Menlo, monospace" font-size="8" letter-spacing="0.32em">QC FAIL · MFG ${(ctx.scoreShown % 99).toString().padStart(2, "0")}</text>
  ${titleBlock(ctx, 38, 220)}

  <!-- REFUSED stamp big -->
  ${stampLabel(38, 80, 180, 24, ctx.theme.stamp, { colour: palette.accent2, outline: palette.accent2, rotation: -6 })}

  ${scoreColumn(ctx, README_BADGE_WIDTH - 110)}
  ${grainOverlay(ctx)}
  <text x="38" y="${README_BADGE_HEIGHT - 4}" fill="${escAttr(palette.fg)}" font-family="ui-monospace, Menlo, monospace" font-size="8" letter-spacing="0.32em">${escText("cannot be repaired · depocalypse".toUpperCase())}</text>`;
}

// ── Tiny helpers ────────────────────────────────────────────────────────

function scoreToCertificateLabel(
  rarity: AchievementReadmeBadgeInput["rarity"]
): string {
  switch (rarity) {
    case "common":
      return "U";
    case "uncommon":
      return "PG";
    case "rare":
      return "12";
    case "cursed":
      return "18";
    case "legendary":
      return "R18";
    case "illegal-after-watershed":
      return "X";
  }
}

/**
 * Deterministic 32-bit hash → short hex string. Used to namespace
 * `<defs>` ids so multiple badges on one page never clash.
 */
function stableHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).slice(0, 6);
}
