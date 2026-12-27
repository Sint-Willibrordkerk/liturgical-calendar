import { join, dirname } from "path";
import { readFile } from "fs/promises";
import {
  STEP_EXT,
  parseStep,
  stringifyOutput,
  toOutputPath,
} from "./lib/serialize.js";
import { consola } from "consola";
import { collectYmlFiles, writeTreeFile } from "./lib/batch";
import { isVariantArray, type Variant } from "./lib/variants";
import {
  contentHash,
  openingWords,
  refToKey,
} from "./step6.js";
import {
  BASE_LANGUAGE,
  PUBLISHED_RUBRIC,
  isOtherRubricSystem,
} from "./lib/rubrics.js";
// The calendar library owns which store each section draws on; publishing must
// use the very same sets, or a section is stored where nothing looks for it.
import {
  READING_SECTIONS,
  PRAYER_SECTIONS,
  CHANT_SECTIONS,
} from "../src/massPropers.js";
import {
  CHAPTER_SECTIONS,
  HYMN_SECTIONS,
  LESSON_SECTIONS,
  OFFICE_ANTIPHON_SECTIONS,
  OFFICE_SECTIONS,
  RESPONSORY_SECTIONS,
  VERSICLE_SECTIONS,
} from "../src/officium.js";

/**
 * Step 12 — the propers.
 *
 * The last step, and the only one whose output leaves the pipeline. It narrows
 * the tree to what the calendar consumes — the propers of the Mass and of the
 * Office — so the psalter, the ordinary and the rules that assemble the Hours
 * are not carried into the published assets. Section content keeps the
 * rubric-variant shape: which variant applies is a question for whoever renders
 * a given day, not for the pipeline.
 */
export type Step12Output = { [key: string]: unknown };

/** The Mass sections proper — a document needs one of these, or of the Office's, to be worth writing. */
const MASS_SECTIONS = new Set([
  "introitus",
  "oratio",
  "lectio",
  "graduale",
  "alleluia",
  "alleluiap",
  "tractus",
  "evangelium",
  "offertorium",
  "secreta",
  "communio",
  "postcommunio",
  "ultima-evangelium",
]);

/**
 * Kept alongside, but not enough on their own: nearly every document has them.
 *
 * `rule` is deliberately absent. It describes how the Office of a day is
 * observed, and step 5 has already lifted out of it what the Mass needs — the
 * `prefatio`, and the `regula` that shapes the Ordinary; past that nothing in
 * the propers refers to it, so it is dropped here rather than published.
 */
const SUPPORTING_SECTIONS = new Set(["title", "name", "prefatio", "regula"]);

/** The Office's sections proper, published in the order of the Hours. */
const OFFICE = new Set(OFFICE_SECTIONS);

/**
 * The stores a language ships, and which sections draw on each. The Office's
 * lessons are readings and its antiphons chants; its other texts have stores of
 * their own.
 */
export const STORES = [
  { file: "lectio", sections: new Set([...READING_SECTIONS, ...LESSON_SECTIONS]) },
  { file: "oratio", sections: PRAYER_SECTIONS },
  { file: "antiphona", sections: new Set([...CHANT_SECTIONS, ...OFFICE_ANTIPHON_SECTIONS]) },
  { file: "hymnus", sections: HYMN_SECTIONS },
  { file: "capitulum", sections: CHAPTER_SECTIONS },
  { file: "responsorium", sections: RESPONSORY_SECTIONS },
  { file: "versus", sections: VERSICLE_SECTIONS },
] as const;

/**
 * Drop the variants that require a rubric system other than the one published.
 * They could never be chosen for that calendar, so shipping them would ship
 * unreachable content. A section left with no variants is dropped with them.
 */
export function keepPublishedRubric(
  obj: Record<string, unknown>,
  inForce: string = PUBLISHED_RUBRIC
): Step12Output {
  const out: Step12Output = {};
  for (const [key, value] of Object.entries(obj)) {
    if (!isVariantArray(value)) {
      out[key] = value;
      continue;
    }
    const kept = value.filter(
      (variant) =>
        !variant.condition.some((token) => isOtherRubricSystem(token, inForce))
    );
    if (kept.length > 0) out[key] = kept;
  }
  return out;
}

/**
 * The order the sections occur in at Mass, and then at the Hours. A day file
 * reads the way the day is celebrated, rather than in whatever order the
 * sources happened to yield.
 */
const SECTION_ORDER = [
  "title",
  "name",
  "introitus",
  "oratio",
  "lectio",
  "graduale",
  "alleluia",
  "alleluiap",
  "tractus",
  "evangelium",
  "offertorium",
  "secreta",
  "prefatio",
  "regula",
  "communio",
  "postcommunio",
  "ultima-evangelium",
  ...OFFICE_SECTIONS,
];

const SECTION_RANK = new Map(SECTION_ORDER.map((key, i) => [key, i]));

/**
 * Order a document's sections. Anything unrecognised — there should be nothing —
 * follows the known sections alphabetically, so an unexpected key is visible
 * rather than silently dropped.
 */
export function sortSections(obj: Record<string, unknown>): Step12Output {
  const rank = (key: string) => SECTION_RANK.get(key) ?? SECTION_ORDER.length;
  const keys = Object.keys(obj).sort((a, b) => {
    const byRank = rank(a) - rank(b);
    if (byRank !== 0) return byRank;
    return a < b ? -1 : a > b ? 1 : 0;
  });
  const out: Step12Output = {};
  for (const key of keys) out[key] = obj[key];
  return out;
}

