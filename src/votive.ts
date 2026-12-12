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
 * The day's Office is still said, and what the day was is commemorated where
 * the rubrics keep it (nn. 317, 330b, 343b, 386b, 389b).
 */
import type { Assets } from "./assets";
import type {
  Admits,
  Color,
  DateString,
  LiturgicalClass,
  RelativeDate,
  VotiveCatalog,
  VotiveCategory,
  VotiveMass,
  VotiveMatcher,
  VotiveOccurence,
  Weekday,
  WorkingCalendar,
  WorkingCommemoration,
  WorkingDay,
} from "./types";
import { weekdays } from "./constants";
import { matches } from "./commemorations";
import { getDates } from "./parseCalendarData";
import { hasDay, loadCalendar, loadPropers, loadVotiveCatalog } from "./loadAssets";
import { asList, calculateAdvent, calculateEaster, eachDay, getDate } from "./utils";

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

/** A votive Mass as it is to be said: what it is, as what class, and when. */
type Settled = {
  id: string;
  category: VotiveCategory;
  liturgicalClass: LiturgicalClass;
  color: Color;
  mass?: { id: string; local?: string };
  excludedOn: VotiveMatcher[];
  dates: Date[];
};

/** The classes a feast's Mass may be said as: the fourth (n. 388), or on an occasion. */
const FEAST_CLASSES: LiturgicalClass[] = [4, 2, 1];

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
    if ("monthly" in occurence) return weekdaysOf(occurence.monthly, "monthly", year);
    if ("weekly" in occurence) return weekdaysOf(occurence.weekly, "weekly", year);
  }
  return asList(occurence).flatMap((each) => getDates(each, advent, easter, year));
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

/** The votive asked for, settled against the catalogue and the calendar: an error where it cannot be said. */
function settle(
  request: VotiveMassRequest,
  catalog: VotiveCatalog,
  feastOf: (id: string) => { color: Color; local?: string } | undefined,
  year: number
): Settled {
  const asked = typeof request === "string" ? { id: request } : request;
  const advent = calculateAdvent(year);
  const easter = calculateEaster(year);
  const known: VotiveMass | undefined = catalog.items[asked.id];
  const feast = known === undefined ? feastOf(asked.id) : undefined;
  if (known === undefined && feast === undefined) {
    throw new Error(
      `"${asked.id}" is no votive Mass of the catalogue, nor a day whose Mass may be said as one.`
    );
  }

  const classes = known?.classes ?? FEAST_CLASSES;
  const liturgicalClass = asked.liturgicalClass ?? classes[0]!;
  if (!classes.includes(liturgicalClass)) {
    throw new Error(
      `The votive "${asked.id}" is not said as a votive of class ${liturgicalClass}: ` +
        `it is said as one of class ${classes.join(", ")}.`
    );
  }

  let dates: Date[];
  if (asked.dates !== undefined) {
    dates = asked.dates.flatMap((date) => datesOf(date, year, advent, easter));
  } else {
    let occurence = known?.occurence;
    if (asked.weekday !== undefined) {
      if (occurence === undefined || !(typeof occurence === "object" && ("monthly" in occurence || "weekly" in occurence))) {
        throw new Error(`The votive "${asked.id}" is not said on a weekday: give it dates instead.`);
      }
      occurence = "monthly" in occurence ? { monthly: asked.weekday } : { weekly: asked.weekday };
    }
    if (occurence === undefined) {
      throw new Error(
        `The rubrics give the votive "${asked.id}" no day: give the dates it is said on.`
      );
    }
    dates = occurring(occurence, year, advent, easter);
  }

  const massId = known === undefined ? asked.id : known.mass;
  return {
    id: asked.id,
    category: known?.category ?? "saints",
    liturgicalClass,
    color: known?.color ?? feast!.color,
    ...(massId !== undefined && { mass: { id: massId, ...(feast?.local && { local: feast.local }) } }),
    excludedOn: known?.excludedOn ?? [],
    dates,
  };
}

/** Whether the day on `date` is of the kind the matcher names, its weekday included. */
function matchesOn(day: WorkingDay, date: Date, matcher: VotiveMatcher): boolean {
  const { weekday, ...rest } = matcher;
  if (weekday !== undefined && !asList(weekday).some((each) => weekdays[each] === date.getDay())) {
    return false;
  }
  return matches(day, rest);
}

