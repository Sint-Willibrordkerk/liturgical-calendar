import type { Assets } from "./assets";
import type { Calendar, LiturgicalDay, WorkingCalendar } from "./types";
import { eachDay } from "./utils";
import { parseCalendarData } from "./parseCalendarData";
import {
  loadTranslations,
  loadMassTitles,
  loadMartyrology,
  loadCommemorationRules,
} from "./loadAssets";
import { applyFerialMass } from "./ferias";
import { applyResumedSundays } from "./resumedSundays";
import { applyCommemorations } from "./commemorations";
import { applyPropers } from "./propers";
import { applyOrdo, type OrdoOptions } from "./ordo";
import { nameDays } from "./naming";
import { applyMartyrology } from "./martyrology";
import { NO_LANGUAGE, languageProblems, type Language } from "./language";
import { publish } from "./publish";
import { applyVotiveMasses, type VotiveMassRequest } from "./votive";
import {
  applyMassChoices,
  choose,
  dateOf,
  massSources,
  optionsOn,
  verdictOn,
  type DatedMassChoice,
  type MassChoice,
  type MassOptions,
  type MassSources,
  type MassVerdict,
} from "./masses";

/** Options that shape the calendar beyond the days themselves. */
export type Options = {
  year?: number;
  propers?: string[];
  languages?: Language[];
  /**
   * Give each day the Roman Martyrology printed under its date, in the
   * language passed in where it has one. It is read at Prime on the day
   * before, and runs to a few kilobytes a day, so it is left out unless asked
   * for.
   */
  martyrologium?: boolean;
  /**
   * Give each day the propers of its Office — the Breviary's texts of the day,
   * Hour by Hour — in the language passed in. They run to several kilobytes a
   * day, so they are left out unless asked for.
   */
  officium?: boolean;
  /**
   * Give each day the Ordo Missae — the fixed prayers of its Mass, as the day
   * says them, with its propers in their places — in the language passed in.
   * It runs to tens of kilobytes a day, so it is left out unless asked for.
   * `{ sollemnis: true }` gives it as a solemn Mass is celebrated, with deacon
   * and subdeacon; otherwise it is a low Mass.
   */
  ordo?: boolean | OrdoOptions;
  /**
   * The votive Masses said, none unless asked for: each a votive of the
   * catalogue or the id of a feast whose Mass is said, by its id alone, or
   * with the class it is said as and the dates it is said on. See
   * `VotiveMassRequest`. A votive is said only on a day its class admits; on
   * any other it is not said, and the day keeps its own Mass.
   */
  votiveMasses?: VotiveMassRequest[];
  /**
   * The Masses chosen for a date in place of the day's: any the rubrics let be
   * said on it. See `MassChoice`. One chosen for a day that does not admit it is
   * not said, and the day keeps its own Mass, as with a votive; `checkMass` says
   * why. A Mass chosen for a date goes before the `votiveMasses` of the year.
   */
  masses?: DatedMassChoice[];
};

/** Options for one day: those of the calendar, with the date for the year. */
export type DayOptions = Omit<Options, "year" | "masses"> & {
  /** The date: `"YYYY-MM-DD"`, or a `Date` read by the day it shows. */
  date: string | Date;
  /** The Mass chosen for the day in place of its own. */
  mass?: MassChoice;
};

/**
 * The generator of calendars from `assets`: the calendar, the local propers
 * and the days of the propers it is to read. The package's default export is
 * this for the assets it is published with; a test hands in its own.
 *
 * What it returns is the liturgical calendar of `year`, in the language given.
 *
 * The language is a package of its own —
 * `@sint-willibrordkerk/liturgical-calendar-la`, `…-nl` — imported and passed
 * in, so a caller carries only the languages they read. Omit it and the
 * calendar comes out with the days in place but no propers and no
 * translations.
 *
 * Several languages may be passed, as a list. The first is the language asked
 * for; the translations are its own. The rest say what it has no words for — a
 * text of the Mass, of the Office, a date of the Martyrology — the first that
 * has it first, and a `fallback` on the part names what they said, by their
 * codes. A Dutch calendar with Latin behind it is `[nl, la]`: the Dutch package
 * carries no Latin, the caller adds it.
 *
 * A language's stores must be keyed to the days among the assets: one
 * generated with other days is refused, since its texts would be missing or
 * another day's.
 */
export function calendarOf(assets: Assets) {
  return ({ year = new Date().getFullYear(), masses = [], ...options }: Options = {}): Calendar => {
    checkLanguages(assets, options.languages);
    const calendar = settle(assets, year, options.propers);
    applyMassChoices(assets, calendar, year, masses, options.propers);
    applyVotiveMasses(assets, calendar, year, options.votiveMasses ?? [], options.propers);
    return say(assets, calendar, year, options);
  };
}

/**
 * The generator of a single day from `assets`, as `calendarOf` gives it of a
 * year, with the Mass chosen for it. The propers of that day alone are read, so
 * the several Masses of one date may each be asked for.
 */