/**
 * Drop the variant scaffolding wherever it says nothing.
 *
 * An empty condition is omitted — its absence means what the empty list meant.
 * A section holding only the unconditional variant becomes that variant's value,
 * unless the value is an array, since a bare array would be indistinguishable
 * from a variant list.
 *
 * Runs last, once the keys a document holds have been collected: afterwards a
 * section may no longer be a variant list to walk.
 */
export function compactSections(obj: Record<string, unknown>): Step12Output {
  const out: Step12Output = {};
  for (const [key, value] of Object.entries(obj)) {
    if (!isVariantArray(value)) {
      out[key] = value;
      continue;
    }
    const only = value.length === 1 ? value[0]! : undefined;
    if (only && only.condition.length === 0 && !Array.isArray(only.value)) {
      out[key] = only.value;
      continue;
    }
    out[key] = value.map((variant) =>
      variant.condition.length === 0
        ? { value: variant.value }
        : { value: variant.value, condition: variant.condition }
    );
  }
  return out;
}

/**
 * Keep only the propers: the sections of the Mass and of the Office, and what
 * names the day. The rest — the rules, the lessons of other rubrics, the uses'
 * own sections — is dropped.
 */
export function keepPropers(obj: Record<string, unknown>): Step12Output {
  const out: Step12Output = {};
  for (const [key, value] of Object.entries(obj)) {
    if (MASS_SECTIONS.has(key) || OFFICE.has(key) || SUPPORTING_SECTIONS.has(key)) {
      out[key] = value;
    }
  }
  return out;
}

/** True when a document carries Mass or Office content worth publishing. */
export function hasPropers(obj: Record<string, unknown>): boolean {
  return Object.keys(obj).some((key) => MASS_SECTIONS.has(key) || OFFICE.has(key));
}

/**
 * The store keys held by the sections in `sections`. A value left inline is
 * content rather than a key and contributes none.
 */
function usedKeys(
  obj: Record<string, unknown>,
  sections: ReadonlySet<string>
): Set<string> {
  const keys = new Set<string>();
  for (const [key, value] of Object.entries(obj)) {
    if (!sections.has(key) || !isVariantArray(value)) continue;
    for (const variant of value) {
      if (typeof variant.value === "string") keys.add(variant.value);
    }
  }
  return keys;
}

/** The reading keys a document holds. */
export function usedReadingKeys(obj: Record<string, unknown>): Set<string> {
  return usedKeys(obj, READING_SECTIONS);
}

/** The store entries named by `keys`; a key the store lacks is skipped. */
export function storeSubset<T>(
  store: Record<string, T>,
  keys: Set<string>
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const key of [...keys].sort()) {
    const entry = store[key];
    if (entry !== undefined) out[key] = entry;
  }
  return out;
}

// --- Every text a key ----------------------------------------------------------

/**
 * The store of the saints' names, beside the three step 6 opened. A day holds
 * the key of its name, and each language says the name in its own words.
 */
export const NAME_STORE = "nomen";

/** A store as published: keys to whatever the language says for them. */
type Entries = Record<string, unknown>;

/**
 * Every string a value says, leaving out its references, its closing formula,
 * and the lines the sources mark with `!` as a direction to the reader
 * (`!Oratio propria.`) or a reference within the text.
 */
function wordsOf(value: unknown): string {
  if (typeof value === "string") {
    return value
      .split("\n")
      .filter((line) => !line.trim().startsWith("!"))
      .join("\n");
  }
  if (Array.isArray(value)) return value.map(wordsOf).join("\n");
  if (value != null && typeof value === "object") {
    return Object.entries(value)
      .filter(([key]) => key !== "ref" && key !== "closure")
      .map(([, part]) => wordsOf(part))
      .join("\n");
  }
  return "";
}

/**
 * True when a value says something. A lone `@…` line is a reference step 4
 * could not resolve, a placeholder rather than words.
 */
function carriesWords(value: unknown): boolean {
  const words = wordsOf(value).trim();
  return words !== "" && !(words.startsWith("@") && !words.includes("\n"));
}

/** The store a section draws on, or undefined where it holds an identifier. */
function storeOf(section: string): string | undefined {
  return STORES.find(({ sections }) => sections.has(section))?.file;
}

/**
 * File a value into `store` and return its key: its opening words and a hash
 * of the whole value, as step 6 keys an entry without a reference. The same
 * value filed again gets the key it was given; a key is never given twice.
 */
function fileValue(value: unknown, store: Entries): string {
  const identity = JSON.stringify(value);
  const base = `${openingWords(wordsOf(value))}-${contentHash(identity)}`.replace(/^-/, "");
  let key = base;
  let n = 1;
  while (key in store && JSON.stringify(store[key]) !== identity) key = `${base}-${++n}`;
  store[key] = value;
  return key;
}

/**
 * File every value step 6 left inline that carries words — a Passion read
 * across several references, a chant whose antiphon is empty — so the day holds
 * keys alone and serves every language. A value carrying no words stays: there
 * is nothing in it to say. `stores` is added to.
 */
export function fileInline(
  obj: Record<string, unknown>,
  stores: Record<string, Entries>
): Step12Output {
  const out: Step12Output = {};
  for (const [section, value] of Object.entries(obj)) {
    const file = storeOf(section);
    out[section] =
      file === undefined || !isVariantArray(value)
        ? value
        : value.map((variant) =>
            typeof variant.value === "string" || !carriesWords(variant.value)
              ? variant
              : { ...variant, value: fileValue(variant.value, stores[file]!) }
          );
  }
  return out;
}