/**
 * Whether the votive may be said on the day kept on `date`: a day of a class
 * its own class is said on, not among the days excluded for its class or for
 * itself, and not a day already saying the same Mass (n. 317).
 */
function admits(catalog: VotiveCatalog, votive: Settled, day: WorkingDay, date: Date): boolean {
  const rule = catalog.classes[votive.liturgicalClass];
  if (!rule.onDaysOfClass.includes(day.liturgicalClass)) return false;
  if ([...rule.excludedOn, ...votive.excludedOn].some((matcher) => matchesOn(day, date, matcher))) {
    return false;
  }
  return votive.mass === undefined || day.proper?.id !== votive.mass.id;
}

/**
 * The commemorations said at the votive. A day of the first or second class it
 * is said on is commemorated (n. 330c, 343a); one of the third or fourth is not
 * (n. 317). Then those the day had, as many and of the kind the votive admits.
 */
function commemorationsAt(day: WorkingDay, admitted: Admits): WorkingCommemoration[] {
  const {
    commemorations,
    officium: _officium,
    season: _season,
    color: _color,
    alternativeColor: _alternativeColor,
    seasonName: _seasonName,
    colorName: _colorName,
    alternativeColorName: _alternativeColorName,
    martyrologium: _martyrologium,
    ordo: _ordo,
    ...displaced
  } = day;
  const kept =
    day.liturgicalClass <= 2 && day.commemorated !== "never" ? [displaced, ...commemorations] : commemorations;
  const ofKind = kept.filter(
    (each) => admitted.of === undefined || admitted.of.some((matcher) => matches(each, matcher))
  );
  return admitted.count === undefined ? ofKind : ofKind.slice(0, admitted.count);
}

/** Say the votive on the day: its Mass in the day's place, the day's Office kept. */
function sayOn(catalog: VotiveCatalog, votive: Settled, day: WorkingDay): void {
  const commemorations = commemorationsAt(day, catalog.admits[votive.liturgicalClass]);
  const office = day.proper !== undefined && !day.proper.borrowed ? day.proper : undefined;

  day.id = votive.id;
  delete day.title;
  day.liturgicalClass = votive.liturgicalClass;
  // The votive is said in its own color (n. 323); the rose of Gaudete or
  // Laetare belonged to the Sunday's Mass, not to this one.
  day.color = votive.color;
  delete day.alternativeColor;
  day.commemorations = commemorations;
  day.naming = { template: votive.id, count: 1 };
  day.votive = { category: votive.category };
  if (votive.mass === undefined) delete day.proper;
  else day.proper = { ...votive.mass, borrowed: true };
  if (office === undefined) delete day.officiumOf;
  else day.officiumOf = office;
}

/**
 * Say the votive Masses asked for on the days of `year` that admit them. A
 * higher class goes first, and of one class the one asked for first: a day
 * takes one votive Mass.
 */
export function applyVotiveMasses(
  assets: Assets,
  calendar: WorkingCalendar,
  year: number,
  requests: readonly VotiveMassRequest[],
  properNames: readonly string[] = []
): void {
  if (requests.length === 0) return;
  const catalog = loadVotiveCatalog(assets);
  const { days } = loadCalendar(assets, properNames.map((name) => loadPropers(assets, name)));

  const feastOf = (id: string) => {
    const day = days.find((each) => each.id === id);
    if (day !== undefined) {
      return {
        color: (day.color as Color | undefined) ?? "white",
        ...(day.localCalendar && { local: day.localCalendar }),
      };
    }
    return hasDay(assets, id) ? { color: "white" as const } : undefined;
  };

  const votives = requests
    .map((request) => settle(request, catalog, feastOf, year))
    .map((votive, order) => ({ votive, order }))
    .sort((a, b) => a.votive.liturgicalClass - b.votive.liturgicalClass || a.order - b.order)
    .map(({ votive }) => votive);

  for (const votive of votives) {
    for (const date of votive.dates) {
      const day = calendar[date.getMonth() + 1]?.[date.getDate()];
      if (day === undefined || day.votive !== undefined) continue;
      if (!admits(catalog, votive, day, date)) continue;
      sayOn(catalog, votive, day);
    }
  }
}
