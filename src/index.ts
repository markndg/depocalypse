export { scan, scanAll, buildGraph, explainWhy } from "./scanner/index.js";
export {
  detectEcosystems,
  pickPrimary,
  normalizeEcosystemId,
  ECOSYSTEM_SCANNERS,
  supportLevel,
} from "./ecosystems/detect.js";
export { javascriptScanner } from "./ecosystems/javascript/scanner.js";
export { pythonScanner } from "./ecosystems/python/scanner.js";
export { rustScanner } from "./ecosystems/rust/scanner.js";
export { goScanner } from "./ecosystems/go/scanner.js";
export { computeScore } from "./scoring/score.js";
export {
  classify,
  CLASSIFICATIONS,
  CLASSIFICATION_TABLE,
  BRITISH_LEYLAND,
  classifyByScore,
  nextBetter,
  nextWorse,
  allClassifications,
} from "./scoring/classifications.js";
export { chastise } from "./scoring/chastise.js";
export { renderTerminalReport } from "./output/terminal.js";
export { renderJson } from "./output/json.js";
export {
  buildClassificationJson,
  renderClassificationJson,
} from "./output/classificationJson.js";
export { renderHtmlReport } from "./report/html.js";
export {
  renderBadge,
  renderPosterBadge,
  renderClassificationBadge,
  renderClassificationReadmeBadge,
  renderClassificationPosterBadge,
  renderLockedBadge,
  renderLockedReadmeBadge,
  renderLockedPosterBadge,
  renderAchievementBadgeReadme,
  README_BADGE_WIDTH,
  README_BADGE_HEIGHT,
  POSTER_BADGE_WIDTH,
  POSTER_BADGE_HEIGHT,
} from "./report/badge.js";
export {
  renderReadmeBadge,
  renderAchievementReadmeBadge,
} from "./badges/readmeBadge.js";
export {
  loadAtlasManifest,
  hasAtlasBadge,
  extractBadgeByScore,
  extractHiddenBadge,
  inspectAtlas,
} from "./badges/atlas.js";
export type { AtlasManifest, AtlasBadgeRegion, ExtractResult } from "./badges/atlas.js";
export { generateAllBadges, renderGalleryHtml } from "./report/gallery.js";
export { getFilmTheme } from "./badges/filmThemes.js";
export { getBadgeTheme } from "./badges/filmThemeRegistry.js";
export type { FilmTheme, VisualThemeId, MotifId, LayoutId, ResolvedPalette } from "./badges/filmThemes.js";
export { composeBadge, BADGE_WIDTH, BADGE_HEIGHT } from "./badges/badgeCompositor.js";
export {
  computeAchievements,
  renderAchievementBadge,
  buildBadgesJson,
} from "./badges/achievements.js";
export { ACHIEVEMENT_RULES } from "./badges/achievementRules.js";
export type {
  AchievementBadge,
  AchievementRarity,
  BadgesJsonPayload,
} from "./badges/achievements.js";
export type { AchievementRule } from "./badges/achievementRules.js";
export { computeCursedChain } from "./analysis/cursedChain.js";
export type { CursedChain, CursedChainStep } from "./analysis/cursedChain.js";
export { computeBlastRadius } from "./analysis/blastRadius.js";
export type { BlastRadiusEntry } from "./analysis/blastRadius.js";
export { inferArchetype } from "./analysis/archetype.js";
export type { ArchetypeId, ArchetypeVerdict } from "./analysis/archetype.js";
export { getTheme, listThemes } from "./report/themes.js";
export type {
  EcosystemId,
  ScanConfidence,
  SupportedFeatures,
  EcosystemDetection,
  EcosystemScanner,
} from "./ecosystems/types.js";
export type {
  ScanOptions,
  ScanResult,
  HorrorScore,
  HorrorClassification,
  Classification,
  Chastisement,
  Certificate,
  Rarity,
  ClassificationPalette,
  ThemeName,
  PackageNode,
  DependencyEdge,
} from "./types.js";