/**
 * File the day's name into `names` and leave its key: the name in the form a
 * reference is keyed in. A second name folding to a key already taken takes the
 * next free counter.
 */
export function fileName(
  obj: Record<string, unknown>,
  names: Record<string, string>
): Step12Output {
  const name = obj.name;
  if (typeof name !== "string") return obj;
  const base = refToKey(name);
  if (base === null) return obj;
  let key = base;
  let n = 1;
  while (key in names && names[key] !== name) key = `${base}-${++n}`;
  names[key] = name;
  return { ...obj, name: key };
}

/**
 * A base key, and what a translation says in its place. `untranslated` where
 * that is the base language's own text: a translation's sources carry it where
 * they have nothing of their own. `otherPassage` where it cites other verses
 * than the base language's text: a translation of older books may read another
 * lesson that day.
 */
export type Rendering = {
  store: string;
  key: string;
  rendering: unknown;
  untranslated?: boolean;
  otherPassage?: boolean;
};

/**
 * The numbers of the passage of Scripture a text cites: `Tit 3:4-7` as `3 4 7`.
 * A translation abbreviates the books its own way, but counts the same verses.
 * A Father's book is cited in as many ways as there are editions, so it is not
 * compared.
 */
function versesCited(text: unknown): string | undefined {
  const ref = (text as { ref?: unknown } | undefined | null)?.ref;
  if (typeof ref !== "string" || !/\d+\s*[:,]\s*\d+/.test(ref)) return undefined;
  return ref.match(/\d+/g)!.join(" ");
}

/** Whether both texts cite a passage, and not the same one. */
function citesAnother(base: unknown, rendering: unknown): boolean {
  const [ours, theirs] = [versesCited(base), versesCited(rendering)];
  return ours !== undefined && theirs !== undefined && ours !== theirs;
}

/**
 * The variant of `section` under exactly `condition`. Step 11 drops a variant
 * only where it repeats the default, so where the base language still tells a
 * variant apart and the translation has none, the translation lacks that text:
 * its default says another.
 */
function sameCondition(section: Variant[], condition: string[]): Variant | undefined {
  const tokens = JSON.stringify([...condition].sort());
  return section.find((variant) => JSON.stringify([...variant.condition].sort()) === tokens);
}

/**
 * What a translation's file of a day says in the place of each key the base
 * language's file of it holds: its variant of the same condition, resolved
 * against its own store, or the value itself where it left it inline.
 * One rendering of a key per day, so a day counts once however often it says it.
 */
export function renderingsOf(
  base: Record<string, unknown>,
  translation: Record<string, unknown>,
  stores: Record<string, Entries>,
  baseStores: Record<string, Entries> = {}
): Rendering[] {
  const out: Rendering[] = [];
  const seen = new Set<string>();
  const add = (store: string, key: string, rendering: unknown) => {
    if (rendering === undefined || !carriesWords(rendering)) return;
    const id = JSON.stringify(rendering);
    if (seen.has(JSON.stringify([store, key, id]))) return;
    seen.add(JSON.stringify([store, key, id]));
    const ours = baseStores[store]?.[key];
    out.push({
      store,
      key,
      rendering,
      ...(id === JSON.stringify(ours) && { untranslated: true }),
      ...(citesAnother(ours, rendering) && { otherPassage: true }),
    });
  };

  for (const [section, value] of Object.entries(base)) {
    if (section === "name") {
      if (typeof value === "string") add(NAME_STORE, value, translation.name);
      continue;
    }
    const file = storeOf(section);
    const theirs = translation[section];
    if (file === undefined || !isVariantArray(value) || !isVariantArray(theirs)) {
      continue;
    }
    for (const variant of value) {
      if (typeof variant.value !== "string") continue;
      const said = sameCondition(theirs, variant.condition)?.value;
      add(file, variant.value, typeof said === "string" ? stores[file]?.[said] : said);
    }
  }
  return out;
}

/**
 * One rendering per key — the one found on most days, the one met first
 * between renderings found as often — each store ordered by key. The base
 * language's own text is kept only where the translation says it no other way,
 * and one that cites another passage only where none cites the same: on three
 * days in the octave of Christmas the Dutch reads the Epistle of the day's
 * third Mass, and those outnumber the dawn Mass, which has the right one.
 */
export function chooseRenderings(
  renderings: Rendering[]
): Record<string, Entries> {
  type Tally = {
    count: number;
    rendering: unknown;
    untranslated: boolean;
    otherPassage: boolean;
  };
  // store -> key -> rendering -> how often, and the rendering itself
  const tally = new Map<string, Map<string, Map<string, Tally>>>();
  for (const each of renderings) {
    const { store, key, rendering, untranslated = false, otherPassage = false } = each;
    if (!tally.has(store)) tally.set(store, new Map());
    const byKey = tally.get(store)!;
    if (!byKey.has(key)) byKey.set(key, new Map());
    const found = byKey.get(key)!;
    const id = JSON.stringify(rendering);
    const seen = found.get(id);
    if (seen) seen.count++;
    else found.set(id, { count: 1, rendering, untranslated, otherPassage });
  }

  const out: Record<string, Entries> = {};
  for (const [store, byKey] of tally) {
    const entries: Entries = {};
    for (const key of [...byKey.keys()].sort()) {
      // A Map keeps the order its entries were met in, so a strict `>` keeps
      // the first of those found as often.
      const better = (a: Tally, b: Tally) => {
        if (a.untranslated !== b.untranslated) return b.untranslated;
        if (a.otherPassage !== b.otherPassage) return b.otherPassage;
        return a.count > b.count;
      };
      let best: Tally | undefined;
      for (const candidate of byKey.get(key)!.values()) {
        if (best === undefined || better(candidate, best)) best = candidate;
      }
      entries[key] = best!.rendering;
    }
    out[store] = entries;
  }
  return out;
}