export function dayOf(assets: Assets) {
  return ({ date: asked, mass, ...options }: DayOptions): LiturgicalDay => {
    checkLanguages(assets, options.languages);
    const { date, day: settled, sources } = settledDay(assets, asked, options.propers);
    // Copied, since saying a Mass on it changes it.
    const day = structuredClone(settled);
    if (mass !== undefined) choose(mass, sources, day, date);
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const alone = { [month]: { [date.getDate()]: day } };
    applyVotiveMasses(assets, alone, year, options.votiveMasses ?? [], options.propers);
    return say(assets, alone, year, options)[month]![date.getDate()]!;
  };
}

/** What a question about the Masses of a date is asked with. */
export type MassQuestion = Pick<Options, "propers" | "languages"> & { date: string | Date };

/**
 * What may be said on a date, from `assets`: every Mass the rubrics let be
 * chosen in place of the day's own, titled in the languages given.
 */
export function massesOf(assets: Assets) {
  return ({ date: asked, propers = [], languages = [] }: MassQuestion): MassOptions => {
    const { date, day, sources } = settledDay(assets, asked, propers);
    return optionsOn(assets, sources, day, date, languages);
  };
}

/** Whether a Mass may be said on a date, from `assets`, and why not where it may not. */
export function massCheckOf(assets: Assets) {
  return ({
    date: asked,
    mass,
    propers = [],
  }: Omit<MassQuestion, "languages"> & { mass: MassChoice }): MassVerdict => {
    const { date, day, sources } = settledDay(assets, asked, propers);
    return verdictOn(mass, sources, day, date);
  };
}

/** A year settled, with what its choices are weighed against. */
type SettledYear = { asked: string; calendar: WorkingCalendar; sources: MassSources };

/**
 * The year last asked about, by the assets it was settled from. Whoever chooses
 * the Masses of a year asks about its dates one after another, and settling it
 * is nearly all the work of an answer. Its days are only ever read, or copied.
 */
const lastAsked = new WeakMap<Assets, SettledYear>();

function settledDay(assets: Assets, askedDate: string | Date, propers: string[] = []) {
  const date = dateOf(askedDate);
  const asked = JSON.stringify([date.getFullYear(), propers]);
  let year = lastAsked.get(assets);
  if (year?.asked !== asked) {
    year = {
      asked,
      calendar: settle(assets, date.getFullYear(), propers),
      sources: massSources(assets, propers),
    };
    lastAsked.set(assets, year);
  }
  return {
    date,
    day: year.calendar[date.getMonth() + 1]![date.getDate()]!,
    sources: year.sources,
  };
}

function checkLanguages(assets: Assets, languages: Language[] = []): void {
  const mismatched = languageProblems(languages, assets.dataVersion);
  if (mismatched.length > 0) throw new Error(mismatched.join("\n"));
}

/**
 * The days of a year, which are the same in every language: which is kept and
 * which commemorated, and where the Mass of each is filed. The Masses asked for
 * in place of the days' own are said on them once they are settled: such a Mass
 * takes a day as it is kept, and of its commemorations what the Mass admits.
 */
function settle(assets: Assets, year: number, propers: string[] = []): WorkingCalendar {
  const calendar = parseCalendarData(assets, year, propers);
  applyResumedSundays(calendar, year);
  applyFerialMass(calendar, year);
  // Of the days given way, those commemorated, by the calendar's rules. After
  // the ferias: a feria takes the Mass of the Sunday as such, which a feast
  // kept on it may exclude from its commemorations.
  applyCommemorations(calendar, year, loadCommemorationRules(assets));
  return calendar;
}

/** What the languages say of the days settled, and the days as they are published. */
function say(
  assets: Assets,
  calendar: WorkingCalendar,
  year: number,
  { languages = [], martyrologium, officium, ordo }: Options
): Calendar {
  const translations = loadTranslations(languages);
  applyPropers(assets, calendar, year, languages, { officium: officium === true });
  if (ordo) applyOrdo(assets, calendar, year, languages, ordo === true ? {} : ordo);
  if (martyrologium) {
    const asked = (languages[0] ?? NO_LANGUAGE).code;
    applyMartyrology(calendar, year, martyrologySources(languages), asked);
  }
  const codes = languages.map(({ code }) => code);
  nameDays(calendar, year, translations, loadMassTitles(languages), codes);

  // The days as they are published: without what they were settled with.
  const published: Calendar = {};
  eachDay(year, ({ month, day }) => {
    const settled = calendar[month]?.[day];
    if (settled !== undefined) (published[month] ??= {})[day] = publish(settled);
  });
  return published;
}

/**
 * The languages that print a Martyrology, each once, in the order asked for,
 * with the translations that name its dates.
 */
function martyrologySources(languages: Language[]) {
  return languages
    .filter((each, i, all) => all.findIndex((other) => other.code === each.code) === i)
    .flatMap((each) => {
      const martyrology = loadMartyrology(each);
      return martyrology
        ? [{ code: each.code, martyrology, translations: loadTranslations([each]) }]
        : [];
    });
}
