import { bundledAssets } from "./bundledAssets";
import { calendarOf, dayOf, massCheckOf, massesOf } from "./generate";

export { type Language } from "./language";
export type { DayOptions, MassQuestion, Options } from "./generate";
export type {
  CommonOption,
  DatedMassChoice,
  FormularyOption,
  MassChoice,
  MassOption,
  MassOptions,
  MassVerdict,
} from "./masses";
export type { OrdoOptions } from "./ordo";
export type { MassRefusal, VotiveDate, VotiveMassRequest } from "./votive";
export type {
  Calendar,
  Color,
  Commemoration,
  Fallback,
  LiturgicalDay,
  MassKind,
  Martyrologium,
  Officium,
  OrdoLinea,
  OrdoMissae,
  OrdoPars,
  OrdoPersona,
  OrdoSegmentum,
  Season,
} from "./types";

/**
 * The liturgical calendar of a year, from the calendar and the days this
 * package is published with: `generateCalendar({ year, languages: [nl, la] })`.
 * See `calendarOf` for what it takes and gives.
 */
export default calendarOf(bundledAssets);

/**
 * One day of the calendar, with the Mass chosen for it in place of its own:
 * `generateDay({ date: "2026-12-12", mass: { kind: "dead", id:
 * "missa-in-anniversario-defunctorum" }, languages: [nl, la] })`.
 */
export const generateDay = dayOf(bundledAssets);

/**
 * Every Mass the rubrics let be chosen on a date, for whoever chooses one:
 * `massesOn({ date: "2026-12-12", propers: ["fsspx"], languages: [nl] })`.
 */
export const massesOn = massesOf(bundledAssets);

/**
 * Whether a Mass may be said on a date, and why not where it may not:
 * `checkMass({ date: "2026-12-13", mass: { kind: "votive", id:
 * "pro-sponso-et-sponsa" } })`.
 */
export const checkMass = massCheckOf(bundledAssets);
