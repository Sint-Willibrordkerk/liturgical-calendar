import { findAsset, loadAsset, type Assets } from "../assets";
import type { Language, Translation } from "../language";
import {
  resolveMassProper,
  applySeason,
  nameSaint,
  isMassSection,
  selectVariant,
  DESIGNATION_KEYS,
  type FellBack,
  type Stores,
} from "../massPropers";
import type { LoadedCalendar, Officium, RawMassProper } from "../types";
import { buildOfficium, isOfficeSection } from "../officium";
import type { Martyrology, MartyrologyDay } from "../martyrology";

export type { RawMassProper };
import { calendarSchema, properSchema } from "./assert/calendarData";
import { commonsSchema, deadCatalogSchema, votiveCatalogSchema } from "./assert/votiveData";
import type { CommonMass, DeadCatalog, VotiveCatalog } from "../types";
import type { z } from "zod";
import type { LocalProper } from "./insertPropers";

/**
 * The calendar, the local `propers` put in the slots they fill, and every day
 * checked against the lists the calendar declares. What is wrong is thrown, a
 * line for each thing.
 */
export function loadCalendar(
  assets: Assets,
  propers: readonly LocalProper[] = []
): LoadedCalendar {
  const result = calendarSchema(propers).safeParse(loadAsset(assets, "calendar1962.yml"));
  if (result.success) return result.data;
  throw new Error(
    result.error.issues
      .map((issue) => [issue.path.join("."), issue.message].filter(Boolean).join(": "))
      .join("\n")
  );
}

/**
 * The votive Masses the rubrics name, and the rules of their classes, from
 * `votive.yml`. What is wrong is thrown, a line for each thing.
 */
export function loadVotiveCatalog(assets: Assets): VotiveCatalog {
  return checked(votiveCatalogSchema, assets, "votive.yml");
}

/** The Masses of the dead, and the rules of their classes, from `defunctorum.yml`. */
export function loadDeadCatalog(assets: Assets): DeadCatalog {
  return checked(deadCatalogSchema, assets, "defunctorum.yml");
}

/** The Masses of the commons, for a saint without one of his own, from `commons.yml`. */
export function loadCommons(assets: Assets): Record<string, CommonMass> {
  return checked(commonsSchema, assets, "commons.yml");
}

/** An asset checked against its schema: what is wrong is thrown, a line for each thing. */
function checked<T>(schema: z.ZodType<T>, assets: Assets, path: string): T {
  const result = schema.safeParse(loadAsset(assets, path));
  if (result.success) return result.data;
  throw new Error(
    result.error.issues
      .map((issue) => [issue.path.join("."), issue.message].filter(Boolean).join(": "))
      .join("\n")
  );
}

/** The rules of the commemorations the calendar gives at its head (nn. 112-113). */
export function loadCommemorationRules(assets: Assets) {
  const { commemorations } = loadCalendar(assets);
  if (commemorations === undefined) throw new Error("calendar1962.yml gives no rules of commemoration");
  return commemorations;
}

/**
 * A local proper's days, read for their shape alone. What they say is checked
 * once they are in the calendar, against the calendar's own lists.
 */
export function loadPropers(assets: Assets, name: string): LocalProper {
  return { name, days: properSchema.parse(loadAsset(assets, `propers/${name}.yml`)) };
}

/**
 * Every translation the languages carry, read as one table, the first
 * language's where several translate a key. An entry is taken whole, so a day
 * and its Mass are never titled in two languages.
 */
function loadEntries(languages: Language[]): Record<string, Translation> {
  const entries: Record<string, Translation> = {};
  for (const language of languages.toReversed()) {
    for (const data of Object.values(language.assets?.translations ?? {})) {
      if (typeof data === "object" && data !== null) {
        Object.assign(entries, data);
      }
    }
  }
  return entries;
}

/** Every translation the language carries, read as one table: what it calls each key. */
export function loadTranslations(languages: Language[]): Record<string, string> {
  return Object.fromEntries(
    Object.entries(loadEntries(languages)).map(([key, entry]) => [
      key,
      typeof entry === "string" ? entry : entry.title,
    ])
  );
}

