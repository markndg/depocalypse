import type {
  Certificate,
  ClassificationPalette,
  HorrorClassification,
  Rarity,
} from "../types.js";

/**
 * Collectible classification table for Depocalypse v2.
 *
 * One entry per integer score from 0 to 100, plus a hidden 101 entry
 * (Beyond Repair) used when the unclamped raw score exceeds 100.
 *
 * IMPORTANT: lower score is better. Score 0 (Cornetto Clean) is the
 * cleanest possible result. The first three entries are the Cornetto
 * Trilogy and are deliberately hard to earn; the scoring function
 * (see ./score.ts) is calibrated so only genuinely minimal, tidy
 * projects can produce a 0, 1, or 2.
 *
 * Titles are short label-only references to British and UK genre cinema,
 * dystopian fiction, and public-information films. They are labels, not
 * claims of licence, rights, or affiliation.
 */

/** A 2–4 word tagline for a classification. */
type Subtitle = string;

interface RawEntry {
  title: string;
  subtitle: Subtitle;
  description: string;
  emoji: string;
}

/**
 * The flat list (in score order) of 101 classifications. Author-defined
 * fields here; rarity/palette/certificate/badgeSlug are computed below.
 */
const RAW: RawEntry[] = [
  // ── Cornetto tier: 0–2, legendary clean ─────────────────────────────────
  {
    title: "Cornetto Clean",
    subtitle: "The gold standard",
    description: "The gold standard. Clean, funny, and somehow still alive.",
    emoji: "🍦",
  },
  {
    title: "Greater Good",
    subtitle: "Parish watch",
    description: "For the greater good. Very tidy. Slightly intense.",
    emoji: "🚓",
  },
  {
    title: "Last Orders",
    subtitle: "Quietly replaced",
    description: "Almost perfect, though something feels quietly replaced.",
    emoji: "🍺",
  },

  // ── Clean (3–10): tidy, the occasional draught from the window ──────────
  {
    title: "Allow It",
    subtitle: "Council-block tidy",
    description: "Council-block tidy. Allow it.",
    emoji: "🛹",
  },
  {
    title: "Mostly Cracking",
    subtitle: "One slightly automated trouser",
    description: "Mostly cracking. One slightly automated trouser.",
    emoji: "🧀",
  },
  {
    title: "Live Broadcast '92",
    subtitle: "The BBC said it was fine",
    description: "Probably fine. The BBC said so. In 1992. On Halloween.",
    emoji: "📺",
  },
  {
    title: "Drawn Curtains",
    subtitle: "Quiet and few packages",
    description: "Quiet, drawn curtains, very few packages.",
    emoji: "🕯",
  },
  {
    title: "The Quiet Mourner",
    subtitle: "Politely haunting",
    description: "Pale, polite, and only mildly haunting.",
    emoji: "🖤",
  },
  {
    title: "Monochrome Calm",
    subtitle: "Children, rendered calmly",
    description: "Children rendered in monochrome calm.",
    emoji: "🤍",
  },
  {
    title: "Anthology of Small Worries",
    subtitle: "Gentle in tone",
    description: "Anthology of small worries, gentle in tone.",
    emoji: "🎩",
  },
  {
    title: "Strictly Local Code",
    subtitle: "Nothing for you here",
    description: "Local code for local people. There's nothing for you here.",
    emoji: "🧥",
  },

  // ── Mild (11–25): edge of unease ────────────────────────────────────────
  {
    title: "Door Number 9",
    subtitle: "Tight, clever, upsetting",
    description: "Tight, clever, occasionally upsetting.",
    emoji: "🚪",
  },
  {
    title: "Modest Caravan Holiday",
    subtitle: "Light antisocial behaviour",
    description: "A modest road trip with light antisocial behaviour.",
    emoji: "🚐",
  },
  {
    title: "Pregnant With Regrets",
    subtitle: "All of them minor",
    description: "Pregnant with regrets, all of them minor.",
    emoji: "🪞",
  },
  {
    title: "Mostly Mushrooms",
    subtitle: "Slightly cursed",
    description: "Mostly mushrooms, slightly cursed.",
    emoji: "🍄",
  },
  {
    title: "Tidy Until It Isn't",
    subtitle: "Hammer in the boot",
    description: "Tidy until it isn't.",
    emoji: "🔨",
  },
  {
    title: "Devout, Alarming",
    subtitle: "Lovely flat though",
    description: "Devout, alarming, in a nice flat.",
    emoji: "🕯",
  },
  {
    title: "Stamped, Classified",
    subtitle: "Cleared for none",
    description: "Stamped, classified, troubling.",
    emoji: "📼",
  },
  {
    title: "Quiet Dread In A Bag",
    subtitle: "Cracked leather",
    description: "Quiet dread in a cracked leather bag.",
    emoji: "🕷",
  },
  {
    title: "Foley For Nightmares",
    subtitle: "Squelch, scream, repeat",
    description: "Foley work for nightmares.",
    emoji: "🎚",
  },
  {
    title: "Chartered Surveyor",
    subtitle: "Found-footage and clipboards",
    description: "Found-footage chartered surveyor.",
    emoji: "🎥",
  },
  {
    title: "Walls Are Recording",
    subtitle: "Worth a look",
    description: "Walls are recording. Worth a look.",
    emoji: "🧱",
  },
  {
    title: "Boffin In A Tie",
    subtitle: "Something in the soil",
    description: "Boffin in a tie, things in the soil.",
    emoji: "🚀",
  },
  {
    title: "Ornate Vengeance",
    subtitle: "Theatrical, baroque",
    description: "Ornate, theatrical, vengeance-coded.",
    emoji: "🎭",
  },
  {
    title: "Critics' Reviews Fatal",
    subtitle: "One star only",
    description: "Critics judged, reviews fatal.",
    emoji: "🎟",
  },
  {
    title: "Low On Cheer",
    subtitle: "Heritage cinema",
    description: "Heritage cinema, low on cheer.",
    emoji: "🪓",
  },

  // ── Unsettling (26–45): real concern, ill-defined ───────────────────────
  {
    title: "Rural Disquiet",
    subtitle: "Lots of birch",
    description: "Rural disquiet, lots of birch.",
    emoji: "🌿",
  },
  {
    title: "Drawing-Room Sigils",
    subtitle: "Posh occultists",
    description: "Posh occultists, drawing-room sigils.",
    emoji: "🕯",
  },
  {
    title: "Heritage Vampire",
    subtitle: "Glam soundtrack",
    description: "Heritage vampire, glam soundtrack.",
    emoji: "🦇",
  },
  {
    title: "Reanimated Stack",
    subtitle: "Lab gown, lab debt",
    description: "Reanimated stack. Bandaged seams.",
    emoji: "🧪",
  },
  {
    title: "Wrapped Tightly",
    subtitle: "Possibly cursed",
    description: "Wrapped tightly. Possibly cursed.",
    emoji: "🪞",
  },
  {
    title: "Infection Detected",
    subtitle: "Empty motorway",
    description: "Empty motorway. Bicycle. Mild concern.",
    emoji: "🚲",
  },
  {
    title: "Reinfection",
    subtitle: "Borders not closed",
    description: "Reinfection. Should have closed the borders.",
    emoji: "🚧",
  },
  {
    title: "Hunted",
    subtitle: "Squaddies vs the moor",
    description: "You are being hunted by things you do not understand.",
    emoji: "🐺",
  },
  {
    title: "Team-Building Goes Badly",
    subtitle: "Weekend away",
    description: "Team-building goes badly.",
    emoji: "🪚",
  },
  {
    title: "Tentacles Repelled By Ale",
    subtitle: "Stout works best",
    description: "Tentacles repelled by ale.",
    emoji: "🐙",
  },
  {
    title: "Soft-Edged Farce",
    subtitle: "Country break",
    description: "Country break, soft-edged farce.",
    emoji: "🏚",
  },
  {
    title: "Old Folks, Shotguns",
    subtitle: "Light incline",
    description: "Old folks, shotguns, light incline.",
    emoji: "🧓",
  },
  {
    title: "Daylight Vampire Hunt",
    subtitle: "Title is the synopsis",
    description: "Title is the synopsis.",
    emoji: "🩸",
  },
  {
    title: "Ghost In The Bed",
    subtitle: "Romance, complicated",
    description: "Romance with a ghost in the bed.",
    emoji: "🛏",
  },
  {
    title: "Festive Musical Zombies",
    subtitle: "Singing teens",
    description: "Singing teens vs zombies. Festive.",
    emoji: "🎄",
  },
  {
    title: "Edwardian Footage",
    subtitle: "Bad water",
    description: "Edwardian footage. Bad water.",
    emoji: "💧",
  },
  {
    title: "Curfew Enforced",
    subtitle: "Something in the floor",
    description: "Curfew enforced by something in the floor.",
    emoji: "🕰",
  },
  {
    title: "Grief, Badly Regulated",
    subtitle: "Burial poorly attended",
    description: "Grief management, badly regulated.",
    emoji: "⛪",
  },
  {
    title: "Forestry-Borne Horror",
    subtitle: "From the canopy",
    description: "Forestry-borne horror.",
    emoji: "🌲",
  },
  {
    title: "Hooded Children, Brutalism",
    subtitle: "Concrete estate",
    description: "Hooded children, brutalist estate.",
    emoji: "🏢",
  },

  // ── Grim (46–65): things are getting worse ──────────────────────────────
  {
    title: "Family Christmas, Ill-Advised",
    subtitle: "Mild infanticide",
    description: "Family Christmas, mild infanticide.",
    emoji: "🎁",
  },
  {
    title: "Camping Trip Ill-Advised",
    subtitle: "Don't go to the lake",
    description: "Camping trip ill-advised.",
    emoji: "🏕",
  },
  {
    title: "Lads, Woods, Bargains",
    subtitle: "Ancient bargains",
    description: "Lads, woods, ancient bargains.",
    emoji: "🌲",
  },
  {
    title: "Maternal Dread",
    subtitle: "Rural setting",
    description: "Maternal dread, rural setting.",
    emoji: "🕳",
  },
  {
    title: "Killer Dress",
    subtitle: "Lovely cinematography",
    description: "Killer dress, immaculate cinematography.",
    emoji: "👗",
  },
  {
    title: "You Opened It",
    subtitle: "We came",
    description: "You opened the lockfile. We came.",
    emoji: "🧩",
  },
  {
    title: "More Chains",
    subtitle: "Sequel issued",
    description: "Sequel. More chains.",
    emoji: "⛓",
  },
  {
    title: "Repeat The Name",
    subtitle: "Pay attention",
    description: "Repeat the name. Pay attention.",
    emoji: "🪞",
  },
  {
    title: "Hungry In The Fog",
    subtitle: "Glasgow, allegedly",
    description: "Glasgow, hunger, fog.",
    emoji: "🛻",
  },
  {
    title: "Fungal Pupil",
    subtitle: "Plucky child, awkward biology",
    description: "Fungal apocalypse, plucky child.",
    emoji: "🍄",
  },
  {
    title: "Several Beards",
    subtitle: "Folk horror, one performer",
    description: "Folk horror, single performer, several beards.",
    emoji: "🌳",
  },
  {
    title: "Hospital Blackout",
    subtitle: "Something present",
    description: "Hospital, blackout, something present.",
    emoji: "🏥",
  },
  {
    title: "New Build, Old Grief",
    subtitle: "The house arrived furnished",
    description: "New build, old grief.",
    emoji: "🏚",
  },
  {
    title: "Structural Decay",
    subtitle: "Memory loss in the walls",
    description: "Memory loss, structural decay.",
    emoji: "🪟",
  },
  {
    title: "Prove The Ghost",
    subtitle: "Edwardian boarding school",
    description: "Edwardian boarding school, prove the ghost.",
    emoji: "🕯",
  },
  {
    title: "Strange Rituals",
    subtitle: "The maintainers insist",
    description: "The maintainers have strange rituals.",
    emoji: "🔥",
  },
  {
    title: "Children's TV, Won't Leave",
    subtitle: "Lunchtime broadcast",
    description: "Children's TV. Will not leave.",
    emoji: "🦉",
  },
  {
    title: "Snake-Coded Chaos",
    subtitle: "Coiled, hissing",
    description: "Coiled, snake-coded chaos.",
    emoji: "🐍",
  },
  {
    title: "Smoke And Runes",
    subtitle: "A calling card",
    description: "Smoke, runes, a calling card.",
    emoji: "📜",
  },
  {
    title: "Sequel By Daylight",
    subtitle: "No safer",
    description: "Sequel by daylight. No safer.",
    emoji: "👹",
  },

  // ── Cursed (66–90): structurally hostile ────────────────────────────────
  {
    title: "Storybook Violence",
    subtitle: "Furred",
    description: "Storybook violence. Furred.",
    emoji: "🐺",
  },
  {
    title: "Prairie Gothic",
    subtitle: "Norfolk, allegedly",
    description: "Prairie gothic in Norfolk.",
    emoji: "🌾",
  },
  {
    title: "Drawings Made Real",
    subtitle: "Childhood, weaponised",
    description: "Childhood drawings, made real.",
    emoji: "✏",
  },
  {
    title: "Venetian Dread",
    subtitle: "Red mac",
    description: "Venetian dread, red mac.",
    emoji: "🧥",
  },
  {
    title: "Hilltop Haunting",
    subtitle: "Possibly mistaken identity",
    description: "Hilltop haunting. Possibly mistaken identity.",
    emoji: "👻",
  },
  {
    title: "Seen Things",
    subtitle: "This dependency tree has been there",
    description: "This dependency tree has seen things.",
    emoji: "🛸",
  },
  {
    title: "Space Vampires",
    subtitle: "London affected",
    description: "Space vampires. London affected.",
    emoji: "🌃",
  },
  {
    title: "Scrap-Bot Apocalypse",
    subtitle: "Loud",
    description: "Post-apocalyptic scrap-bot. Loud.",
    emoji: "🤖",
  },
  {
    title: "Cannibals Under The Square",
    subtitle: "Disused tunnel",
    description: "Cannibals under the abandoned platform.",
    emoji: "🚇",
  },
  {
    title: "Pagan Menace In Kent",
    subtitle: "Local rite",
    description: "Pagan menace in Kent.",
    emoji: "🪓",
  },
  {
    title: "Carpathian Fortress",
    subtitle: "Light peril",
    description: "Carpathian fortress, light peril.",
    emoji: "🏰",
  },
  {
    title: "Paternity Issues",
    subtitle: "Extraterrestrial",
    description: "Extraterrestrial paternity issues.",
    emoji: "👽",
  },
  {
    title: "Black-And-White Robots",
    subtitle: "Quiet invasion",
    description: "Black-and-white robotic invasion.",
    emoji: "📡",
  },
  {
    title: "Polite Children, Wrong Eyes",
    subtitle: "Same haircut",
    description: "Disturbingly polite blond children.",
    emoji: "👀",
  },
  {
    title: "Polite Children, Multinational",
    subtitle: "Same again",
    description: "Same again, multinational.",
    emoji: "🌍",
  },
  {
    title: "Too Deep",
    subtitle: "You went too far",
    description: "You went too deep.",
    emoji: "🕳",
  },
  {
    title: "Voluntarily Below",
    subtitle: "Brave",
    description: "Returned voluntarily. Brave.",
    emoji: "🪨",
  },
  {
    title: "Northern Aftermath",
    subtitle: "Post-strike",
    description: "Northern city, post-strike.",
    emoji: "☢",
  },
  {
    title: "Animated Last Days",
    subtitle: "Retirees, advised",
    description: "Animated retirees, nuclear advisory.",
    emoji: "☁",
  },
  {
    title: "The Banned Broadcast",
    subtitle: "Quietly shelved",
    description: "Broadcaster banned it. They were right.",
    emoji: "📺",
  },
  {
    title: "Pandemic Knitwear",
    subtitle: "Long winter",
    description: "Pandemic drama, knitwear-heavy.",
    emoji: "🧶",
  },
  {
    title: "Carnivorous Plants",
    subtitle: "Blinded population",
    description: "Carnivorous plants, blinded population.",
    emoji: "🌱",
  },
  {
    title: "Anti-Machine Fervour",
    subtitle: "Children's TV",
    description: "Children's TV. Anti-machine fervour.",
    emoji: "⚙",
  },
  {
    title: "Telescreen Bureau",
    subtitle: "Doublethink registered",
    description: "Telescreens, doublethink, room one-zero-one.",
    emoji: "🏚",
  },
  {
    title: "Bureaucratic Dystopia",
    subtitle: "Ducts, paperwork",
    description: "Bureaucratic dystopia, ducts, paperwork.",
    emoji: "📑",
  },

  // ── Catastrophic (91–100): no recovery plan ─────────────────────────────
  {
    title: "Aversion Therapy",
    subtitle: "Milk and Beethoven",
    description: "Aversion therapy. Strapped chair. Milk.",
    emoji: "🥛",
  },
  {
    title: "Animated Despair",
    subtitle: "Bring a flask",
    description: "Animated despair. Bring a flask.",
    emoji: "🐕",
  },
  {
    title: "Allegorical Rabbits",
    subtitle: "Generational trauma",
    description: "Allegorical rabbits, generational trauma.",
    emoji: "🐇",
  },
  {
    title: "Northern Aftermath, Reissue",
    subtitle: "Even worse",
    description: "Even worse than expected.",
    emoji: "☣",
  },
  {
    title: "Farm Safety Notice",
    subtitle: "Children. Farms. Avoidable.",
    description: "Children. Farms. Avoidable.",
    emoji: "🚜",
  },
  {
    title: "Civil Defence Leaflet 4",
    subtitle: "Whitewash the windows",
    description: "Whitewash the windows. Pile the doors.",
    emoji: "📻",
  },
  {
    title: "Dark Water Notice",
    subtitle: "Lonely, deep",
    description: "The spirit of dark and lonely water.",
    emoji: "💀",
  },
  {
    title: "Railway Safety Reel",
    subtitle: "No survivors",
    description: "Railway misadventure, no survivors.",
    emoji: "🚂",
  },
  {
    title: "Building Site Notice",
    subtitle: "Skip plus child equals funeral",
    description: "Skip plus child equals funeral.",
    emoji: "🚧",
  },
  {
    title: "No Recovery Plan",
    subtitle: "There is no recovery plan",
    description: "There is no recovery plan.",
    emoji: "☢",
  },
];

