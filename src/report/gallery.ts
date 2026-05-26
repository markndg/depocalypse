import type { HorrorClassification, HorrorScore, ThemeName } from "../types.js";
import { BRITISH_LEYLAND, allClassifications } from "../scoring/classificationTable.js";
import {
  renderClassificationReadmeBadge,
  renderClassificationPosterBadge,
  renderLockedReadmeBadge,
  renderLockedPosterBadge,
} from "./badge.js";
import { getTheme } from "./themes.js";
import { getFilmTheme } from "../badges/filmThemes.js";
import type { AchievementBadge } from "../badges/achievements.js";

export interface GalleryOptions {
  theme: ThemeName;
  /**
   * Optional set of achievements to render in the gallery alongside
   * the classification badges. When omitted, the gallery only shows
   * the 101 classifications.
   */
  achievements?: AchievementBadge[];
  /**
   * Which size to render:
   *   - `"readme"` (default) → 420×120 compact badges
   *   - `"poster"`           → 1200×300 collector posters
   */
  size?: "readme" | "poster";
  /**
   * When rendering the gallery HTML, the caller can pass the poster
   * file set so the gallery can show both sizes side-by-side without
   * generating SVGs again.
   */
  posterFiles?: GeneratedBadgeFile[];
  /**
   * Slugs for which a premium atlas PNG has been written to the same
   * directory as the SVG. The gallery will prefer the PNG for these
   * "hero" classifications and add a `premium` badge marker.
   */
  atlasPngSlugs?: ReadonlySet<string>;
}

export interface GeneratedBadgeFile {
  /** Filename stem (no .svg). */
  slug: string;
  /** SVG contents. */
  svg: string;
  /** True if this is the user's current classification. */
  isCurrent: boolean;
  /** True if locked (not earned in this scan). */
  isLocked: boolean;
  /** The classification this badge represents. */
  classification: HorrorClassification;
}

/**
 * Generate all 101 classification badges plus the hidden Beyond Repair.
 *
 * Earned classifications (current score, or any cleaner score the user
 * could plausibly have hit) are rendered in full colour. All others are
 * rendered as locked placeholders. The Beyond Repair badge is only
 * unlocked when the raw score exceeds 100.
 *
 * For a normal scan, the only "unlocked" badge is the current one.
 * Earlier (cleaner) badges are not retroactively unlocked because they
 * represent properties this project did not have.
 */
export function generateAllBadges(
  score: HorrorScore,
  options: GalleryOptions
): GeneratedBadgeFile[] {
  const size = options.size ?? "readme";
  const render = (cls: HorrorClassification, displayScore: number): string =>
    size === "poster"
      ? renderClassificationPosterBadge(cls, displayScore)
      : renderClassificationReadmeBadge(cls, displayScore);
  const renderLocked = (cls: HorrorClassification): string =>
    size === "poster" ? renderLockedPosterBadge(cls) : renderLockedReadmeBadge(cls);

  const files: GeneratedBadgeFile[] = [];
  for (const cls of allClassifications()) {
    const isCurrent = cls.score === score.classification.score;
    const isLocked = !isCurrent;
    const svg = isLocked ? renderLocked(cls) : render(cls, score.total);
    files.push({
      slug: cls.badgeSlug,
      svg,
      isCurrent,
      isLocked,
      classification: cls,
    });
  }
  // Hidden Beyond Repair always rendered locked unless the raw score blew past 100.
  const blIsCurrent = score.classification.score > 100;
  const blSvg = blIsCurrent
    ? render(BRITISH_LEYLAND, Math.max(101, Math.round(score.rawTotal)))
    : renderLocked(BRITISH_LEYLAND);
  files.push({
    slug: BRITISH_LEYLAND.badgeSlug,
    svg: blSvg,
    isCurrent: blIsCurrent,
    isLocked: !blIsCurrent,
    classification: BRITISH_LEYLAND,
  });
  return files;
}

/**
 * Render the gallery.html page that displays every classification badge
 * (locked + unlocked) in a single browsable grid. Standalone — no
 * external assets required.
 */
