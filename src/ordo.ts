/**
 * The Ordo Missae of each day: the fixed prayers of the Mass as the day says
 * them.
 *
 * The Ordo is published like the propers: its structure — the parts of the
 * Mass, the texts each says, under which condition, and where the propers go —
 * is filed with the days (`mass-propers/Ordo/ordo.yml`), and each language's
 * words for it with its stores (`ordo`). Here the structure is read against
 * the day: which of its conditions hold, which preface, Communicantes and
 * dismissal it takes, and the words said in the language asked for.
 *
 * What a day says is the rubrics' rule for its kind of day, unless its own rule
 * says otherwise (its `regula`, read from the sources). These follow Divinum
 * Officium's `propers.pl` under the 1960 rubrics:
 *
 * - **Gloria** — not in a Requiem; on feasts and in octaves; not in Advent nor
 *   from Septuagesima to Easter; in paschaltide; on Sundays; not on other days.
 * - **Credo** — not in a Requiem; on a Sunday, on a feast of the first or
 *   second class, in an octave; not on other days.
 * - A day saying another's Mass — a feria its Sunday's — does not take that
 *   day's Gloria and Credo with it, though it keeps what the Mass leaves out.
 * - **Preface** — the Mass's own, else the season's: Christmas to its octave
 *   day, the Epiphany to the 13th of January, Lent, Passiontide, paschaltide,
 *   the Ascension, Pentecost; else the Trinity's on a Sunday, the common one on
 *   other days, and the Requiem's in a Requiem. The 1962 Missal has no preface
 *   of Advent.
 * - **Communicantes** — of Christmas to its octave day, of the Epiphany on its
 *   day, of Easter in its octave, of the Ascension on its day, of Pentecost from
 *   its vigil through its octave; the **Hanc igitur** of Easter and Pentecost
 *   through their octaves.
 * - **Dismissal** — *Ite, missa est, alleluia* in the octave of Easter,
 *   *Requiescant in pace* in a Requiem, *Benedicamus Domino* where the day
 *   says so; *Ite, missa est* otherwise.
 * - **Passiontide** — the Mass of the season leaves out the psalm *Judica me*
 *   and the *Gloria Patri*; so does a Requiem.
 */
import type { Assets } from "./assets";
import { findAsset } from "./assets";
import type { Language } from "./language";
import type {
  Fallback,
  OrdoLinea,
  OrdoMissae,
  OrdoPars,
  OrdoSegmentum,
  RawMassProper,
  WorkingCalendar,
  WorkingDay,
} from "./types";
import { calculateEaster, daysBetween, eachDay } from "./utils";

/** A segment of the structure; see `convert-do/ordo.ts`. */
type Segment = { textus?: string; proprium?: string; preces?: string; condicio?: string[] };
type Part = { titulus?: string; condicio?: string[]; segmenta: Segment[] };

/** A language's words for the Ordo. */
type OrdoStore = {
  tituli?: Record<string, string>;
  textus?: Record<string, OrdoLinea[]>;
  preces?: Record<string, OrdoLinea[]>;
  prefationes?: Record<string, OrdoLinea[]>;
  communicantes?: Record<string, OrdoLinea[]>;
  hancigitur?: Record<string, OrdoLinea[]>;
};

/** Where the structure is filed among the assets. */
const STRUCTURE = "mass-propers/Ordo/ordo.yml";

/** The language the Ordo is written in, whose preface names a feast in its own words. */
const BASE_LANGUAGE = "la";

/** The proper sections each slot of the Ordo says, any of which may stand there. */
const SLOT_SECTIONS: Record<string, (keyof RawMassProper)[]> = {
  graduale: ["graduale", "alleluia", "alleluiap", "tractus"],
};

/** How the Mass is celebrated: sung with deacon and subdeacon, or said. */
export type OrdoOptions = { sollemnis?: boolean };

/** The structure among the assets, or undefined where they carry none. */
function structureOf(assets: Assets): Part[] | undefined {
  const structure = findAsset(assets, STRUCTURE);
  return Array.isArray(structure) ? (structure as Part[]) : undefined;
}

function storeOf(language: Language): OrdoStore | undefined {
  const store = language.assets?.masspropers?.ordo;
  return store && typeof store === "object" ? (store as OrdoStore) : undefined;
}

/** The day's own rule: the tokens its Mass's `regula` names. */
function ruleOf(mass: RawMassProper | undefined): Set<string> {
  return new Set(Array.isArray(mass?.regula) ? mass.regula : []);
}

