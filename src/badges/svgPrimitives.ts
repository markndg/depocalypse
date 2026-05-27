/**
 * Reusable, self-contained SVG primitives for the Depocalypse badge
 * system. Everything in this file is plain string SVG — no external
 * assets, no fonts, no canvas, no foreignObject.
 *
 * Two output sizes consume these primitives:
 *
 *   - README badge   420 × 120  (`readmeBadge.ts`)
 *   - Poster badge  1200 × 300  (`posterBadge.ts`)
 *
 * The primitives are intentionally cheap to render. GitHub renders
 * `<img>`-embedded SVGs aggressively and strips anything that smells
 * like script, foreignObject, or external network access, so we keep
 * the surface small and predictable.
 */

// ── Escaping ────────────────────────────────────────────────────────────

const TEXT_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Escape arbitrary text for use inside SVG `<text>` / `<tspan>` nodes.
 * The output is safe to drop directly into element bodies.
 */
export function escText(input: unknown): string {
  return String(input ?? "").replace(/[&<>"']/g, (c) => TEXT_ESCAPES[c] ?? c);
}

/**
 * Escape values destined for attribute positions. We additionally
 * collapse control characters so accidental newlines from theme data
 * cannot break attribute quoting.
 */
export function escAttr(input: unknown): string {
  return String(input ?? "")
    .replace(/[&<>"']/g, (c) => TEXT_ESCAPES[c] ?? c)
    .replace(/[\u0000-\u001f\u007f]/g, " ");
}

// ── Text layout ─────────────────────────────────────────────────────────

/**
 * Greedy word-wrap to a given column count, returning at most `maxLines`
 * lines. We measure in characters because we render in monospaced or
 * fixed-width slabs — close enough for badge layout.
 */
export function wrapText(
  text: string,
  maxCharsPerLine: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  // If we truncated, replace the last line's tail with an ellipsis.
  if (lines.length === maxLines) {
    const last = lines[maxLines - 1]!;
    if (last.length > maxCharsPerLine) {
      lines[maxLines - 1] = `${last.slice(0, maxCharsPerLine - 1)}…`;
    }
  }
  return lines;
}

/**
 * Pick a contrasting text colour (black or white) against a given
 * hex background. Used for stamps and chips where the background
 * comes from a theme palette.
 */
export function pickContrast(hex: string): "#100404" | "#ffffff" {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#ffffff";
  const n = parseInt(m[1]!, 16);
  const r = (n >> 16) & 0xff;
  const g = (n >> 8) & 0xff;
  const b = n & 0xff;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return luma > 165 ? "#100404" : "#ffffff";
}

// ── Stable randomness ───────────────────────────────────────────────────

/**
 * Tiny deterministic PRNG (mulberry32). Used by primitives that want a
 * touch of texture (specks, halftone dots, distressed marks). Same
 * seed → same output forever, which keeps badge SVGs byte-stable.
 */
export function makeRand(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Filters & patterns ──────────────────────────────────────────────────

/**
 * A subtle film-grain filter. `seed` lets us vary the noise per badge
 * without collapsing into an obvious tile. `opacity` controls how
 * visible the grain is overall.
 */
export function grainFilter(
  id: string,
  opacity = 0.18,
  baseFrequency = 0.85,
  seed = 7
): string {
  return `
<filter id="${escAttr(id)}" x="0" y="0" width="100%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency="${baseFrequency}" numOctaves="2" seed="${seed}"/>
  <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${opacity} 0"/>
</filter>`;
}

/** Soft "halo" / outer-glow filter for neon-style accents. */
export function glowFilter(id: string, stdDev = 4): string {
  return `
<filter id="${escAttr(id)}" x="-50%" y="-50%" width="200%" height="200%">
  <feGaussianBlur stdDeviation="${stdDev}"/>
</filter>`;
}

/**
 * Repeating horizontal hairlines — gives a CRT/scan-line feel. Uses
 * a pattern so it tiles to any width cheaply.
 */
export function scanlinePattern(
  id: string,
  spacing = 3,
  colour = "rgba(0,0,0,0.18)"
): string {
  return `
<pattern id="${escAttr(id)}" patternUnits="userSpaceOnUse" width="${spacing}" height="${spacing}">
  <rect width="${spacing}" height="${spacing}" fill="transparent"/>
  <line x1="0" y1="0" x2="${spacing}" y2="0" stroke="${escAttr(colour)}" stroke-width="1"/>
</pattern>`;
}

/** Hazard stripes — alternating diagonal bars, used by infection badges. */
export function hazardStripesPattern(
  id: string,
  base = "#1a1207",
  stripe = "#ffd24a",
  stripeWidth = 14,
  gapWidth = 14
): string {
  const period = stripeWidth + gapWidth;
  return `
<pattern id="${escAttr(id)}" patternUnits="userSpaceOnUse" width="${period}" height="${period}" patternTransform="rotate(45)">
  <rect width="${period}" height="${period}" fill="${escAttr(base)}"/>
  <rect width="${stripeWidth}" height="${period}" fill="${escAttr(stripe)}"/>
</pattern>`;
}

/**
 * Paper / parchment texture — soft warm noise on top of a tinted base.
 * Used by folk-horror and public-information themes.
 */
export function parchmentPattern(id: string, base = "#e2cda0", flecks = "#7b5e2f"): string {
  return `
<pattern id="${escAttr(id)}" patternUnits="userSpaceOnUse" width="80" height="80">
  <rect width="80" height="80" fill="${escAttr(base)}"/>
  <circle cx="14" cy="22" r="1.1" fill="${escAttr(flecks)}" opacity="0.35"/>
  <circle cx="48" cy="10" r="0.8" fill="${escAttr(flecks)}" opacity="0.25"/>
  <circle cx="64" cy="40" r="1.4" fill="${escAttr(flecks)}" opacity="0.3"/>
  <circle cx="30" cy="58" r="0.9" fill="${escAttr(flecks)}" opacity="0.2"/>
  <circle cx="70" cy="72" r="1" fill="${escAttr(flecks)}" opacity="0.28"/>
</pattern>`;
}

/** Rusted/stamped metal pattern — for Beyond Repair and industrial badges. */
export function rustPattern(id: string, base = "#3a2210", rust = "#8a4626"): string {
  return `
<pattern id="${escAttr(id)}" patternUnits="userSpaceOnUse" width="120" height="120">
  <rect width="120" height="120" fill="${escAttr(base)}"/>
  <circle cx="22" cy="34" r="6" fill="${escAttr(rust)}" opacity="0.55"/>
  <circle cx="78" cy="20" r="3" fill="${escAttr(rust)}" opacity="0.45"/>
  <circle cx="100" cy="60" r="8" fill="${escAttr(rust)}" opacity="0.4"/>
  <circle cx="40" cy="80" r="5" fill="${escAttr(rust)}" opacity="0.5"/>
  <circle cx="14" cy="110" r="3" fill="${escAttr(rust)}" opacity="0.4"/>
</pattern>`;
}

/** VHS tracking lines — drifting horizontal noise across the surface. */
export function vhsTrackingPattern(id: string, colour = "rgba(255,255,255,0.06)"): string {
  return `
<pattern id="${escAttr(id)}" patternUnits="userSpaceOnUse" width="600" height="14">
  <rect width="600" height="14" fill="transparent"/>
  <rect x="20" y="2" width="220" height="1" fill="${escAttr(colour)}"/>
  <rect x="280" y="6" width="180" height="1" fill="${escAttr(colour)}"/>
  <rect x="80" y="10" width="120" height="1" fill="${escAttr(colour)}"/>
</pattern>`;
}

// ── Shape primitives ────────────────────────────────────────────────────

/**
 * A clipped-corner / tape-notch rounded rect — the badge silhouette
 * for tickets, evidence labels, and rental stickers.
 *
 *   ╭──────────╮
 *   │          │╲
 *   ╰──────────╯
 */
export function clippedTagPath(
  x: number,
  y: number,
  w: number,
  h: number,
  notch = 14,
  r = 8
): string {
  // Top-right notch + rounded corners.
  return [
    `M${x + r},${y}`,
    `H${x + w - notch}`,
    `L${x + w},${y + notch}`,
    `V${y + h - r}`,
    `Q${x + w},${y + h} ${x + w - r},${y + h}`,
    `H${x + r}`,
    `Q${x},${y + h} ${x},${y + h - r}`,
    `V${y + r}`,
    `Q${x},${y} ${x + r},${y}`,
    "Z",
  ].join(" ");
}

/**
 * Torn paper / contamination edge — a rough top or bottom stroke for
 * infection and folk-horror badges. `steps` controls the jagged
 * point count; `amp` is the vertical jag amplitude.
 */
export function tornEdgePath(
  x: number,
  y: number,
  w: number,
  steps = 18,
  amp = 4,
  seed = 11
): string {
  const rand = makeRand(seed);
  const segments: string[] = [`M${x},${y}`];
  for (let i = 1; i <= steps; i++) {
    const tx = x + (w * i) / steps;
    const ty = y + (rand() - 0.5) * amp * 2;
    segments.push(`L${tx.toFixed(1)},${ty.toFixed(1)}`);
  }
  return segments.join(" ");
}

/**
 * BBFC-style certificate disc/square. Returns a self-contained
 * group ready to drop into a badge. `style` selects rounded square
 * (classic BBFC) or full circle.
 */
export function bbfcCertificate(
  cx: number,
  cy: number,
  size: number,
  label: string,
  options: {
    style?: "square" | "circle";
    fill?: string;
    text?: string;
    border?: string;
  } = {}
): string {
  const fill = options.fill ?? "#ffd24a";
  const text = options.text ?? pickContrast(fill);
  const border = options.border ?? "#0e0a04";
  const half = size / 2;
  const shape =
    options.style === "circle"
      ? `<circle cx="${cx}" cy="${cy}" r="${half}" fill="${escAttr(fill)}" stroke="${escAttr(border)}" stroke-width="2"/>`
      : `<rect x="${cx - half}" y="${cy - half}" width="${size}" height="${size}" rx="${Math.max(4, size / 6)}" fill="${escAttr(fill)}" stroke="${escAttr(border)}" stroke-width="2"/>`;
  return `<g class="bbfc">
  ${shape}
  <text x="${cx}" y="${cy + size * 0.08}" text-anchor="middle" dominant-baseline="middle" fill="${escAttr(text)}" font-family="ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace" font-weight="700" font-size="${(size * 0.46).toFixed(1)}" letter-spacing="0.04em">${escText(label)}</text>
</g>`;
}

/**
 * Inline "stamp" panel — a rotated rectangular badge with a label,
 * mimicking ink-stamped certificates ("REFUSED", "GREATER GOOD",
 * "QUARANTINE", "NO RECOVERY PLAN").
 */
export function stampLabel(
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  options: { colour?: string; rotation?: number; outline?: string } = {}
): string {
  const colour = options.colour ?? "#ff2d2d";
  const outline = options.outline ?? colour;
  const rot = options.rotation ?? -8;
  return `<g transform="translate(${x},${y}) rotate(${rot} ${w / 2} ${h / 2})">
  <rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="${escAttr(outline)}" stroke-width="2.5" rx="4" opacity="0.95"/>
  <text x="${w / 2}" y="${h / 2 + 1}" text-anchor="middle" dominant-baseline="middle" fill="${escAttr(colour)}" font-family="'Impact', 'Arial Black', sans-serif" font-weight="900" font-size="${Math.min(h * 0.62, 22)}" letter-spacing="0.12em">${escText(label.toUpperCase())}</text>
</g>`;
}

/**
 * Small chip / pill text label, used for rarity markers and
 * "lower is better" microcopy at the foot of a badge.
 */
export function chipLabel(
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  options: { fill?: string; text?: string; border?: string } = {}
): string {
  const fill = options.fill ?? "rgba(0,0,0,0.45)";
  const colour = options.text ?? "#f5e8c8";
  const border = options.border ?? "rgba(255,255,255,0.18)";
  return `<g>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${escAttr(fill)}" stroke="${escAttr(border)}"/>
  <text x="${x + w / 2}" y="${y + h / 2 + 0.5}" text-anchor="middle" dominant-baseline="middle" fill="${escAttr(colour)}" font-family="ui-monospace, 'SFMono-Regular', Menlo, monospace" font-weight="600" font-size="${Math.max(8, h * 0.55)}" letter-spacing="0.16em">${escText(text.toUpperCase())}</text>
</g>`;
}

// ── Silhouette motifs ───────────────────────────────────────────────────

/**
 * Motif drawing functions take a position and accent colours and
 * return a self-contained `<g>`. Every motif is built from simple
 * paths/shapes — no external imagery.
 */
export interface MotifContext {
  cx: number;
  cy: number;
  size: number;
  accent: string;
  shadow: string;
}

export const motifs: Record<string, (m: MotifContext) => string> = {
  /** Cornetto Clean — outstretched zombie hand. */
  "zombie-hand": ({ cx, cy, size, accent, shadow }) => {
    const s = size / 64;
    return `<g transform="translate(${cx - size / 2},${cy - size / 2}) scale(${s})">
  <path d="M22 56 C18 50 18 38 22 30 L26 22 L30 28 L30 12 L34 12 L34 28 L38 18 L42 22 L42 30 L46 22 L50 26 L48 38 C48 46 44 54 38 58 Z" fill="${escAttr(accent)}" stroke="${escAttr(shadow)}" stroke-width="1.5"/>
  <path d="M28 32 L28 18 M34 28 L34 14" stroke="${escAttr(shadow)}" stroke-width="1.2" opacity="0.6"/>
</g>`;
  },
  /** Greater Good — police chevron / sergeant's stripes. */
  "police-chevron": ({ cx, cy, size, accent, shadow }) => {
    const half = size / 2;
    return `<g transform="translate(${cx},${cy})">
  <path d="M-${half} ${half * 0.4} L0 -${half * 0.4} L${half} ${half * 0.4} L${half} ${half * 0.7} L0 -${half * 0.1} L-${half} ${half * 0.7} Z" fill="${escAttr(accent)}" stroke="${escAttr(shadow)}" stroke-width="1.5"/>
  <path d="M-${half * 0.85} ${half * 0.15} L0 -${half * 0.55} L${half * 0.85} ${half * 0.15} L${half * 0.85} ${half * 0.45} L0 -${half * 0.25} L-${half * 0.85} ${half * 0.45} Z" fill="${escAttr(shadow)}" opacity="0.65"/>
</g>`;
  },
  /** Last Orders — pint with foam and alien glow ring. */
  "glowing-pint": ({ cx, cy, size, accent, shadow }) => {
    const s = size / 64;
    return `<g transform="translate(${cx - size / 2},${cy - size / 2}) scale(${s})">
  <ellipse cx="32" cy="14" rx="18" ry="4" fill="#f1ead7" opacity="0.9"/>
  <path d="M14 14 L18 56 Q18 60 22 60 L42 60 Q46 60 46 56 L50 14 Z" fill="${escAttr(accent)}" stroke="${escAttr(shadow)}" stroke-width="1.5"/>
  <ellipse cx="32" cy="14" rx="18" ry="4" fill="none" stroke="${escAttr(shadow)}" stroke-width="1.5"/>
  <circle cx="32" cy="36" r="22" fill="none" stroke="${escAttr(accent)}" stroke-width="1.5" opacity="0.45"/>
</g>`;
  },
  /** Infection Detected — biohazard trefoil. */
  biohazard: ({ cx, cy, size, accent, shadow }) => {
    const r = size / 2;
    return `<g transform="translate(${cx},${cy})">
  <circle r="${r * 0.18}" fill="${escAttr(shadow)}"/>
  ${[0, 120, 240]
    .map(
      (a) => `<g transform="rotate(${a})">
    <circle cx="0" cy="-${r * 0.62}" r="${r * 0.34}" fill="${escAttr(accent)}" stroke="${escAttr(shadow)}" stroke-width="1.5"/>
    <path d="M0 -${r * 0.62} L0 -${r * 0.18}" stroke="${escAttr(shadow)}" stroke-width="${r * 0.18}"/>
  </g>`
    )
    .join("")}
</g>`;
  },
  /** Hunted — wolf silhouette under a moon. */
  "wolf-and-moon": ({ cx, cy, size, accent, shadow }) => {
    const s = size / 64;
    return `<g transform="translate(${cx - size / 2},${cy - size / 2}) scale(${s})">
  <circle cx="48" cy="14" r="9" fill="${escAttr(accent)}"/>
  <circle cx="51" cy="11" r="9" fill="${escAttr(shadow)}"/>
  <path d="M6 56 L14 36 L20 40 L24 26 L30 38 L40 26 L46 40 L54 32 L58 56 Z" fill="${escAttr(shadow)}"/>
</g>`;
  },
  /** You Opened It — puzzle box geometry. */
  "puzzle-cube": ({ cx, cy, size, accent, shadow }) => {
    const half = size / 2;
    return `<g transform="translate(${cx},${cy})">
  <rect x="-${half}" y="-${half}" width="${size}" height="${size}" fill="${escAttr(shadow)}" stroke="${escAttr(accent)}" stroke-width="2"/>
  <line x1="-${half}" y1="-${half * 0.33}" x2="${half}" y2="-${half * 0.33}" stroke="${escAttr(accent)}" stroke-width="1"/>
  <line x1="-${half}" y1="${half * 0.33}" x2="${half}" y2="${half * 0.33}" stroke="${escAttr(accent)}" stroke-width="1"/>
  <line x1="-${half * 0.33}" y1="-${half}" x2="-${half * 0.33}" y2="${half}" stroke="${escAttr(accent)}" stroke-width="1"/>
  <line x1="${half * 0.33}" y1="-${half}" x2="${half * 0.33}" y2="${half}" stroke="${escAttr(accent)}" stroke-width="1"/>
  <circle r="${half * 0.18}" fill="${escAttr(accent)}"/>
</g>`;
  },
  /** Strange Rituals — folk sun. */
  "wicker-sun": ({ cx, cy, size, accent, shadow }) => {
    const r = size / 2;
    const rays = 12;
    const lines = Array.from({ length: rays }, (_, i) => {
      const a = (i / rays) * Math.PI * 2;
      const x1 = Math.cos(a) * r * 0.5;
      const y1 = Math.sin(a) * r * 0.5;
      const x2 = Math.cos(a) * r * 0.95;
      const y2 = Math.sin(a) * r * 0.95;
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${escAttr(shadow)}" stroke-width="2" stroke-linecap="round"/>`;
    }).join("");
    return `<g transform="translate(${cx},${cy})">
  ${lines}
  <circle r="${r * 0.45}" fill="${escAttr(accent)}" stroke="${escAttr(shadow)}" stroke-width="2"/>
  <circle r="${r * 0.2}" fill="${escAttr(shadow)}"/>
</g>`;
  },
  /** Seen Things — corrupted gravity ring. */
  "gravity-ring": ({ cx, cy, size, accent, shadow }) => {
    const r = size / 2;
    return `<g transform="translate(${cx},${cy})">
  <circle r="${r * 0.95}" fill="none" stroke="${escAttr(shadow)}" stroke-width="2"/>
  <circle r="${r * 0.7}" fill="none" stroke="${escAttr(accent)}" stroke-width="2"/>
  <circle r="${r * 0.45}" fill="none" stroke="${escAttr(shadow)}" stroke-width="1"/>
  <circle r="${r * 0.2}" fill="${escAttr(accent)}"/>
</g>`;
  },
  /** Too Deep — headlamp cone in a cave. */
  "cave-headlamp": ({ cx, cy, size, accent, shadow }) => {
    const s = size / 64;
    return `<g transform="translate(${cx - size / 2},${cy - size / 2}) scale(${s})">
  <path d="M8 56 L32 14 L56 56 Z" fill="${escAttr(shadow)}"/>
  <path d="M22 56 L32 26 L42 56 Z" fill="${escAttr(accent)}" opacity="0.75"/>
  <circle cx="32" cy="20" r="3" fill="${escAttr(accent)}"/>
</g>`;
  },
  /** No Recovery Plan — nuclear trefoil. */
  "nuclear-trefoil": ({ cx, cy, size, accent, shadow }) => {
    const r = size / 2;
    return `<g transform="translate(${cx},${cy})">
  <circle r="${r * 0.2}" fill="${escAttr(shadow)}"/>
  ${[0, 120, 240]
    .map(
      (a) => `<g transform="rotate(${a})">
    <path d="M-${r * 0.55} -${r * 0.18} L0 -${r * 0.95} L${r * 0.55} -${r * 0.18} A${r * 0.55} ${r * 0.55} 0 0 0 -${r * 0.55} -${r * 0.18} Z" fill="${escAttr(accent)}" stroke="${escAttr(shadow)}" stroke-width="1.5"/>
  </g>`
    )
    .join("")}
</g>`;
  },
  /** Beyond Repair — broken gear. */
  "broken-gear": ({ cx, cy, size, accent, shadow }) => {
    const r = size / 2;
    const teeth = 10;
    const tooths = Array.from({ length: teeth }, (_, i) => {
      const a = (i / teeth) * Math.PI * 2;
      const x = Math.cos(a) * r * 0.92;
      const y = Math.sin(a) * r * 0.92;
      return `<rect x="${(x - 4).toFixed(1)}" y="${(y - 4).toFixed(1)}" width="8" height="8" fill="${escAttr(shadow)}"/>`;
    }).join("");
    return `<g transform="translate(${cx},${cy})">
  ${tooths}
  <circle r="${r * 0.78}" fill="${escAttr(accent)}" stroke="${escAttr(shadow)}" stroke-width="2"/>
  <circle r="${r * 0.32}" fill="${escAttr(shadow)}"/>
  <path d="M-${r * 0.55} ${r * 0.55} L${r * 0.55} -${r * 0.55}" stroke="${escAttr(shadow)}" stroke-width="3" opacity="0.7"/>
</g>`;
  },
  /** Generic ghost — a soft semi-circle with eye holes. */
  ghost: ({ cx, cy, size, accent, shadow }) => {
    const s = size / 64;
    return `<g transform="translate(${cx - size / 2},${cy - size / 2}) scale(${s})">
  <path d="M10 56 L10 28 A22 22 0 0 1 54 28 L54 56 L48 52 L42 56 L36 52 L30 56 L24 52 L18 56 Z" fill="${escAttr(accent)}" stroke="${escAttr(shadow)}" stroke-width="1.5"/>
  <circle cx="26" cy="32" r="3" fill="${escAttr(shadow)}"/>
  <circle cx="38" cy="32" r="3" fill="${escAttr(shadow)}"/>
</g>`;
  },
  /** Candelabra — crimson-gothic studio vibe. */
  candelabra: ({ cx, cy, size, accent, shadow }) => {
    const s = size / 64;
    return `<g transform="translate(${cx - size / 2},${cy - size / 2}) scale(${s})">
  <rect x="30" y="20" width="4" height="34" fill="${escAttr(shadow)}"/>
  <rect x="20" y="50" width="24" height="4" fill="${escAttr(shadow)}"/>
  <path d="M18 30 Q18 20 30 22 M46 30 Q46 20 34 22" fill="none" stroke="${escAttr(shadow)}" stroke-width="3"/>
  <ellipse cx="18" cy="18" rx="3" ry="6" fill="${escAttr(accent)}"/>
  <ellipse cx="32" cy="14" rx="3" ry="7" fill="${escAttr(accent)}"/>
  <ellipse cx="46" cy="18" rx="3" ry="6" fill="${escAttr(accent)}"/>
</g>`;
  },
  /** Crow on a spire. */
  "crow-and-spire": ({ cx, cy, size, accent, shadow }) => {
    const s = size / 64;
    return `<g transform="translate(${cx - size / 2},${cy - size / 2}) scale(${s})">
  <path d="M30 8 L34 8 L36 50 L28 50 Z" fill="${escAttr(shadow)}"/>
  <path d="M20 22 Q28 18 34 22 Q40 18 48 22 Q42 28 32 28 Q22 28 20 22 Z" fill="${escAttr(accent)}" stroke="${escAttr(shadow)}" stroke-width="1"/>
  <circle cx="38" cy="20" r="1.5" fill="${escAttr(shadow)}"/>
</g>`;
  },
};

// ── Compose helpers ─────────────────────────────────────────────────────

/**
 * Wrap a list of defs (filters, patterns, gradients) in a single
 * `<defs>` block, deduplicated by id.
 */
export function defs(...nodes: string[]): string {
  return `<defs>\n${nodes.filter(Boolean).join("\n")}\n</defs>`;
}

/**
 * Render a single line of SVG text. We never insert raw HTML; if
 * the caller wants escaping they should use `escText` themselves
 * for the body.
 */
export function svgText(
  x: number,
  y: number,
  body: string,
  options: {
    fontSize?: number;
    fontFamily?: string;
    fill?: string;
    weight?: number | string;
    anchor?: "start" | "middle" | "end";
    letterSpacing?: string;
  } = {}
): string {
  const family =
    options.fontFamily ??
    "'Helvetica Neue', 'Arial Black', 'Impact', sans-serif";
  return `<text x="${x}" y="${y}" text-anchor="${options.anchor ?? "start"}" font-family="${escAttr(family)}" font-size="${options.fontSize ?? 16}" font-weight="${options.weight ?? 700}" fill="${escAttr(options.fill ?? "#ffffff")}"${options.letterSpacing ? ` letter-spacing="${escAttr(options.letterSpacing)}"` : ""}>${body}</text>`;
}