/**
 * Hidden tier for raw scores above 100. Not included in the gallery's
 * normal grid; gallery mode shows it as a separate hidden card.
 */
/**
 * Hidden tier for raw scores above 100. The export name `BRITISH_LEYLAND`
 * is kept for source compatibility — the badge presents as
 * "Beyond Repair" everywhere a user can see it.
 */
export const BRITISH_LEYLAND: HorrorClassification = {
  score: 101,
  title: "Beyond Repair",
  subtitle: "Unrepairable by known methods",
  description: "This system cannot be repaired using known methods.",
  rarity: "catastrophic",
  emoji: "🏭",
  palette: "industrial",
  certificate: "REFUSED",
  badgeSlug: "beyond-repair",
};

function rarityFor(score: number): Rarity {
  if (score <= 2) return "legendary-clean";
  if (score <= 10) return "clean";
  if (score <= 25) return "mild";
  if (score <= 45) return "unsettling";
  if (score <= 65) return "grim";
  if (score <= 90) return "cursed";
  return "catastrophic";
}

function paletteFor(score: number): ClassificationPalette {
  if (score <= 2) return "cornetto";
  if (score <= 15) return "village";
  if (score <= 30) return "folk";
  if (score <= 50) return "infection";
  if (score <= 65) return "folk";
  if (score <= 80) return "cosmic";
  if (score <= 93) return "industrial";
  return "public-information";
}