export function renderGalleryHtml(
  score: HorrorScore,
  files: GeneratedBadgeFile[],
  options: GalleryOptions
): string {
  const theme = getTheme(options.theme);
  const posterBySlug = new Map<string, GeneratedBadgeFile>();
  for (const p of options.posterFiles ?? []) posterBySlug.set(p.slug, p);

  const cards = files
    .map((f) => {
      const cls = f.classification;
      const film = getFilmTheme(cls);
      const isHidden = cls.score > 100;
      const stateClass = f.isCurrent
        ? "current"
        : f.isLocked
        ? cls.rarity === "legendary-clean"
          ? "locked legendary"
          : isHidden
          ? "locked hidden"
          : "locked"
        : "earned";
      const lockedLine = f.isLocked
        ? isHidden
          ? '<div class="lockedline">Hidden tier. Catastrophic and unrepairable.</div>'
          : cls.rarity === "legendary-clean"
          ? '<div class="lockedline">Clean code required. Probably unnatural.</div>'
          : '<div class="lockedline">Not earned in this scan.</div>'
        : "";
      const hasAtlasPng = options.atlasPngSlugs?.has(f.slug) ?? false;
      const readmeHref = hasAtlasPng ? `./${f.slug}.png` : `./${f.slug}.svg`;
      const hasPoster = posterBySlug.has(f.slug);
      const posterHref = hasPoster ? `./posters/${f.slug}.svg` : null;
      const ariaCurrent = f.isCurrent ? ' aria-current="true"' : "";
      const lockChip = f.isLocked ? '<span class="chip lock">LOCKED</span>' : '<span class="chip unlock">UNLOCKED</span>';
      const premiumChip = hasAtlasPng ? '<span class="chip premium">PREMIUM</span>' : "";
      const posterPreview = posterHref
        ? `<details class="poster-toggle"><summary>Show collector poster (1200×300)</summary><a class="gposter" href="${esc(posterHref)}"><img src="${esc(posterHref)}" alt="${esc(cls.title)} collector poster" loading="lazy" /></a></details>`
        : "";
      return `<article class="gcard ${stateClass} rarity-${cls.rarity}" data-score="${cls.score}" data-rarity="${cls.rarity}" data-theme="${esc(film.visualThemeId)}"${ariaCurrent}>
  <div class="ghead">
    <div class="gscore">${esc(isHidden ? "101+" : String(cls.score).padStart(3, "0"))}</div>
    <div class="gchips">${lockChip}${premiumChip}<span class="chip rarity">${esc(cls.rarity)}</span><span class="chip cert">${esc(cls.certificate)}</span></div>
  </div>
  <div class="gtitle">${esc(cls.title)}</div>
  <div class="gsubtitle">${esc(cls.subtitle)}</div>
  <a class="gbadge" href="${esc(readmeHref)}" aria-label="${esc(cls.title)} README badge"><img src="${esc(readmeHref)}" alt="${esc(cls.title)} README badge" loading="lazy" /></a>
  ${posterPreview}
  <div class="gthemechip" title="Visual theme">${esc(prettifyTheme(film.visualThemeId))}</div>
  ${lockedLine}
</article>`;
    })
    .join("\n");

  const achievements = options.achievements ?? [];
  const achievementCards = achievements
    .map((a) => {
      const stateClass = a.earned
        ? a.rarity === "legendary"
          ? "earned legendary"
          : "earned"
        : "locked";
      const lockChip = a.earned
        ? '<span class="chip unlock">UNLOCKED</span>'
        : '<span class="chip lock">LOCKED</span>';
      const badgeHref = `./achievement-${a.id}.svg`;
      const artwork = a.earned
        ? `<a class="gbadge" href="${esc(badgeHref)}" aria-label="${esc(a.title)} badge"><img src="${esc(badgeHref)}" alt="${esc(a.title)} badge" loading="lazy" /></a>`
        : // Locked silhouette: no preview of unearned art.
          `<div class="achv-silhouette"><div class="achv-silhouette-mark">?</div><div class="achv-silhouette-label">LOCKED</div></div>`;
      const meta = a.earned
        ? `<div class="lockedline">${esc(a.reason)}</div>`
        : `<div class="lockedline">${esc(a.description)}</div>`;
      return `<article class="gcard achv ${stateClass} rarity-achv-${a.rarity}" data-kind="achievement" data-rarity="achv-${a.rarity}">
  <div class="ghead">
    <div class="gscore">${esc(a.emoji)}</div>
    <div class="gchips">${lockChip}<span class="chip rarity">${esc(a.rarity)}</span></div>
  </div>
  <div class="gtitle">${esc(a.title)}</div>
  <div class="gsubtitle">${esc(a.description)}</div>
  ${artwork}
  ${meta}
</article>`;
    })
    .join("\n");

  const achievementsSection = achievements.length === 0
    ? ""
    : `
  <section class="gsection">
    <h2 class="gsection-title">Achievement badges (${achievements.filter((a) => a.earned).length}/${achievements.length} earned)</h2>
    <div class="ggrid">${achievementCards}</div>
  </section>`;

  return `<!DOCTYPE html>
<html lang="en" data-theme="${theme.name}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Depocalypse — Classification Gallery</title>
<style>${galleryCss(theme)}</style>
</head>
<body>
  <header class="ghero">
    <h1>DEPOCALYPSE · CLASSIFICATION GALLERY</h1>
    <p class="muted">Every score from 0 to 100 unlocks a different badge. ${score.classification.score > 100 ? "You appear to have unlocked the hidden tier. Well done. Sort of." : "Earn cleaner badges by removing dependencies, scripts, and ritual offerings."}</p>
    <p class="muted">Current: <strong>${esc(String(score.total).padStart(3, "0"))} · ${esc(score.classification.title)}</strong> (${esc(score.classification.rarity)}). Every dependency removed is one step closer to the Cornetto.</p>
    <div class="gfilters" data-filter-group="classification">
      <button type="button" data-filter="all" class="active">All</button>
      <button type="button" data-filter="legendary-clean">Legendary clean</button>
      <button type="button" data-filter="clean">Clean</button>
      <button type="button" data-filter="mild">Mild</button>
      <button type="button" data-filter="unsettling">Unsettling</button>
      <button type="button" data-filter="grim">Grim</button>
      <button type="button" data-filter="cursed">Cursed</button>
      <button type="button" data-filter="catastrophic">Catastrophic</button>
    </div>
  </header>
  <section class="gsection">
    <h2 class="gsection-title">Classification badges</h2>
    <main class="ggrid">
      ${cards}
    </main>
  </section>
  ${achievementsSection}
<script>
const buttons = document.querySelectorAll('.gfilters[data-filter-group="classification"] button');
const classificationCards = document.querySelectorAll('.gcard:not(.achv)');
for (const b of buttons) {
  b.addEventListener('click', () => {
    for (const x of buttons) x.classList.remove('active');
    b.classList.add('active');
    const f = b.dataset.filter;
    for (const c of classificationCards) {
      c.style.display = (f === 'all' || c.dataset.rarity === f) ? '' : 'none';
    }
  });
}
const current = document.querySelector('.gcard.current');
if (current) current.scrollIntoView({ block: 'center' });
</script>
</body>
</html>`;
}