const PENITENTIAL = new Set(["adventus", "septuagesimae", "quadragesimae", "passionis"]);
const PASCHAL = new Set(["paschatis", "ascensionis", "pentecostes"]);

/** What settles a day's Ordo, read off the day as it was settled. */
type Day = {
  date: Date;
  easter: Date;
  entry: WorkingDay;
  rule: Set<string>;
  defunctorum: boolean;
  /** A Mass of the season in Passiontide. */
  passionis: boolean;
};

/**
 * True where a votive Mass says the Gloria: of the first class always
 * (n. 330a), of the second unless in violet (n. 343a), of the third always
 * (n. 386a), of the fourth only of the angels, or of Our Lady on a Saturday
 * (n. 389a).
 */
function votiveSaysGloria(entry: WorkingDay, date: Date): boolean {
  switch (entry.liturgicalClass) {
    case 1:
    case 3:
      return true;
    case 2:
      return entry.color !== "violet";
    default:
      return (
        entry.votive?.category === "angels" ||
        (entry.votive?.category === "blessed-virgin-mary" && date.getDay() === 6)
      );
  }
}

/**
 * True where a votive Mass says the Credo: of the first class always
 * (n. 330a), of the second only for a Sunday or octave it is said on
 * (n. 343a), of the third and fourth never (nn. 386a, 389c).
 */
function votiveSaysCredo(entry: WorkingDay, date: Date): boolean {
  if (entry.liturgicalClass === 1) return true;
  if (entry.liturgicalClass === 2) return date.getDay() === 0 || entry.type === "octava";
  return false;
}

/** True where the day's Mass says the Gloria. */
export function saysGloria({ entry, rule, defunctorum, date }: Pick<Day, "entry" | "rule" | "defunctorum" | "date">): boolean {
  if (defunctorum) return false;
  if (entry.votive !== undefined) return votiveSaysGloria(entry, date);
  if (rule.has("non-gloria")) return false;
  if (rule.has("gloria") && !entry.proper?.borrowed) return true;
  if (entry.type === "festum" || entry.type === "octava") return true;
  if (PENITENTIAL.has(entry.season)) return false;
  if (PASCHAL.has(entry.season)) return true;
  return entry.type === "dominica" || date.getDay() === 0;
}

/** True where the day's Mass says the Credo. */
export function saysCredo({ entry, rule, defunctorum, date }: Pick<Day, "entry" | "rule" | "defunctorum" | "date">): boolean {
  if (defunctorum) return false;
  if (entry.votive !== undefined) return votiveSaysCredo(entry, date);
  if (rule.has("non-credo")) return false;
  if (rule.has("credo") && !entry.proper?.borrowed) return true;
  if (date.getDay() === 0 || entry.type === "dominica") return true;
  if (entry.type === "festum" && entry.liturgicalClass <= 2) return true;
  return entry.type === "octava";
}

/** The conditions of the structure that hold of the day. */
function conditionsOf(day: Day, sollemnis: boolean): Set<string> {
  const { rule, defunctorum, passionis, date } = day;
  const holds: [string, boolean][] = [
    ["defunctorum", defunctorum],
    ["non-defunctorum", !defunctorum],
    ["sollemnis", sollemnis],
    ["lecta", !sollemnis],
    ["gloria", saysGloria(day)],
    ["credo", saysCredo(day)],
    ["psalmus-judica", !defunctorum && !passionis],
    ["qui-dixisti", !defunctorum && !rule.has("non-qui-dixisti")],
    ["pax", sollemnis && !defunctorum && !rule.has("non-pax")],
    ["benedictio", !defunctorum && !rule.has("non-benedictio")],
    ["ultimum-evangelium", !rule.has("non-ultimum-evangelium")],
    ["asperges", sollemnis && date.getDay() === 0 && !defunctorum],
  ];
  return new Set(holds.filter(([, held]) => held).map(([token]) => token));
}

/** True on Christmas and the days of its octave. */
function inChristmasOctave(date: Date): boolean {
  return (date.getMonth() === 11 && date.getDate() >= 25) || (date.getMonth() === 0 && date.getDate() === 1);
}