function certificateFor(score: number): Certificate {
  if (score <= 2) return "U";
  if (score <= 10) return "PG";
  if (score <= 25) return "12";
  if (score <= 45) return "15";
  if (score <= 85) return "18";
  if (score <= 100) return "R18";
  return "REFUSED";
}

/**
 * Slugify a film title into a stable, URL- and filename-safe identifier.
 * Used to build `badgeSlug` (e.g. `score-047-eden-lake`).
 */
export function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/['']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function buildEntry(score: number, raw: RawEntry): HorrorClassification {
  const padded = String(score).padStart(3, "0");
  return {
    score,
    title: raw.title,
    subtitle: raw.subtitle,
    description: raw.description,
    rarity: rarityFor(score),
    emoji: raw.emoji,
    palette: paletteFor(score),
    certificate: certificateFor(score),
    badgeSlug: `score-${padded}-${slugifyTitle(raw.title)}`,
  };
}

/**
 * Deterministic table: one entry per integer score 0..100.
 * Frozen so consumers cannot mutate it accidentally.
 */
export const CLASSIFICATION_TABLE: Readonly<Record<number, HorrorClassification>> =
  Object.freeze(
    RAW.reduce<Record<number, HorrorClassification>>((acc, raw, i) => {
      acc[i] = buildEntry(i, raw);
      return acc;
    }, {})
  );