/**
 * The titles the language gives Masses called otherwise than their day, by the
 * id the Mass is filed under.
 */
export function loadMassTitles(languages: Language[]): Record<string, string> {
  return Object.fromEntries(
    Object.entries(loadEntries(languages)).flatMap(([key, entry]) =>
      typeof entry === "string" ? [] : [[key, entry.mass]]
    )
  );
}

/**
 * The rubric the shipped calendar is generated under. `calendar1962.yml` is the
 * 1962 calendar, so its propers are read under the 1962 rubric.
 */
export const DEFAULT_RUBRICS = new Set(["1962"]);

/**
 * A liturgical title as the propers are filed under it. This must match, byte
 * for byte, the filename step 7 derives from the same title (`toKebabFileName`),
 * or a day fails to find its file: accents folded, the ligatures written out,
 * dots and commas dropped, any other run a single hyphen, and a leading
 * `s`/`ss`/`b`/`bb` honorific segment removed.
 */
export function titleToFileName(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.,]/g, "")
    .replace(/æ/g, "ae")
    .replace(/œ/g, "oe")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^(ss?|bb?)-/, "");
}

/**
 * The language's Martyrology, or undefined where it carries none: the dates it
 * prints, the movable days' announcements and the conclusion.
 */
export function loadMartyrology(language: Language): Martyrology | undefined {
  const days: Martyrology["days"] = {};
  let mobile: Martyrology["mobile"] = {};
  let conclusio: Martyrology["conclusio"];

  for (const [name, data] of Object.entries(language.assets?.martyrologium ?? {})) {
    if (typeof data !== "object" || data === null) continue;
    if (/^\d\d-\d\d$/.test(name)) days[name] = data as MartyrologyDay;
    else if (name === "mobile") mobile = data as Martyrology["mobile"];
    else if (name === "conclusio") conclusio = data as Martyrology["conclusio"];
  }

  if (Object.keys(days).length === 0) return undefined;
  return conclusio === undefined ? { days, mobile } : { days, mobile, conclusio };
}

function loadStores(language: Language): Stores {
  const store = (name: string) => language.assets?.masspropers?.[name] ?? {};
  return {
    readings: store("lectio") as Stores["readings"],
    prayers: store("oratio") as Stores["prayers"],
    chants: store("antiphona") as Stores["chants"],
    names: store("nomen") as Stores["names"],
    hymns: store("hymnus") as Stores["hymns"],
    chapters: store("capitulum") as Stores["chapters"],
    responsories: store("responsorium") as Stores["responsories"],
    versicles: store("versus") as Stores["versicles"],
  };
}

/**
 * The day filed under an id, holding keys, or undefined.
 *
 * The local calendar named is searched first, and the general trees after it.
 * Only a local proper's own days name one, so a general day keeps its propers.
 * The Masses of the commons, which are no day's, are searched last.
 */
function dayById(
  assets: Assets,
  id: string,
  local?: string
): Record<string, unknown> | undefined {
  // An id is filed as itself; a title is folded to the file it names.
  const fileName = titleToFileName(id);
  const at = (tree: string) => findAsset(assets, `mass-propers/${tree}/${fileName}.yml`);
  const data =
    (local === undefined ? undefined : at(`Sancti/${local}`)) ??
    at("Sancti") ??
    at("Tempora") ??
    at("Commune");
  return data && typeof data === "object" ? (data as Record<string, unknown>) : undefined;
}

/** Whether a Mass is filed under `id` among the assets, in any language. */
export function hasDay(assets: Assets, id: string, local?: string): boolean {
  return dayById(assets, id, local) !== undefined;
}

/** Whether a feast is filed under `id` among the feasts of the year, whatever calendar keeps it. */
export function hasSaint(assets: Assets, id: string): boolean {
  return findAsset(assets, `mass-propers/Sancti/${titleToFileName(id)}.yml`) !== undefined;
}

/** The Latin title of the Mass filed under `id`, as its source gives it. */
export function filedTitle(assets: Assets, id: string, local?: string): string | undefined {
  const title = dayById(assets, massFiledAs(id) ?? id, local)?.title;
  return typeof title === "string" ? title : undefined;
}