/** The preface the day says, by its name, and the words a feast of Our Lady puts in it. */
export function prefaceOf(day: Pick<Day, "entry" | "date" | "defunctorum">): { name: string; feast?: string } {
  const { entry, date, defunctorum } = day;
  const own = entry.mass?.prefatio;
  if (typeof own === "string" && own.trim() !== "") {
    const [name, feast] = own.replace(/;\s*$/, "").split("=");
    return { name: name!.trim().toLowerCase(), ...(feast?.trim() ? { feast: feast.trim() } : {}) };
  }
  if (defunctorum) return { name: "defunctorum" };
  if (inChristmasOctave(date)) return { name: "nat" };
  if (date.getMonth() === 0 && date.getDate() >= 6 && date.getDate() <= 13) return { name: "epi" };
  const bySeason: Partial<Record<string, string>> = {
    quadragesimae: "quad",
    passionis: "quad5",
    paschatis: "pasch",
    ascensionis: "asc",
    pentecostes: "spiritu",
  };
  const seasonal = bySeason[entry.season];
  if (seasonal !== undefined) return { name: seasonal };
  return { name: date.getDay() === 0 ? "trinitate" : "communis" };
}

/** The Communicantes of the day's season, by its name. */
export function communicantesOf(date: Date, easter: Date): string {
  const fromEaster = daysBetween(easter, date);
  if (inChristmasOctave(date)) return "nat";
  if (date.getMonth() === 0 && date.getDate() === 6) return "epi";
  if (fromEaster >= 0 && fromEaster <= 6) return "pasc";
  if (fromEaster === 39) return "asc";
  if (fromEaster >= 48 && fromEaster <= 55) return "pent";
  return "common";
}

/** The dismissal the day takes, by the name it is filed under. */
export function dismissalOf(day: Pick<Day, "date" | "easter" | "rule" | "defunctorum">): string {
  const fromEaster = daysBetween(day.easter, day.date);
  if (fromEaster >= 0 && fromEaster <= 6) return "ite-missa-est-alleluia";
  if (day.defunctorum) return "requiescant-in-pace";
  if (day.rule.has("benedicamus-domino")) return "benedicamus-domino";
  return "ite-missa-est";
}

/**
 * A preface with the feast of Our Lady it is said for. The Latin marks the
 * words a feast replaces with asterisks — *in Festivitáte* — and the day names
 * the feast in Latin; another language says the preface as it stands.
 */
function withFeast(lines: OrdoLinea[], feast: string | undefined, code: string): OrdoLinea[] {
  return lines.map((line) => {
    if (!("text" in line)) return line;
    const said =
      feast !== undefined && code === BASE_LANGUAGE
        ? feast.charAt(0).toUpperCase() + feast.slice(1)
        : undefined;
    return { ...line, text: line.text.replace(/\*([^*]*)\*/g, (_m, inner: string) => said ?? inner) };
  });
}

/** The words of an entry, in the first language that has them, and which that was. */
type Said = { lines: OrdoLinea[]; code: string };

/**
 * The Ordo of a day in `languages`, the first asked for and the rest saying
 * what it has no words for. Undefined where there is nothing to say it in.
 */
