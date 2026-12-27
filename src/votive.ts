/**
 * The votive Masses asked for, said on the days the rubrics let them be.
 *
 * A votive Mass is said outside the order of the Office (n. 306), as a matter
 * of devotion or of an occasion, so none is said unless asked for. What may be
 * asked for is any Mass the rubrics allow as a votive: those `votive.yml`
 * names, and the Mass of any feast, by its id (nn. 308b, 309, 310a, 311).
 *
 * Each is said as a votive of one class (n. 325), which decides the days it may
 * take: the first class every day but the greatest, the fourth only a day of
 * the fourth class. It is said on the days the rubrics give it — the first
 * Friday, every Tuesday, the rogations — or on the dates asked for, such as a
 * wedding or the Forty Hours, where the rubrics leave the day to the occasion.
 *
 * The votive takes the day's Mass: its id, title, class, color and propers.
 * The day's Office is still said, and the day is commemorated as its votive's
 * class admits (nn. 330b, 343b, 386b, 389b), but where both are of the same
 * Person or saint (n. 317). A votive of the first or second class the day
 * impedes leaves its collect in the day's Mass (n. 318).
 */
import type { Assets } from "./assets";
import type {
  Admits,
  Color,
  DateString,
  LiturgicalClass,
  MassOfPeriod,
  RelativeDate,
  VotiveCatalog,
  VotiveCategory,
  VotiveClassRule,
  VotiveMatcher,
  VotiveOccurence,
  Weekday,
  WorkingCalendar,
  WorkingDay,
} from "./types";
import { weekdays } from "./constants";
import { honoursOf, matches } from "./commemorations";
import { getDates } from "./parseCalendarData";
import {
  hasSaint,
  loadCalendar,
  loadCommemorationRules,
  loadPropers,
  loadVotiveCatalog,
} from "./loadAssets";
import { sayInstead, type SaidMass } from "./sayMass";
import { asList, calculateAdvent, calculateEaster, daysBetween, eachDay, getDate } from "./utils";

/**
 * A date a votive Mass is asked for on: `"DD-MM"` in every year, as the
 * calendar writes a date; `"YYYY-MM-DD"` or a `Date` in that year alone; or a
 * date counted from Easter or Advent, `{ date: "easter", difference: 3 }`.
 */
export type VotiveDate = DateString | `${number}-${number}-${number}` | Date | RelativeDate;

/**
 * A votive Mass asked for: its id alone, said on the days the rubrics give it,
 * or with what the occasion decides.
 */
export type VotiveMassRequest =
  | string
  | {
      /** The votive of the catalogue, or the id of the feast whose Mass is said. */
      id: string;
      /**
       * The class it is said as (n. 325): one the votive may be said as. The
       * catalogue's first where absent, and the fourth for a feast's Mass.
       */
      liturgicalClass?: LiturgicalClass;
      /** The dates it is said on, in place of the days the rubrics give it. */
      dates?: VotiveDate[];
      /**
       * The weekday of a votive said on the first of a weekday each month, or
       * every week, in place of the catalogue's: `sabbato` for the Eternal
       * High Priest on the first Saturday (n. 385a).
       */
      weekday?: Weekday;
    };

/** A votive Mass as the rubrics give it, whatever the day it is said on. */
export type Votive = {
  id: string;
  category: VotiveCategory;
  rubric: string;
  classes: LiturgicalClass[];
  color: Color;
  /** Whom it honours (n. 317). */
  honours: string[];
  mass?: string | MassOfPeriod[];
  /** The local calendar its Mass is filed under. */
  local?: string;
  admits?: Admits;
  occurence?: VotiveOccurence;
  excludedOn: VotiveMatcher[];
  /** The external solemnity of a feast, which n. 317 does not forbid (n. 358). */
  solemnity?: true;
};

/** A votive Mass as it is to be said: as what class, and when. */
type Settled = { votive: Votive; liturgicalClass: LiturgicalClass; dates: Date[] };

/** The classes a feast's Mass may be said as: the fourth (n. 388), or on an occasion. */
export const FEAST_CLASSES: LiturgicalClass[] = [4, 2, 1];