/**
 * The trees holding days. A calendar asks for the propers of a day, and only
 * these two hold them.
 *
 * `Commune` is a base for other days rather than a day: step 7 has already
 * resolved the borrowings, so the commons' texts reach the calendar through the
 * days that use them. Its Masses are published apart (`COMMONS`), for the Mass
 * of a saint the Missal gives none of his own. The rest — `Ordo`, `Psalterium`
 * and the like — are the Office, not the propers.
 */
const DAY_TREES = new Set(["Sancti", "Tempora"]);

/**
 * The local calendars kept even though they are nested, each by its whole path
 * below the day tree. `aliquibus locis` — "in some places" — is a universal
 * option, part of the general calendar; the archdiocese of Utrecht is read by
 * the Utrecht local proper. The rest (`Urbis`, `Bavaria`, `Neerlandia`,
 * `Neerlandia/Groningen`, …) are the propers of a place no local proper reads.
 *
 * A kept local calendar is published at its own path, beside the general day
 * of the same name, so it reaches only a calendar that names it.
 */
const KEPT_LOCAL_CALENDARS = new Set([
  "aliquibus locis",
  "Neerlandia/Ultrajectum",
]);

/**
 * True when a document is published: a day directly under a day tree, or one
 * directly under a kept local calendar. A day of any other local calendar is a
 * regional proper no calendar reads, and is dropped.
 */
export function isPublishedTree(relPath: string): boolean {
  const parts = relPath.split(/[/\\]/);
  const tree = parts[1];
  if (tree === undefined || !DAY_TREES.has(tree)) return false;
  const subdirs = parts.slice(2, -1);
  return subdirs.length === 0 || KEPT_LOCAL_CALENDARS.has(subdirs.join("/"));
}

/**
 * A day whose Mass changes with the part of the year.
 *
 * The sources hold such a day as one document whose sections carry a season
 * token; published whole it would offer the calendar a choice it cannot make.
 * Each season is written instead as its own day under `Sancti`, named for the
 * stretch of the year it covers.
 *
 * Our Lady on Saturday is the case the sources carry. The season with no token
 * of its own — from Trinity to Advent — is the Mass the document says when no
 * season claims it.
 */
type Season = { season?: string; name: string };

const SEASONAL_DAYS: Record<string, Season[]> = {
  // Named by the path below the language, since another tree holds documents
  // of the same name — the Saturdays of Our Lady in July and September, each
  // one day with one Mass, which publish as themselves.
  "Commune/sanctae-mariae-sabbato": [
    { season: "special-a", name: "maria-in-sabbato-in-tempore-adventus" },
    {
      season: "special-b",
      name: "maria-in-sabbato-a-nativitate-domini-usque-ad-purificationem",
    },
    {
      season: "special-c",
      name: "maria-in-sabbato-a-die-3-februari-usque-ad-feriam-iv-hebdomadae-sanctae",
    },
    { season: "paschali", name: "maria-in-sabbato-in-tempore-paschali" },
    {
      name: "maria-in-sabbato-a-festo-trinitatis-usque-ad-sabbatum-ante-dominicam-i-adventus",
    },
  ],
};

/** The tree a seasonal day is written under, whatever tree its source sat in. */
const SEASONAL_TREE = "Sancti";

/** Every season token a seasonal day is split on. */
const SEASON_TOKENS = new Set(
  Object.values(SEASONAL_DAYS).flatMap((seasons) =>
    seasons.flatMap(({ season }) => (season === undefined ? [] : [season]))
  )
);

export type Publication = {
  relPath: string;
  outRelPath: string;
  season?: string;
  /** For a Mass of a common: the tokens it is told apart by (`COMMONS`). */
  tokens?: readonly string[];
};

/**
 * The days a document is published as, where it is one that changes with the
 * season; nothing, where it is an ordinary document published as it stands.
 *
 * The source document lives under `Commune`, since that is where the sources
 * keep it, but the days it yields are days and go under the day tree.
 */
export function seasonalPublications(relPath: string): Publication[] {
  const parts = relPath.split(/[/\\]/);
  if (parts.length < 2) return [];
  const base = parts[parts.length - 1] ?? "";
  const stem = base.replace(/\.[^.]*$/, "");
  const ext = base.slice(stem.length);
  const seasons = SEASONAL_DAYS[[...parts.slice(1, -1), stem].join("/")];
  if (seasons === undefined) return [];
  const lang = parts[0]!;
  return seasons.map(({ season, name }) => ({
    relPath,
    outRelPath: `${lang}/${SEASONAL_TREE}/${name}${ext}`,
    season,
  }));
}

/**
 * Narrow a document to one season.
 *
 * A section with a variant for the season keeps that variant alone; one with
 * none keeps the variants naming no season at all. The season token is then
 * dropped from what remains — the file as a whole is now that season — while
 * every other token stays. A section left with nothing is dropped.
 */