export function ordoOf(
  structure: readonly Part[],
  day: Day,
  languages: readonly Language[],
  { sollemnis = false }: OrdoOptions = {},
): OrdoMissae | undefined {
  const stores = languages
    .map((language) => ({ code: language.code, store: storeOf(language) }))
    .filter((each): each is { code: string; store: OrdoStore } => each.store !== undefined);
  if (stores.length === 0) return undefined;
  const asked = languages[0]!.code;

  const find = (pick: (store: OrdoStore) => OrdoLinea[] | undefined): Said | undefined => {
    for (const { code, store } of stores) {
      const lines = pick(store);
      if (lines !== undefined && lines.length > 0) return { lines, code };
    }
    return undefined;
  };

  const conditions = conditionsOf(day, sollemnis);
  const holds = (condicio: string[] | undefined) => (condicio ?? []).every((token) => conditions.has(token));
  const { entry, rule } = day;
  const mass = entry.mass ?? {};
  const preface = prefaceOf(day);
  const fromEaster = daysBetween(day.easter, day.date);
  const paschaltide = fromEaster >= 0 && fromEaster <= 55;

  const has = (section: string) =>
    (SLOT_SECTIONS[section] ?? [section as keyof RawMassProper]).some((key) => mass[key] !== undefined);

  /** The prayers a `preces` segment says on the day, or undefined where it says none. */
  const prayers = (name: string): Said | undefined => {
    switch (name) {
      case "asperges":
        if (!conditions.has("asperges")) return undefined;
        return find((s) => s.preces?.[paschaltide ? "vidi-aquam" : "asperges-me"]);
      case "gloria-patri":
        return day.passionis ? undefined : find((s) => s.preces?.["gloria-patri"]);
      case "prefatio": {
        const said = find((s) => s.prefationes?.[preface.name]) ?? find((s) => s.prefationes?.communis);
        return said && { ...said, lines: withFeast(said.lines, preface.feast, said.code) };
      }
      case "communicantes": {
        const which = communicantesOf(day.date, day.easter);
        return find((s) => s.communicantes?.[which]);
      }
      case "hanc-igitur":
        return (fromEaster >= 0 && fromEaster <= 6) || (fromEaster >= 49 && fromEaster <= 55)
          ? find((s) => s.hancigitur?.pent)
          : undefined;
      case "ite-missa-est":
        return find((s) => s.preces?.[dismissalOf(day)]);
      default:
        return find((s) => s.preces?.[name]);
    }
  };

  const linesOf = (said: Said): OrdoSegmentum =>
    said.code === asked ? { lineae: said.lines } : { lineae: said.lines, fallback: { lineae: said.code } };

  const segmentOf = (segment: Segment): OrdoSegmentum | undefined => {
    if (!holds(segment.condicio)) return undefined;
    if (segment.proprium !== undefined) {
      if (has(segment.proprium)) return { proprium: segment.proprium };
      // The beginning of St John's Gospel, where the day has no last Gospel of its own.
      const instead = segment.preces === undefined ? undefined : prayers(segment.preces);
      return instead && linesOf(instead);
    }
    if (segment.textus !== undefined) {
      const key =
        segment.preces === "agnus-dei" && rule.has("ter-miserere") ? `${segment.textus}-ter-miserere` : segment.textus;
      const said = find((s) => s.textus?.[key]) ?? find((s) => s.textus?.[segment.textus!]);
      return said && linesOf(said);
    }
    const said = segment.preces === undefined ? undefined : prayers(segment.preces);
    return said && linesOf(said);
  };

  const parts: OrdoPars[] = [];
  for (const part of structure) {
    if (!holds(part.condicio)) continue;
    if (part.titulus !== undefined && rule.has(`omitte-${part.titulus}`)) continue;
    const segmenta = part.segmenta.map(segmentOf).filter((s): s is OrdoSegmentum => s !== undefined);
    if (part.titulus === undefined && parts.length > 0) {
      // The lines after an interruption go on the part before.
      parts[parts.length - 1]!.segmenta.push(...segmenta);
      continue;
    }
    let titulus: string | undefined;
    let fallback: Fallback | undefined;
    if (part.titulus !== undefined) {
      const title = stores.find(({ store }) => store.tituli?.[part.titulus!]);
      titulus = title?.store.tituli?.[part.titulus];
      if (title !== undefined && title.code !== asked) fallback = { titulus: title.code };
    }
    if (segmenta.length === 0) continue;
    parts.push({
      ...(titulus === undefined ? {} : { titulus }),
      segmenta,
      ...(fallback === undefined ? {} : { fallback }),
    });
  }
  return parts.filter((part) => part.segmenta.length > 0);
}

/**
 * Give each day the Ordo of its Mass, in the languages given. A day without a
 * Mass has none, nor has a day whose Mass is a rite of its own, written out in
 * full: Good Friday and the Easter Vigil.
 */
export function applyOrdo(
  assets: Assets,
  calendar: WorkingCalendar,
  year: number,
  languages: Language[],
  options: OrdoOptions = {},
): void {
  const structure = structureOf(assets);
  if (structure === undefined || languages.length === 0) return;
  const easter = calculateEaster(year);
  eachDay(year, ({ date, month, day }) => {
    const entry = calendar[month]?.[day];
    if (entry?.mass === undefined) return;
    const rule = ruleOf(entry.mass);
    if (rule.has("textus-plenus")) return;
    const settled: Day = {
      date: new Date(date),
      easter,
      entry,
      rule,
      defunctorum: entry.defunctorum ?? entry.color === "black",
      // A votive is no Mass of the season, whatever day it is said on.
      passionis:
        entry.season === "passionis" && entry.type !== "festum" && entry.votive === undefined,
    };
    entry.ordo = ordoOf(structure, settled, languages, options);
  });
}

/** The Mass as it is published: what settled its Ordo stays behind. */
export function withoutRule<T extends RawMassProper | undefined>(mass: T): T {
  if (mass === undefined || !("regula" in mass)) return mass;
  const { regula: _regula, ...rest } = mass;
  return rest as T;
}