/** The tree the Masses "for certain places" are filed under. */
export const CERTAIN_PLACES = "aliquibus locis";

/** Why a Mass asked for is not said. */
export type MassRefusal =
  /** No Mass the calendar knows by that id, or none given. */
  | "unknown"
  /** The Mass of a mystery of the life of the Lord or of Our Lady (nn. 308, 309). */
  | "mystery"
  /** Not a class the Mass is said as (n. 325). */
  | "class"
  /** Not a day its class or its own rubric admits (nn. 303, 328, 341, 384, 387, 406-423). */
  | "day"
  /** A day of the first or second class of the same Person or saint (n. 317). */
  | "same-person"
  /** Of a saint the day commemorates, whose Mass is festive that day, not votive (n. 306). */
  | "festive"
  /** Not a Mass its texts may be taken from (nn. 305, 315, 394, 408). */
  | "formulary"
  /** Not a color it may be said in (nn. 131, 323). */
  | "color";

/** What each kind of votive honours, where the catalogue does not say. */
const HONOURED: Partial<Record<VotiveCategory, string[]>> = {
  "mysteries-of-the-lord": ["domini"],
  "blessed-virgin-mary": ["beatae-mariae-virginis"],
};

/** Of whom the Mass of a feast is (n. 307), by whom it honours and what it is called. */
function categoryOf(id: string, honours: string[]): VotiveCategory {
  if (honours.includes("domini")) return "mysteries-of-the-lord";
  if (honours.includes("beatae-mariae-virginis")) return "blessed-virgin-mary";
  return /(^|-)(arch)?angel(i|is|orum)(-|$)/.test(id) ? "angels" : "saints";
}

/** A feast whose Mass may be asked for: in the calendar, or given a Mass for certain places. */
export type Feast = {
  id: string;
  color: Color;
  honours: string[];
  category: VotiveCategory;
  /** Absent for a saint the calendar has no feast of. */
  liturgicalClass?: LiturgicalClass;
  local?: string;
};

/** What the votive Masses are settled against: the catalogue and the feasts of the calendar. */
export type VotiveSources = { catalog: VotiveCatalog; feasts: Map<string, Feast>; assets: Assets };

/** The catalogue, and every feast of the calendar with the local propers in it. */
export function votiveSources(assets: Assets, properNames: readonly string[] = []): VotiveSources {
  const catalog = loadVotiveCatalog(assets);
  const { days } = loadCalendar(assets, properNames.map((name) => loadPropers(assets, name)));
  const feasts = new Map<string, Feast>();
  for (const day of days) {
    // The first written ranks highest: a feast is taken as it is kept.
    if (day.type !== "festum" || day.id === undefined || feasts.has(day.id)) continue;
    const honours = honoursOf({ id: day.id, type: "festum", honours: day.honours });
    feasts.set(day.id, {
      id: day.id,
      color: (day.color as Color | undefined) ?? "white",
      honours,
      category: categoryOf(day.id, honours),
      liturgicalClass: day.liturgicalClass as LiturgicalClass,
      ...(day.localCalendar && { local: day.localCalendar }),
    });
  }
  for (const [id, color] of Object.entries(catalog.certainPlaces)) {
    if (feasts.has(id)) continue;
    const honours = honoursOf({ id, type: "festum" });
    feasts.set(id, { id, color, honours, category: categoryOf(id, honours), local: CERTAIN_PLACES });
  }
  return { catalog, feasts, assets };
}

/**
 * Whether the Mass of a feast is of a mystery of the life of the Lord or of Our
 * Lady, and so never votive (nn. 308, 309). Of the Lord, those the catalogue
 * names may be, and those of the local calendar (n. 308b).
 */
function isMystery(feast: Feast, catalog: VotiveCatalog): boolean {
  if (feast.category === "blessed-virgin-mary") return catalog.mysteriesOfOurLady.includes(feast.id);
  if (feast.category !== "mysteries-of-the-lord" || feast.local !== undefined) return false;
  return !Object.values(catalog.items).some(({ mass }) => mass === feast.id);
}