export function keepSeason(
  obj: Record<string, unknown>,
  season: string | undefined
): Step12Output {
  const out: Step12Output = {};
  for (const [key, value] of Object.entries(obj)) {
    if (!isVariantArray(value)) {
      out[key] = value;
      continue;
    }
    const unseasoned = value.filter(
      (variant) => !variant.condition.some((token) => SEASON_TOKENS.has(token))
    );
    const kept =
      season === undefined
        ? unseasoned
        : (() => {
            const named = value.filter((variant) =>
              variant.condition.includes(season)
            );
            return named.length > 0 ? named : unseasoned;
          })();
    if (kept.length === 0) continue;
    out[key] = kept.map((variant) => ({
      value: variant.value,
      condition: variant.condition.filter((token) => !SEASON_TOKENS.has(token)),
    }));
  }
  return out;
}

/** The tree the Masses of the commons are written under. */
export const COMMONS_TREE = "Commune";

/**
 * The Masses said by choice rather than on a day: those of the commons, for a
 * saint the Missal gives no Mass of his own (nn. 305b, 315); the daily Mass of
 * the dead (n. 397); and the votive Masses the sources hold (n. 314).
 *
 * The sources keep the several Masses of one common in a single document, told
 * apart by tokens no calendar reads: `special-a` is the second Mass of the
 * common, `summorum` that of the Popes, `paschali` that of paschaltide. Each is
 * written instead as a document of its own, named for its common and, where the
 * common has several, for its Introit, as the Missal names them.
 *
 * Keyed by the path below the language, each with the Masses taken from it.
 */
const COMMONS: Record<string, { tokens?: string[]; name: string }[]> = {
  "Commune/commune-unius-martyris-c2": [
    { name: "commune-unius-martyris-pontificis-statuit" },
    { tokens: ["special-a"], name: "commune-unius-martyris-non-pontificis-in-virtute" },
    { tokens: ["paschali"], name: "commune-unius-martyris-pontificis-tempore-paschali" },
    {
      tokens: ["paschali", "special-a"],
      name: "commune-unius-martyris-non-pontificis-tempore-paschali",
    },
  ],
  "Commune/commune-unius-martyris-pontificis-c2-1": [
    { name: "commune-unius-martyris-pontificis-sacerdotes-dei" },
  ],
  "Commune/commune-unius-martyris-c2a-1": [
    { name: "commune-unius-martyris-non-pontificis-laetabitur" },
  ],
  "Commune/commune-plurimorum-martyrum-c3": [
    { name: "commune-plurium-martyrum-intret" },
    { tokens: ["special-a"], name: "commune-plurium-martyrum-sapientiam" },
    { tokens: ["paschali"], name: "commune-plurium-martyrum-pontificum-tempore-paschali" },
    { tokens: ["paschali", "special-a"], name: "commune-plurium-martyrum-tempore-paschali" },
  ],
  "Commune/commune-plurimorum-martyrum-c3a-1": [{ name: "commune-plurium-martyrum-salus-autem" }],
  "Commune/commune-unius-confessoris-pontificis-c4": [
    { name: "commune-confessoris-pontificis-statuit" },
    { tokens: ["special-a"], name: "commune-doctoris-pontificis-in-medio" },
    { tokens: ["summorum", "special-b"], name: "commune-summorum-pontificum-si-diligis-me" },
  ],
  "Commune/commune-unius-confessoris-pontificis-c4-1": [
    { name: "commune-confessoris-pontificis-sacerdotes-tui" },
  ],
  "Commune/commune-confessoris-non-pontificis-c5": [
    { name: "commune-confessoris-non-pontificis-os-justi" },
    { tokens: ["special-a"], name: "commune-doctoris-non-pontificis-in-medio" },
    { tokens: ["special-b"], name: "commune-abbatum-os-justi" },
  ],
  "Commune/commune-confessoris-non-pontificis-c5-1": [
    { name: "commune-confessoris-non-pontificis-justus" },
  ],
  "Commune/commune-virginum-tantum-c6": [
    { name: "commune-virginis-et-martyris-loquebar" },
    { tokens: ["special-a"], name: "commune-virginis-non-martyris-dilexisti" },
  ],
  "Commune/commune-unius-virginis-et-martyris-c6-1": [
    { name: "commune-virginis-et-martyris-me-exspectaverunt" },
  ],
  "Commune/commune-virginum-tantum-c6a-1": [
    { name: "commune-virginis-non-martyris-vultum-tuum" },
  ],
  "Commune/commune-non-virginum-non-martyrum": [
    { name: "commune-non-virginis-martyris-me-exspectaverunt" },
    { tokens: ["special-a"], name: "commune-non-virginis-non-martyris-cognovi" },
  ],
  "Commune/officium-defunctorum": [{ tokens: ["missam"], name: "missa-cotidiana-defunctorum" }],
  "Commune/missa-votiva-in-creatione-et-coronatione-papae-et-in-die-anniversarii": [
    { name: "missa-votiva-in-coronatione-papae" },
  ],
  "Commune/Votiva/missa-votiva-de-passione-domini-nostri-jesu-christi": [
    { name: "missa-votiva-de-passione-domini-nostri-jesu-christi" },
  ],
  "Commune/Votiva/missa-votiva-de-s-joseph-sponso-bmv-confessore-et-catholicae-ecclesiae-patrono": [
    // Outside paschaltide alone: of its Mass in paschaltide the sources hold
    // the Introit, the Offertory and the Communion as empty.
    { name: "missa-votiva-de-s-joseph" },
  ],
};