function galleryCss(theme: ReturnType<typeof getTheme>): string {
  return `
*,*::before,*::after{box-sizing:border-box;}
body { margin: 0; padding: 28px 24px 64px; background: ${theme.background}; color: ${theme.text}; font-family: ${theme.bodyFont}; }
h1 { font-family: ${theme.headingFont}; color: ${theme.accent}; letter-spacing: 0.08em; margin: 0 0 8px; }
.muted { color: ${theme.muted}; }
.ghero { margin-bottom: 22px; max-width: 1100px; }
.gfilters { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
.gfilters button { background: ${theme.surface}; color: ${theme.text}; border: 1px solid rgba(255,255,255,0.08); padding: 6px 12px; border-radius: 999px; cursor: pointer; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; font-family: ${theme.bodyFont}; }
.gfilters button.active { background: ${theme.danger}; color: #100404; border-color: ${theme.danger}; }
.ggrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 18px; }
.gcard { background: ${theme.surface}; border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 14px 14px 12px; display: flex; flex-direction: column; gap: 8px; position: relative; transition: transform 0.15s ease; }
.gcard:hover { transform: translateY(-2px); }
.gcard.locked { opacity: 0.62; filter: grayscale(35%); }
.gcard.locked.legendary { border-color: rgba(255,210,74,0.45); }
.gcard.locked.hidden { border-color: rgba(255,45,45,0.4); background: rgba(0,0,0,0.6); }
.gcard.current { border: 2px solid ${theme.danger}; box-shadow: 0 0 32px rgba(255,45,45,0.35); opacity: 1; filter: none; }
.gcard.current::before { content: "EARNED"; position: absolute; top: -10px; right: 12px; background: ${theme.danger}; color: #100404; font-family: ${theme.headingFont}; font-size: 11px; letter-spacing: 0.3em; padding: 3px 10px; border-radius: 4px; }
.gcard.rarity-legendary-clean.current { border-color: #ffd24a; box-shadow: 0 0 36px rgba(255,210,74,0.5); }
.gcard.rarity-legendary-clean.current::before { background: #ffd24a; }
.ghead { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.gscore { font-family: ui-monospace, Menlo, monospace; font-size: 22px; color: ${theme.text}; letter-spacing: 0.18em; font-weight: 700; }
.gchips { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
.chip { font-size: 9px; letter-spacing: 0.25em; text-transform: uppercase; padding: 3px 8px; border-radius: 999px; background: rgba(255,255,255,0.07); color: ${theme.muted}; }
.chip.lock { background: rgba(255,255,255,0.05); color: ${theme.muted}; }
.chip.unlock { background: rgba(0,200,120,0.18); color: #7dffb0; }
.chip.premium { background: linear-gradient(90deg, rgba(255,215,0,0.18), rgba(255,140,0,0.18)); color: #ffd84a; letter-spacing: 0.1em; }
.chip.rarity { background: rgba(255,255,255,0.06); color: ${theme.accent}; }
.chip.cert { background: rgba(0,0,0,0.45); color: ${theme.text}; border: 1px solid ${theme.accent}; }
.gtitle { font-family: ${theme.headingFont}; color: ${theme.danger}; font-size: 18px; line-height: 1.15; }
.gsubtitle { font-size: 12px; color: ${theme.text}; opacity: 0.78; letter-spacing: 0.04em; }
.gbadge { display: block; border-radius: 8px; overflow: hidden; background: #000; }
.gbadge img { display: block; width: 100%; height: auto; }
.gthemechip { font-size: 10px; letter-spacing: 0.28em; text-transform: uppercase; color: ${theme.muted}; }
.lockedline { color: ${theme.muted}; font-size: 11px; font-style: italic; margin-top: 2px; }
.gsection { margin-bottom: 28px; }
.gsection-title { font-family: ${theme.headingFont}; color: ${theme.accent}; font-size: 18px; letter-spacing: 0.14em; margin: 24px 0 12px; }
.gcard.achv { border-color: rgba(255,210,74,0.25); }
.gcard.achv.earned { box-shadow: 0 0 26px rgba(255,210,74,0.18); }
.gcard.achv.earned.legendary { border-color: #ffd24a; box-shadow: 0 0 30px rgba(255,210,74,0.4); }
.gcard.achv.locked { opacity: 0.65; }
.gcard.achv.locked .gbadge { display: none; }
.achv-silhouette { aspect-ratio: 4 / 1; background: linear-gradient(180deg, rgba(0,0,0,0.6), rgba(0,0,0,0.3)); border: 1px dashed rgba(255,255,255,0.18); border-radius: 6px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
.achv-silhouette-mark { font-family: ${theme.headingFont}; font-size: 36px; color: rgba(255,255,255,0.18); letter-spacing: 0.1em; }
.achv-silhouette-label { font-family: ${theme.headingFont}; font-size: 11px; letter-spacing: 0.32em; color: ${theme.muted}; }
.poster-toggle { background: rgba(0,0,0,0.35); border-radius: 6px; padding: 6px 10px; font-size: 11px; color: ${theme.muted}; }
.poster-toggle summary { cursor: pointer; letter-spacing: 0.2em; text-transform: uppercase; }
.poster-toggle[open] summary { color: ${theme.accent}; margin-bottom: 6px; }
.gposter { display: block; margin-top: 8px; background: #000; border-radius: 6px; overflow: hidden; }
.gposter img { display: block; width: 100%; height: auto; }
`;
}

function prettifyTheme(id: string): string {
  return id
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function esc(s: string | number): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