/** The votive Mass known by an id: of the catalogue, or a feast's; or why there is none. */
export function votiveOf(id: string, sources: VotiveSources): Votive | MassRefusal {
  const { catalog, feasts, assets } = sources;
  const known = catalog.items[id];
  if (known !== undefined) {
    return { ...known, honours: known.honours ?? HONOURED[known.category] ?? [] };
  }
  const feast = feasts.get(id);
  if (feast === undefined) {
    // A saint of a calendar not asked for, whose Mass the sources hold.
    if (!hasSaint(assets, id)) return "unknown";
    const honours = honoursOf({ id, type: "festum" });
    return {
      id,
      category: categoryOf(id, honours),
      rubric: "311",
      classes: FEAST_CLASSES,
      color: "white",
      honours,
      mass: id,
      excludedOn: [],
    };
  }
  if (isMystery(feast, catalog)) return "mystery";
  return {
    id,
    category: feast.category,
    rubric: RUBRIC_OF[feast.category],
    classes: FEAST_CLASSES,
    color: feast.color,
    honours: feast.honours,
    mass: id,
    ...(feast.local && { local: feast.local }),
    excludedOn: [],
  };
}

/** The rubric that lets the Mass of a feast be said as a votive, by what it is of. */
const RUBRIC_OF: Record<VotiveCategory, string> = {
  "mysteries-of-the-lord": "308",
  "blessed-virgin-mary": "309",
  angels: "310a",
  saints: "311",
  "ad-diversa": "313",
};

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_STRING = /^([0-3]\d)-([01]\d)$/;

/** The dates of `year` a date asked for falls on: none where it is of another year. */
function datesOf(date: VotiveDate, year: number, advent: Date, easter: Date): Date[] {
  if (date instanceof Date) {
    return date.getFullYear() === year ? [new Date(date.getFullYear(), date.getMonth(), date.getDate())] : [];
  }
  if (typeof date === "object") return [getDate(date, advent, easter, year)];
  const iso = ISO_DATE.exec(date);
  if (iso) {
    const [, y, m, d] = iso.map(Number) as [number, number, number, number];
    return y === year ? [checked(new Date(y, m - 1, d), d, date)] : [];
  }
  const short = DATE_STRING.exec(date);
  if (short) {
    const [, d, m] = short.map(Number) as [number, number, number];
    return [checked(new Date(year, m - 1, d), d, date)];
  }
  throw new Error(
    `The votive date "${date}" is not a date: give "DD-MM" for every year, "YYYY-MM-DD" or a Date for one.`
  );
}

/** The date, where it is the one written: 31-02 is no date. */
function checked(date: Date, day: number, written: string): Date {
  if (date.getDate() !== day) throw new Error(`The votive date "${written}" is not a date.`);
  return date;
}

/** The days of `year` the rubrics give a votive. */
function occurring(occurence: VotiveOccurence, year: number, advent: Date, easter: Date): Date[] {
  if (typeof occurence === "object" && !Array.isArray(occurence)) {
    if ("monthly" in occurence) return weekdaysOf(asList(occurence.monthly)[0]!, "monthly", year);
    if ("weekly" in occurence) return weekdaysOf(occurence.weekly, "weekly", year);
  }
  return asList(occurence).flatMap((each) => getDates(each, advent, easter, year));
}

/** Whether `date` is among the days the rubrics give a votive, where they give it any. */
export function isGiven({ occurence }: Pick<Votive, "occurence">, date: Date): boolean {
  if (occurence === undefined) return true;
  const year = date.getFullYear();
  return occurring(occurence, year, calculateAdvent(year), calculateEaster(year)).some(
    (each) => daysBetween(each, date) === 0
  );
}

/** The first `weekday` of each month of `year`, or every one. */
function weekdaysOf(weekday: Weekday, cadence: "monthly" | "weekly", year: number): Date[] {
  const dates: Date[] = [];
  eachDay(year, ({ date }) => {
    if (date.getDay() !== weekdays[weekday]) return;
    if (cadence === "monthly" && date.getDate() > 7) return;
    dates.push(new Date(date));
  });
  return dates;
}

/** What to say of an id no votive Mass is known by, or none may be said of. */
const WHY: Partial<Record<MassRefusal, (id: string) => string>> = {
  mystery: (id) =>
    `"${id}" is of a mystery of the life of the Lord or of Our Lady, which is never votive (nn. 308, 309).`,
};