/**
 * A day whose Mass is filed under another id than its own. All Souls has three
 * Masses, and its own file holds none of them but the daily Mass of the dead:
 * a priest who says one says the first (n. 404a).
 */
const MASS_FILED_AS: Record<string, string> = {
  "in-commemoratione-omnium-fidelium-defunctorum-11-02":
    "in-commemoratione-omnium-fidelium-defunctorum-ad-primam-missam",
  // The rest are filed under the source's own Latin, which is not the calendar's.
  "in-nativitate-domini-in-aurora": "in-nativitatis-domini-in-aurora",
  "in-ascensione-domini-pasc5-4": "in-ascensione-domini",
  "sacratissimi-cordis-domini-nostri-jesu-christi-pent02-5":
    "sacratissimi-cordis-domini-nostri-jesu-christi",
  "marii-marthae-audifacis-et-abachum": "marii-marthae-audifacis-et-abachum-martyrum",
  gulielmi: "gulielmi-abbatis",
  "timothei-hippolyti-et-symphoriani": "timothei-hippolyti-et-symphoriani-martyres-08-22cc",
  sabina: "sabinae-martyris",
  hilarionis: "hilarionis-abbatis",
  "ursulae-et-sociarum-vv-et-mm": "ursulae-et-sociarum-virg-et-mart",
  "vitalis-et-agricola": "mart-vitalis-et-agricolae",
  "thomae-de-cantuariae": "thomae-cantuariensis-episcopi-et-martyris",
};

/**
 * The saints only commemorated whose file holds the Mass of the greater feast of
 * their day: St Barbara's that of St Peter Chrysologus. The old books gave them
 * the day, and where the source's variants are parted (`convert-do`, step 9) the
 * texts in force stay with both. The Missal says a common of most of them; what
 * is filed under their title is another saint's, and is not said.
 */
const MASS_NOT_ITS_OWN: ReadonlySet<string> = new Set([
  "agnetis-virginis-et-martyris-secundo",
  "barbarae-virginis-et-martyris",
  "basilidis-cyrini-naboris-and-nazarii-martyrum",
  "chrysogoni-martyris",
  "dionysii-episcopi-rustici-et-eleutherii-martyrum",
  "donati-episcopi-et-martyris",
  "eleutherii-papae-et-martyris",
  "felicis-et-adaucti-martyrum",
  "gervasii-et-protasii-martyrum",
  "gordiani-et-epimachi-martyrum",
  "marci-et-marcelliani-martyrum",
  "margaritae-virg-et-mart",
  "mauritii-et-sociorum-martyrum",
  "naboris-et-felicis-martyrum",
  "petri-alexandrini-martyris",
  "petronillae-virginis",
  "pontiani-papae-et-martyris",
  "praxedis-virginis",
  "pudentianae-virginis",
  "romani-martyris-08-09",
  "symphorosae-et-septem-filiorum-martyrum",
  "tiburtii-valeriani-et-maximi-martyrum",
]);

/** The id a day's Mass is filed under, where the assets hold the Mass that is its own. */
function massFiledAs(id: string): string | undefined {
  const fileName = titleToFileName(id);
  return MASS_NOT_ITS_OWN.has(fileName) ? undefined : (MASS_FILED_AS[fileName] ?? id);
}

/** The Latin title of a saint whose file holds another's Mass: his own, though the Mass is not. */
export function titleWithoutMass(assets: Assets, id: string): string | undefined {
  return massFiledAs(id) === undefined ? filedTitle(assets, id) : undefined;
}

/** Whether the assets hold the Mass of a day, in any language. */
export function hasMass(assets: Assets, id: string, local?: string): boolean {
  const filed = massFiledAs(id);
  return filed !== undefined && hasDay(assets, filed, local);
}

/**
 * The sections of a day `belongs` selects, reduced to the rubric in force and
 * with their texts said in the language; undefined where the language has words
 * for none of them, whatever empty section the day carries inline.
 *
 * With `fallbacks`, a text the language lacks is said in the first of them that
 * has it, and `fellBack` names those sections. A day the language says nothing
 * of is then said entirely in the fallbacks.
 */