/** The Masses a document of the commons is published as: none for any other. */
export function commonPublications(relPath: string): Publication[] {
  const [lang, ...below] = relPath.split(/[/\\]/);
  const path = below.join("/");
  const stem = path.replace(/\.[^./]*$/, "");
  return (COMMONS[stem] ?? []).map(({ tokens = [], name }) => ({
    relPath,
    outRelPath: `${lang}/${COMMONS_TREE}/${name}${path.slice(stem.length)}`,
    tokens,
  }));
}

/**
 * Narrow a common to one of its Masses.
 *
 * Of each section, the variant that names the most of the Mass's tokens and no
 * token it is not told apart by: the second Mass of a common says the common's
 * own text where it has none. Only the rubric in force may stand beside them,
 * so the variants of another use — the Cistercians', the Friars Preachers' —
 * go. A section left with nothing is dropped.
 */
export function keepCommon(
  obj: Record<string, unknown>,
  tokens: readonly string[],
  inForce: string = PUBLISHED_RUBRIC
): Step12Output {
  const out: Step12Output = {};
  for (const [key, value] of Object.entries(obj)) {
    if (!isVariantArray(value)) {
      out[key] = value;
      continue;
    }
    const said = value.filter((variant) =>
      variant.condition.every((token) => tokens.includes(token) || token === inForce)
    );
    const named = (variant: Variant) =>
      variant.condition.filter((token) => tokens.includes(token)).length;
    const most = Math.max(...said.map(named));
    const kept = said
      .filter((variant) => named(variant) === most)
      .map((variant) => ({
        value: variant.value,
        condition: variant.condition.filter((token) => !tokens.includes(token)),
      }));
    if (kept.length > 0) out[key] = kept;
  }
  return out;
}

/** The language root a relative path sits under, e.g. `la/Sancti/x.yml` -> `la`. */
function languageRoot(relPath: string): string {
  const [first] = relPath.split(/[/\\]/);
  return first ?? "";
}

// --- The Martyrology ---------------------------------------------------------

/** The tree the Martyrology sits in, and is published under. */
export const MARTYROLOGY_TREE = "Martyrologium";

/** The date a path is the Martyrology of (`01-21`), or undefined. */
export function martyrologyDate(relPath: string): string | undefined {
  const parts = relPath.split(/[/\\]/);
  if (parts.length !== 3 || parts[1] !== MARTYROLOGY_TREE) return undefined;
  return /^(\d\d-\d\d)\.[^.]+$/.exec(parts[2]!)?.[1];
}

/** A day of the Martyrology as published: its date line and its entries. */
export type MartyrologyDay = { titulus?: string; elogia?: string[] };

/**
 * A section's lines under the rubric in force: its variant for that rubric, or
 * its default. A variant assuming any other rubric, alone or besides, is never
 * the one read.
 */
function linesInForce(
  section: unknown,
  inForce: string
): string[] | undefined {
  if (!isVariantArray(section)) return undefined;
  const own = section.find(
    (variant) =>
      variant.condition.length === 1 && variant.condition[0] === inForce
  );
  const chosen = own ?? section.find((variant) => variant.condition.length === 0);
  return Array.isArray(chosen?.value) ? (chosen.value as string[]) : undefined;
}

/** A direction to the reader, between `/:` and `:/`. */
const DIRECTION = /\s*\/:[\s\S]*?:\/\s*/g;