/** The votive asked for, settled against the catalogue and the calendar: an error where it cannot be said. */
function settle(request: VotiveMassRequest, sources: VotiveSources, year: number): Settled {
  const asked = typeof request === "string" ? { id: request } : request;
  const advent = calculateAdvent(year);
  const easter = calculateEaster(year);
  const votive = votiveOf(asked.id, sources);
  if (typeof votive === "string") {
    throw new Error(
      WHY[votive]?.(asked.id) ??
        `"${asked.id}" is no votive Mass of the catalogue, nor a day whose Mass may be said as one.`
    );
  }

  const { classes } = votive;
  const liturgicalClass = asked.liturgicalClass ?? classes[0]!;
  if (!classes.includes(liturgicalClass)) {
    throw new Error(
      `The votive "${asked.id}" is not said as a votive of class ${liturgicalClass}: ` +
        `it is said as one of class ${classes.join(", ")}.`
    );
  }

  if (asked.dates !== undefined) {
    const dates = asked.dates.flatMap((date) => datesOf(date, year, advent, easter));
    return { votive, liturgicalClass, dates };
  }
  let { occurence } = votive;
  if (asked.weekday !== undefined) {
    if (occurence === undefined || !(typeof occurence === "object" && ("monthly" in occurence || "weekly" in occurence))) {
      throw new Error(`The votive "${asked.id}" is not said on a weekday: give it dates instead.`);
    }
    occurence = "monthly" in occurence ? { monthly: asked.weekday } : { weekly: asked.weekday };
  }
  if (occurence === undefined) {
    throw new Error(`The rubrics give the votive "${asked.id}" no day: give the dates it is said on.`);
  }
  return { votive, liturgicalClass, dates: occurring(occurence, year, advent, easter) };
}

/** Whether the day on `date` is of the kind the matcher names, its weekday and season included. */
export function matchesOn(day: WorkingDay, date: Date, matcher: VotiveMatcher): boolean {
  const { weekday, season, ...rest } = matcher;
  if (weekday !== undefined && !asList(weekday).some((each) => weekdays[each] === date.getDay())) {
    return false;
  }
  if (season !== undefined && !asList(season).includes(day.season)) return false;
  return matches(day, rest);
}

/** Whether a rule of a class admits the day: of a class it is said on, and not excluded. */
export function classAdmits(rule: VotiveClassRule, day: WorkingDay, date: Date): boolean {
  return (
    rule.onDaysOfClass.includes(day.liturgicalClass) &&
    !rule.excludedOn.some((matcher) => matchesOn(day, date, matcher))
  );
}

/** The Mass a votive is said by on `date`: the one of its part of the year, where it changes. */
export function massIdOn({ mass }: Pick<Votive, "mass">, date: Date): string | undefined {
  if (mass === undefined || typeof mass === "string") return mass;
  const year = date.getFullYear();
  const advent = calculateAdvent(year);
  const easter = calculateEaster(year);
  return mass.find(
    ({ start, end }) =>
      daysBetween(getDate(start, advent, easter, year), date) >= 0 &&
      daysBetween(date, getDate(end, advent, easter, year)) >= 0
  )?.id;
}

/** Whether `date` is the first of its weekday in the month. */
const isFirstOfMonth = (date: Date): boolean => date.getDate() <= 7;

/**
 * Why the votive is not said on the day kept on `date`, as one of
 * `liturgicalClass`; nothing where it may be. It is said on a day of a class
 * its own is said on, not among the days excluded for its class or for itself,
 * and not where a day of the first or second class honours the same (n. 317).
 *
 * As a votive of the third class, one the rubrics give the first of a weekday
 * each month is said on that day alone (n. 385).
 */