if (RAW.length !== 101) {
  // Defensive: classifications should be exactly 0..100.
  // Throwing at import time surfaces table edits that drop or duplicate a row.
  throw new Error(
    `Depocalypse classification table must contain 101 entries (got ${RAW.length}).`
  );
}

/**
 * Map a raw, unclamped score to its exact classification.
 *
 * - Raw scores above 100 always return {@link BRITISH_LEYLAND}.
 * - Otherwise the score is clamped to 0..100 and rounded to the nearest
 *   integer, then looked up in the table.
 */
export function classifyByScore(rawScore: number): HorrorClassification {
  if (rawScore > 100) return BRITISH_LEYLAND;
  const clamped = Math.max(0, Math.min(100, Math.round(rawScore)));
  return CLASSIFICATION_TABLE[clamped]!;
}

/** Adjacent table entry one point cleaner, or null if already at 0. */
export function nextBetter(score: number): HorrorClassification | null {
  if (score <= 0) return null;
  const target = score > 100 ? 100 : score - 1;
  return CLASSIFICATION_TABLE[target] ?? null;
}

/** Adjacent table entry one point worse, or null if already at 100/hidden. */
export function nextWorse(score: number): HorrorClassification | null {
  if (score >= 100) return null;
  return CLASSIFICATION_TABLE[score + 1] ?? null;
}

/** All public (non-hidden) classifications in score order. */
export function allClassifications(): HorrorClassification[] {
  return Object.values(CLASSIFICATION_TABLE).sort((a, b) => a.score - b.score);
}