/** A line without its directions, or empty where it was nothing else. */
function withoutDirections(line: string): string {
  return line
    .replace(DIRECTION, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** What is read of a section's lines: no blanks, directions or bare references. */
function readLines(lines: string[]): string[] {
  return lines
    .map(withoutDirections)
    .filter((line) => line !== "" && line !== "_" && !/^@\S*$/.test(line));
}

/** A date of the Martyrology, reduced to what is read under the rubric in force. */
export function martyrologyDay(
  obj: Record<string, unknown>,
  inForce: string = PUBLISHED_RUBRIC
): MartyrologyDay {
  const out: MartyrologyDay = {};
  const [titulus] = readLines(linesInForce(obj.titulus, inForce) ?? []);
  const elogia = readLines(linesInForce(obj.martyrologium, inForce) ?? []);
  // Where the title is empty, the date line may stand among the entries: five
  // English dates open with the feast of the morrow and print it after that.
  const lifted = titulus === undefined ? elogia.findIndex((line) => ENGLISH_DATE_LINE.test(line)) : -1;
  if (lifted >= 0) out.titulus = elogia.splice(lifted, 1)[0]!;
  else if (titulus !== undefined) out.titulus = titulus;
  if (elogia.length > 0) out.elogia = elogia;
  return out;
}

/**
 * The English date line, as Divinum Officium finds it to add the moon:
 * *Upon the 21st day of January, were born into the better life:*.
 */
const ENGLISH_DATE_LINE = /^Upon the (?:same )?\d+\s?\w\w day of \S+/i;

/**
 * The announcements keyed to no date: two Divinum Officium attaches to the
 * office of the day it is read on, and one nothing reads.
 */
const UNDATED_ANNOUNCEMENTS = new Set(["defuncti", "defunctim", "nativity"]);

/** The movable days' announcements under the rubric in force, keyed by day. */
export function martyrologyMobile(
  obj: Record<string, unknown>,
  inForce: string = PUBLISHED_RUBRIC
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [key, section] of Object.entries(obj)) {
    if (UNDATED_ANNOUNCEMENTS.has(key)) continue;
    const lines = readLines(linesInForce(section, inForce) ?? []);
    if (lines.length > 0) out[key] = lines;
  }
  return out;
}

/** The versicle that closes the reading, and its response. */
export type MartyrologyConclusion = { versus: string; responsum: string };

/** A line without its `V.` or `R.` mark. */
function unmarked(line: string): string {
  return line.replace(/^[VR]\.\s*/, "");
}

/**
 * The conclusion, from the Office's common prayers: the versicle `Conclmart`
 * gives, and the response its `$` line names.
 */
export function martyrologyConclusion(
  prayers: Record<string, unknown>,
  inForce: string = PUBLISHED_RUBRIC
): MartyrologyConclusion | undefined {
  const lines = linesInForce(prayers.conclmart, inForce) ?? [];
  const versus = lines.find((line) => /^V\./.test(line));
  const macro = lines.find((line) => line.startsWith("$"));
  if (versus === undefined || macro === undefined) return undefined;
  const named = macro.slice(1).trim().replace(/[.,;:]+$/, "").toLowerCase().replace(/\s+/g, "-");
  const [responsum] = linesInForce(prayers[named], inForce) ?? [];
  if (responsum === undefined) return undefined;
  return { versus: unmarked(versus), responsum: unmarked(responsum) };
}

/** The prayers the conclusion is taken from, under a language root. */
const COMMON_PRAYERS = join("Psalterium", "Common", "Prayers");

/**
 * Publish the Martyrology of each language that has one: a file per date, the
 * movable days and the conclusion. Returns how many files were written.
 */
async function publishMartyrology(
  inputDir: string,
  outputDir: string,
  relPaths: string[],
  mkdirCache: Set<string>
): Promise<number> {
  const read = async (relPath: string) => {
    try {
      const obj = parseStep(await readFile(join(inputDir, relPath), "utf-8"));
      return typeof obj === "object" && obj !== null && !Array.isArray(obj)
        ? (obj as Record<string, unknown>)
        : undefined;
    } catch {
      return undefined;
    }
  };
  const write = async (relPath: string, value: unknown) => {
    const outPath = join(outputDir, relPath);
    await writeTreeFile(outPath, stringifyOutput(value), mkdirCache);
  };

  let written = 0;
  const languages = new Set<string>();
  for (const relPath of relPaths) {
    const date = martyrologyDate(relPath);
    if (date === undefined) continue;
    const obj = await read(relPath);
    if (obj === undefined) continue;
    const lang = languageRoot(relPath);
    languages.add(lang);
    await write(join(lang, MARTYROLOGY_TREE, `${date}.yml`), martyrologyDay(obj));
    written++;
  }

  // The movable days and the conclusion go with a Martyrology, and only there.
  for (const lang of languages) {
    const mobile = await read(join(lang, MARTYROLOGY_TREE, `Mobile${STEP_EXT}`));
    if (mobile !== undefined) {
      await write(join(lang, MARTYROLOGY_TREE, "mobile.yml"), martyrologyMobile(mobile));
      written++;
    }
    const prayers = await read(join(lang, COMMON_PRAYERS + STEP_EXT));
    const conclusio = prayers && martyrologyConclusion(prayers);
    if (conclusio !== undefined) {
      await write(join(lang, MARTYROLOGY_TREE, "conclusio.yml"), conclusio);
      written++;
    }
  }
  return written;
}

/** A path without its language root: `la/Sancti/x.json` -> `Sancti/x.json`. */
function withoutLanguage(relPath: string): string {
  return relPath.replace(/^[^/\\]*[/\\]/, "");
}

/** The Mass alone: a common is read for its Mass, never for an Office. */
function withoutOffice(obj: Step12Output): Step12Output {
  return Object.fromEntries(Object.entries(obj).filter(([key]) => !OFFICE.has(key)));
}

/** A publication's day: its propers under the published rubric and season. */
async function massOf(
  inputDir: string,
  { relPath, outRelPath, season, tokens }: Publication
): Promise<Step12Output> {
  const obj = parseStep(await readFile(join(inputDir, relPath), "utf-8"));
  if (typeof obj !== "object" || obj === null || Array.isArray(obj)) {
    throw new Error("Expected object");
  }
  const published = keepPublishedRubric(
    keepPropers(obj as Record<string, unknown>)
  );
  // Narrowed after the rubric filter, so a season is decided among the
  // variants that could actually be chosen.
  if (tokens !== undefined) return withoutOffice(keepCommon(published, tokens));
  return relPath === outRelPath ? published : keepSeason(published, season);
}

/**
 * What is published, by language: its days, each season of a seasonal day
 * apart, and the Masses of the commons.
 */
function publicationsByLanguage(allRelPaths: string[]): Map<string, Publication[]> {
  const byLanguage = new Map<string, Publication[]>();
  for (const relPath of allRelPaths) {
    // The stores are read per language and subset, not copied wholesale.
    const base = relPath.replace(/^.*[/\\]/, "");
    if (STORES.some(({ file }) => file + STEP_EXT === base)) continue;
    // A day that changes with the season is published as one day per season,
    // whatever tree its source sits in; every other document stands as it is.
    const seasonal = seasonalPublications(relPath);
    const publications = [
      ...(seasonal.length === 0 && isPublishedTree(relPath)
        ? [{ relPath, outRelPath: relPath }]
        : seasonal),
      ...commonPublications(relPath),
    ];
    if (publications.length === 0) continue;
    const lang = languageRoot(relPath);
    if (!byLanguage.has(lang)) byLanguage.set(lang, []);
    byLanguage.get(lang)!.push(...publications);
  }
  return byLanguage;
}

async function readStores(inputDir: string, lang: string): Promise<Record<string, Entries>> {
  const stores: Record<string, Entries> = {};
  for (const { file } of STORES) {
    try {
      const raw = await readFile(join(inputDir, lang, file + STEP_EXT), "utf-8");
      stores[file] = (parseStep(raw) ?? {}) as Entries;
    } catch {
      consola.warn(`Step 12: no ${file} store for ${lang}`);
      stores[file] = {};
    }
  }
  return stores;
}

async function writeStores(
  outputDir: string,
  lang: string,
  stores: Record<string, Entries>,
  mkdirCache: Set<string>
): Promise<void> {
  for (const file of [...STORES.map(({ file }) => file), NAME_STORE]) {
    const storePath = join(outputDir, lang, file + ".yml");
    await writeTreeFile(storePath, stringifyOutput(stores[file] ?? {}), mkdirCache);
  }
}

/**
 * The days, from the base language, and the part of its stores they use. Each
 * day is returned, keyed, for the translations to be read against.
 */
async function publishBaseLanguage(
  inputDir: string,
  outputDir: string,
  publications: Publication[],
  baseStores: Record<string, Entries>,
  mkdirCache: Set<string>
) {
  const days = new Map<string, Step12Output>();
  const names: Record<string, string> = {};
  const used = new Map<string, Set<string>>(STORES.map(({ file }) => [file, new Set()]));
  let written = 0;
  let skipped = 0;
  let errors = 0;

  for (const publication of publications) {
    try {
      const mass = await massOf(inputDir, publication);
      if (!hasPropers(mass)) {
        skipped++;
        continue;
      }
      const day = fileName(fileInline(mass, baseStores), names);
      for (const { file, sections } of STORES) {
        for (const key of usedKeys(day, sections)) used.get(file)!.add(key);
      }
      const outRelPath = withoutLanguage(publication.outRelPath);
      days.set(outRelPath, day);
      const outPath = join(outputDir, toOutputPath(outRelPath));
      await writeTreeFile(outPath, stringifyOutput(sortSections(compactSections(day))), mkdirCache);
      written++;
    } catch (err) {
      errors++;
      consola.error(`Error processing ${publication.relPath}:`, (err as Error).message);
    }
  }

  const published: Record<string, Entries> = {
    [NAME_STORE]: storeSubset(names, new Set(Object.keys(names))),
  };
  for (const { file } of STORES) {
    published[file] = storeSubset(baseStores[file]!, used.get(file)!);
  }
  await writeStores(outputDir, BASE_LANGUAGE, published, mkdirCache);
  return { days, written, skipped, errors };
}

/** A translation, as stores keyed by the base language's keys; returns its errors. */
async function publishTranslation(
  inputDir: string,
  outputDir: string,
  lang: string,
  publications: Publication[],
  days: Map<string, Step12Output>,
  baseStores: Record<string, Entries>,
  mkdirCache: Set<string>
): Promise<number> {
  const stores = await readStores(inputDir, lang);
  const renderings: Rendering[] = [];
  let unmatched = 0;
  let errors = 0;
  for (const publication of publications) {
    try {
      const mass = await massOf(inputDir, publication);
      const day = days.get(withoutLanguage(publication.outRelPath));
      if (day === undefined) {
        if (hasPropers(mass)) unmatched++;
        continue;
      }
      renderings.push(...renderingsOf(day, mass, stores, baseStores));
    } catch (err) {
      errors++;
      consola.error(`Error processing ${publication.relPath}:`, (err as Error).message);
    }
  }
  const chosen = chooseRenderings(renderings);
  await writeStores(outputDir, lang, chosen, mkdirCache);
  const rendered = Object.values(chosen).reduce((n, s) => n + Object.keys(s).length, 0);
  consola.info(
    `Step 12: ${lang} renders ${rendered} texts; ` +
      `${unmatched} of its days the base language does not publish`
  );
  return errors;
}

/**
 * Batch runner: reads the step 11 tree under `inputDir` and writes to
 * `outputDir` the days, once, as the base language lays them out and holding
 * keys alone; and for each language the stores those keys name, a
 * translation's keyed by the base language's.
 */
export async function run(
  inputDir: string,
  outputDir: string
): Promise<{ written: number }> {
  const allRelPaths = (await collectYmlFiles(inputDir)).sort();
  const mkdirCache = new Set<string>();
  const byLanguage = publicationsByLanguage(allRelPaths);
  const baseStores = await readStores(inputDir, BASE_LANGUAGE);

  const base = await publishBaseLanguage(
    inputDir,
    outputDir,
    byLanguage.get(BASE_LANGUAGE) ?? [],
    baseStores,
    mkdirCache
  );
  let errors = base.errors;
  for (const [lang, publications] of byLanguage) {
    if (lang === BASE_LANGUAGE) continue;
    errors += await publishTranslation(
      inputDir,
      outputDir,
      lang,
      publications,
      base.days,
      baseStores,
      mkdirCache
    );
  }

  const martyrology = await publishMartyrology(inputDir, outputDir, allRelPaths, mkdirCache);

  consola.info(
    `Step 12: ${base.written} days written, ${base.skipped} without propers, ` +
      `${martyrology} of the Martyrology`
  );
  if (errors > 0) consola.error(`Step 12 errors: ${errors}`);

  return { written: base.written + martyrology };
}