export function refusalOn(
  catalog: VotiveCatalog,
  votive: Votive,
  liturgicalClass: LiturgicalClass,
  day: WorkingDay,
  date: Date
): MassRefusal | undefined {
  // The same Mass, or on a greater day the same Person: the day's own is said,
  // and nothing is added of the votive.
  const same = honoursOf(day).some((one) => votive.honours.includes(one));
  // A Sunday is the Lord's too, but a congress or an indult has the first class
  // for its Sundays as well (nn. 328, 335, 339).
  const sundayOfTheFirst = day.type === "dominica" && liturgicalClass === 1;
  if (day.liturgicalClass <= 2 && same && !votive.solemnity && !sundayOfTheFirst) return "same-person";
  if (votive.mass !== undefined && day.proper?.id === massIdOn(votive, date)) return "same-person";

  if (!classAdmits(catalog.classes[liturgicalClass], day, date)) return "day";
  if (votive.excludedOn.some((matcher) => matchesOn(day, date, matcher))) return "day";

  const { occurence } = votive;
  if (liturgicalClass === 3 && typeof occurence === "object" && "monthly" in occurence) {
    const onItsDay = asList(occurence.monthly).some((each) => weekdays[each] === date.getDay());
    if (!onItsDay || !isFirstOfMonth(date)) return "day";
  }
  return undefined;
}

/** The votive as it is said on `date`, as one of `liturgicalClass`. */
export function votiveSaid(
  catalog: VotiveCatalog,
  votive: Votive,
  liturgicalClass: LiturgicalClass,
  date: Date
): SaidMass {
  const massId = massIdOn(votive, date);
  return {
    id: votive.id,
    liturgicalClass,
    color: votive.color,
    admits: votive.admits ?? catalog.admits[liturgicalClass],
    honours: votive.honours,
    votive: { category: votive.category },
    ...(massId !== undefined && {
      proper: { id: massId, ...(votive.local && { local: votive.local }) },
    }),
  };
}

/**
 * Whether the collect of a votive the day does not admit is added to the day's
 * own under a single conclusion: of one of the first or second class, impeded
 * by the day and not by being of the same Person (nn. 317, 318), but on the
 * days the rubrics leave it out on (nn. 330c, 343c), which for a wedding are
 * fewer (nn. 380, 381d).
 */
export function addsCollect(
  catalog: VotiveCatalog,
  votive: Votive,
  liturgicalClass: LiturgicalClass,
  day: WorkingDay,
  date: Date
): boolean {
  if (liturgicalClass > 2) return false;
  const leftOut = catalog.items[votive.id]?.collectExcludedOn ?? catalog.collectExcludedOn;
  return !leftOut.some((matcher) => matchesOn(day, date, matcher));
}

/** Add the collect of an impeded votive to the day (n. 318). */
export function addCollect(day: WorkingDay, said: SaidMass): void {
  (day.collects ??= []).push({
    id: said.id,
    type: "festum",
    liturgicalClass: said.liturgicalClass,
    naming: { template: said.id, count: 1, ...(said.title && { title: said.title }) },
    ...(said.proper && { proper: said.proper }),
  });
}

/**
 * Say the votive Masses asked for on the days of `year` that admit them. A
 * higher class goes first, and of one class the one asked for first: a day
 * takes one votive Mass, and none where a Mass was chosen for it. Of one of the
 * first or second class the day impedes, the collect is added to the day's.
 */
export function applyVotiveMasses(
  assets: Assets,
  calendar: WorkingCalendar,
  year: number,
  requests: readonly VotiveMassRequest[],
  properNames: readonly string[] = []
): void {
  if (requests.length === 0) return;
  const sources = votiveSources(assets, properNames);
  const { catalog } = sources;
  const rules = loadCommemorationRules(assets);

  const settled = requests
    .map((request, order) => ({ ...settle(request, sources, year), order }))
    .sort((a, b) => a.liturgicalClass - b.liturgicalClass || a.order - b.order);

  for (const { votive, liturgicalClass, dates } of settled) {
    for (const date of dates) {
      const day = calendar[date.getMonth() + 1]?.[date.getDate()];
      if (day === undefined || day.votive !== undefined || day.chosen !== undefined) continue;
      const refused = refusalOn(catalog, votive, liturgicalClass, day, date);
      if (refused === undefined) {
        sayInstead(day, votiveSaid(catalog, votive, liturgicalClass, date), rules);
      } else if (refused === "day" && addsCollect(catalog, votive, liturgicalClass, day, date)) {
        addCollect(day, votiveSaid(catalog, votive, liturgicalClass, date));
      }
    }
  }
}