function properOf(
  document: Record<string, unknown>,
  language: Language,
  rubrics: ReadonlySet<string>,
  belongs: (key: string) => boolean,
  fallbacks: readonly Language[] = [],
): { proper: Record<string, unknown>; fellBack: FellBack } | undefined {
  const own = Object.fromEntries(
    Object.entries(document).filter(([key]) => belongs(key) || DESIGNATION_KEYS.has(key)),
  );
  const backups = fallbacks
    .filter((other) => other.code !== language.code)
    .map((other) => ({ code: other.code, stores: loadStores(other) }));
  const selected = resolveMassProper(own, rubrics, loadStores(language), backups);
  const says = Object.keys(selected.proper).some(
    (key) => belongs(key) && typeof selectVariant(document[key], rubrics) === "string",
  );
  return says ? selected : undefined;
}

/**
 * The mass proper filed under an id, reduced to the rubric in force and with
 * its texts said in the language.
 *
 * The day is the same in every language and is among the `assets`, holding
 * keys alone; the language supplies what each key says. A day the language says
 * nothing of has no Mass in it — nor has any day without a language.
 *
 * The `fallbacks` say the texts the language has none for, the first that has
 * one first, and `fallback` on the Mass names the sections they said, by their
 * codes — absent when the Mass is wholly the language's own.
 */
export function loadMassPropersById(
  assets: Assets,
  id: string,
  language: Language,
  rubrics: ReadonlySet<string> = DEFAULT_RUBRICS,
  season?: { date: Date; easter: Date },
  local?: string,
  fallbacks: readonly Language[] = [],
): RawMassProper | undefined {
  const filed = massFiledAs(id);
  if (filed === undefined) return undefined;
  const document = dayById(assets, filed, local) ?? dayById(assets, id, local);
  if (document === undefined) return undefined;

  const selected = properOf(document, language, rubrics, isMassSection, fallbacks);
  if (selected === undefined) return undefined;
  const seasonal = season
    ? applySeason(selected.proper, season.date, season.easter)
    : selected.proper;
  // The commons leave the saint's name open; the day supplies it.
  const proper = nameSaint(seasonal);
  if (!Object.keys(proper).some(isMassSection)) return undefined;

  // The season may have set a chant aside; the marker names only what is said.
  const said = Object.fromEntries(
    Object.entries(selected.fellBack).filter(([key]) => key in proper),
  );
  return (Object.keys(said).length > 0 ? { ...proper, fallback: said } : proper) as RawMassProper;
}

/**
 * The propers of the Office filed under an id, Hour by Hour, reduced to the
 * rubric in force and said in the language. Undefined where the language says
 * nothing of the day's Office, and without a language.
 */
export function loadOfficiumById(
  assets: Assets,
  id: string,
  language: Language,
  rubrics: ReadonlySet<string> = DEFAULT_RUBRICS,
  local?: string,
  fallbacks: readonly Language[] = [],
): Officium | undefined {
  const own = dayById(assets, id, local);
  const elsewhere = OFFICE_FILED_WITH[titleToFileName(id)];
  const document = elsewhere === undefined ? own : dayById(assets, elsewhere, local);
  if (document === undefined) return undefined;

  // The collect is the day's own, said at Mass and at the Hours alike.
  const office = { ...document, oratio: own?.oratio ?? document.oratio };
  const selected = properOf(
    office,
    language,
    rubrics,
    (key) => isOfficeSection(key) || key === "oratio",
    fallbacks,
  );
  if (selected === undefined) return undefined;
  return buildOfficium(nameSaint(selected.proper), selected.fellBack);
}

/**
 * A day whose Office the sources keep with another of its Masses. Christmas
 * has three Masses and one Office, which is filed with the first, at midnight;
 * the calendar keeps the day by the third. Its collect is the third Mass's,
 * which the Hours say from Lauds on.
 */
const OFFICE_FILED_WITH: Record<string, string> = {
  "in-die-nativitatis-domini": "in-nativitate-domini",
};
