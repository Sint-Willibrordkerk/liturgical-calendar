/**
 * The Masses chosen for a date, from all the rubrics let a priest choose from.
 *
 * On most days the rubrics leave a choice. A day of the third class may give
 * way to another feast of its rank it impedes; one of the fourth to a saint it
 * commemorates, or one the Martyrology names (n. 302). A votive Mass may be
 * said on the days its class admits (n. 325), the external solemnity of a feast
 * likewise (n. 356), and a Mass of the dead by rules of its own (nn. 402-423).
 * The calendar says the Mass of the day unless another is chosen; whoever
 * chooses — the priest, the parish — names the Mass and the date.
 *
 * `judge` is the one place a choice is weighed: what it lets pass is said, and
 * what `massesOn` offers is what it lets pass.
 *
 * Some conditions the calendar cannot know, and leaves to whoever chooses: that
 * the church has another Mass where one is owed to the Office (nn. 304, 326,
 * 393), that the bishop has consented (nn. 366, 371), that the Mass is low
 * (n. 323), that a saint is in the Martyrology that day (n. 302c), that the
 * Mass is applied for the dead it is said for (nn. 411, 421).
 */
import type { Assets } from "./assets";
import type {
  Color,
  CommemorationRules,
  CommonMass,
  DeadCatalog,
  LiturgicalClass,
  MassKind,
  VotiveCategory,
  WorkingCalendar,
  WorkingDay,
} from "./types";
import type { Language } from "./language";
import {
  filedTitle,
  hasMass,
  loadCommemorationRules,
  loadCommons,
  loadDeadCatalog,
  loadTranslations,
} from "./loadAssets";
import { honoursOf } from "./commemorations";
import { isPaschaltide } from "./massPropers";
import { nameDay } from "./naming";
import { sayInstead, type SaidMass } from "./sayMass";
import {
  CERTAIN_PLACES,
  addCollect,
  addsCollect,
  classAdmits,
  isGiven,
  refusalOn,
  votiveOf,
  votiveSaid,
  votiveSources,
  type MassRefusal,
  type Votive,
  type VotiveSources,
} from "./votive";
import { calculateEaster, daysBetween } from "./utils";

/** A Mass chosen in place of the day's. */
export type MassChoice = {
  /** What it is: see `MassKind`. */
  kind: MassKind;
  /**
   * The Mass, by its id: one of the day's own, a feast's, a votive's of the
   * catalogue, a Mass of the dead's. Absent for a saint without a Mass of his
   * own, for whom one of the commons is said: then `formulary` names it, and
   * `saint` whom it is said of.
   */
  id?: string;
  /**
   * The class it is said as (n. 325), for a votive: the first of its classes the
   * day admits it as where absent.
   */
  liturgicalClass?: LiturgicalClass;
  /**
   * The Mass its texts are taken from, where the rubrics leave that open: one
   * of the commons for a saint without a Mass, or whose Mass the calendar does
   * not hold (nn. 305b, 315), one of the
   * Masses "for certain places" in place of a common (n. 305a), the first Mass
   * of All Souls for a priest who has died (n. 394).
   */
  formulary?: string;
  /** The saint a common is said of, by language code. */
  saint?: {
    /**
     * What the Mass is called, "H. Blasius, bisschop en martelaar", of a saint
     * without an `id`.
     */
    title?: Record<string, string>;
    /** What the common's `N.` is said as, in the form its prayers take: "Blásii". */
    name?: Record<string, string>;
  };
  /** The color it is said in, where the rubrics leave that open (nn. 131, 323). */
  color?: Color;
};

/** A Mass chosen for a date: `"YYYY-MM-DD"`, or a `Date` read by the day it shows. */
export type DatedMassChoice = MassChoice & { date: string | Date };

/** What comes of a choice: said, or not, with why. */
type Judgement =
  | { said: SaidMass }
  /** Of a votive the day impedes, `collect` is the Mass whose collect is added (n. 318). */
  | { refused: MassRefusal; collect?: SaidMass };

/** What the choices of a year are weighed against. */
export type MassSources = VotiveSources & {
  dead: DeadCatalog;
  commons: Record<string, CommonMass>;
  rules: CommemorationRules;
};

export function massSources(assets: Assets, properNames: readonly string[] = []): MassSources {
  return {
    ...votiveSources(assets, properNames),
    dead: loadDeadCatalog(assets),
    commons: loadCommons(assets),
    rules: loadCommemorationRules(assets),
  };
}

const ALL_SOULS = "in-commemoratione-omnium-fidelium-defunctorum-11-02";

/** The days with several Masses, of which the calendar says one: Christmas and All Souls (n. 403). */
const MASSES_OF_THE_DAY: Record<string, string[]> = {
  "in-die-nativitatis-domini": [
    "in-nativitate-domini-in-nocte",
    "in-nativitate-domini-in-aurora",
    "in-die-nativitatis-domini",
  ],
  [ALL_SOULS]: [
    "in-commemoratione-omnium-fidelium-defunctorum-ad-primam-missam",
    "in-commemoratione-omnium-fidelium-defunctorum-ad-secundam-missam",
    "in-commemoratione-omnium-fidelium-defunctorum-ad-tertiam-missam",
  ],
};

/**
 * The feasts an external solemnity is not offered of: Christmas, and those that
 * only ever fall on a Sunday.
 */
const WITHOUT_SOLEMNITY = new Set([
  ...MASSES_OF_THE_DAY["in-die-nativitatis-domini"]!,
  "dominica-resurrectionis",
  "dominica-pentecostes",
  "festum-sanctissimae-trinitatis",
  "in-festo-domini-nostri-jesu-christi-regis-10-du",
]);

/** What a day of the third or fourth class admits beside it (n. 111d). */
const FESTIVE_ADMITS = { count: 2 };

/** The colors the day's own Mass may wear, its own first. */
function colorsOfDay(day: WorkingDay): Color[] {
  if (day.alternativeColor !== undefined) return [day.color, day.alternativeColor];
  // Violet on All Souls, while the Blessed Sacrament is exposed (nn. 130d, 351b).
  if (day.id === ALL_SOULS) return [day.color, "violet"];
  return [day.color];
}

/** The colors that belong to their own Masses alone (n. 323). */
const RESERVED: ReadonlySet<Color> = new Set(["violet", "black"]);

/**
 * The colors a votive may be said in: its own, and at a low Mass of the fourth
 * class that of the day, but violet and black neither given nor taken (n. 323).
 */
function colorsOfVotive(own: Color, liturgicalClass: LiturgicalClass, day: WorkingDay): Color[] {
  const ofTheDay =
    liturgicalClass === 4 && day.color !== own && !RESERVED.has(own) && !RESERVED.has(day.color);
  return ofTheDay ? [own, day.color] : [own];
}

/** The commons that may be said on `date`: those of paschaltide in it, their others out of it. */
function commonsOn(sources: MassSources, date: Date): CommonMass[] {
  const paschaltide = isPaschaltide(date, calculateEaster(date.getFullYear()));
  return Object.values(sources.commons).filter(
    (common) => common.paschaltide === undefined || common.paschaltide === paschaltide
  );
}

/** Whether a Mass "for certain places" may be said for the saint in place of a common (n. 305a). */
function isOfSaint(sources: MassSources, formulary: string, honours: string[]): boolean {
  return (
    sources.catalog.certainPlaces[formulary] !== undefined &&
    honoursOf({ id: formulary, type: "festum" }).some((one) => honours.includes(one))
  );
}

/** The Mass said, in the color chosen for it; or that it may not wear it. */
function inColor(said: SaidMass, color: Color | undefined, colors: Color[]): Judgement {
  if (color === undefined) return { said };
  return colors.includes(color) ? { said: { ...said, color } } : { refused: "color" };
}

/**
 * The commons that may be said of a saint whose Mass the calendar does not hold,
 * in his color: for most of them the Missal itself names a common.
 */
function commonsFor(said: SaidMass, sources: MassSources, date: Date): CommonMass[] {
  const { id, local } = said.proper ?? {};
  const feast = sources.feasts.get(said.id);
  const category = feast?.category ?? "saints";
  if (id === undefined || category !== "saints" || hasMass(sources.assets, id, local)) return [];
  // A votive of the catalogue has a Mass of its own, held or not (nn. 311, 316).
  if (sources.catalog.items[said.id] !== undefined) return [];
  return commonsOn(sources, date).filter(({ colors }) => colors.includes(said.color));
}

/** The Mass said by a formulary chosen for it; or that it may not be. */
function byFormulary(
  said: SaidMass,
  { formulary, saint }: MassChoice,
  sources: MassSources,
  date: Date
): SaidMass | undefined {
  if (formulary === undefined || formulary === said.proper?.id) return said;
  if (isOfSaint(sources, formulary, said.honours)) {
    return { ...said, proper: { id: formulary, local: CERTAIN_PLACES } };
  }
  if (!commonsFor(said, sources, date).some(({ id }) => id === formulary)) return undefined;
  return { ...said, proper: { id: formulary, ...(saint?.name && { name: saint.name }) } };
}

/** A saint without a Mass of his own, by the common chosen for him. */
function saintOf(
  choice: MassChoice,
  sources: MassSources,
  date: Date
): (Pick<SaidMass, "id" | "color" | "title" | "proper"> & { colors: Color[] }) | undefined {
  const common = commonsOn(sources, date).find(({ id }) => id === choice.formulary);
  if (common === undefined) return undefined;
  const { title, name } = choice.saint ?? {};
  return {
    id: common.id,
    color: common.colors[0]!,
    colors: common.colors,
    ...(title && { title }),
    proper: { id: common.id, ...(name && { name }) },
  };
}

function judgeOfDay(choice: MassChoice, day: WorkingDay): Judgement {
  const masses = MASSES_OF_THE_DAY[day.id ?? ""] ?? [];
  const mass = choice.id ?? day.id;
  if (mass !== day.id && !masses.includes(mass ?? "")) return { refused: "unknown" };
  // The day's own commemorations and its Office are its own whichever is said.
  const said: SaidMass = {
    id: mass ?? "",
    liturgicalClass: day.liturgicalClass,
    color: day.color,
    admits: {},
    honours: [],
    ...(mass !== undefined && { proper: { id: mass } }),
  };
  return inColor(said, choice.color, colorsOfDay(day));
}

/**
 * A festive Mass (nn. 302, 303): of a feast of the third class on the day of
 * another of the third class that impedes it; and on a day of the fourth class,
 * of a feast the day commemorates or a saint the Martyrology names.
 */
function judgeFestive(
  choice: MassChoice,
  sources: MassSources,
  day: WorkingDay,
  date: Date
): Judgement {
  const onFourth = day.liturgicalClass === 4;
  if (choice.id === undefined) {
    if (!onFourth) return { refused: "day" };
    const saint = saintOf(choice, sources, date);
    if (saint === undefined) return { refused: "formulary" };
    const { colors, ...said } = saint;
    return inColor(
      { ...said, liturgicalClass: 4, admits: FESTIVE_ADMITS, honours: [], type: "festum" },
      choice.color,
      colors
    );
  }

  const of = day.commemorations.find((each) => each.id === choice.id && each.type === "festum");
  const feast = sources.feasts.get(choice.id);
  if (of === undefined && feast === undefined) return { refused: "unknown" };
  if (!onFourth && !isFestive(choice.id, day)) return { refused: "day" };

  const said: SaidMass = {
    id: choice.id,
    // A saint of the Martyrology is kept as a day of the fourth class is, whose
    // place he takes: without the Creed his feast may have (n. 476d).
    liturgicalClass: of?.liturgicalClass ?? 4,
    color: of?.ownColor ?? feast?.color ?? "white",
    admits: FESTIVE_ADMITS,
    honours: of === undefined ? feast!.honours : honoursOf(of),
    type: "festum",
    proper: of?.proper ?? { id: choice.id, ...(feast?.local && { local: feast.local }) },
    ...(of && { of }),
  };
  const byIt = byFormulary(said, choice, sources, date);
  return byIt === undefined ? { refused: "formulary" } : inColor(byIt, choice.color, [said.color]);
}

/** Whether a feast is one the day commemorates and gives its Mass up to (nn. 302, 303). */
function isFestive(id: string | undefined, day: WorkingDay): boolean {
  if (id === undefined || day.liturgicalClass < 3) return false;
  return day.commemorations.some(
    (each) =>
      each.id === id &&
      each.type === "festum" &&
      (day.liturgicalClass === 4 || (day.type === "festum" && each.liturgicalClass === 3))
  );
}

/** A votive Mass of a saint without a Mass of his own (nn. 311, 315). */
function votiveOfSaint(
  choice: MassChoice,
  sources: MassSources,
  date: Date
): { votive: Votive; saint: NonNullable<ReturnType<typeof saintOf>> } | undefined {
  const saint = saintOf(choice, sources, date);
  if (saint === undefined) return undefined;
  const votive: Votive = {
    id: saint.id,
    category: "saints",
    rubric: "311",
    classes: [4, 2, 1],
    color: saint.color,
    honours: [],
    mass: saint.id,
    excludedOn: [],
  };
  return { votive, saint };
}

function judgeVotive(
  choice: MassChoice,
  sources: MassSources,
  day: WorkingDay,
  date: Date
): Judgement {
  const ofSaint = choice.id === undefined ? votiveOfSaint(choice, sources, date) : undefined;
  if (choice.id === undefined && ofSaint === undefined) return { refused: "formulary" };
  const votive = ofSaint?.votive ?? votiveOf(choice.id!, sources);
  if (typeof votive === "string") return { refused: votive };
  // The Mass of a saint commemorated that day is festive, not votive (n. 306).
  if (isFestive(choice.id, day)) return { refused: "festive" };
  // An external solemnity the rubrics grant by right is of one Sunday (n. 358);
  // on another day it is one asked for, as any feast's is (n. 356).
  if (votive.solemnity && !isGiven(votive, date)) return { refused: "day" };
  return judgeSaid(choice, votive, ofSaint?.saint, sources, day, date);
}

/** A votive known, weighed against the day: its class, the day, its texts and its color. */
function judgeSaid(
  choice: MassChoice,
  votive: Votive,
  saint: ReturnType<typeof saintOf>,
  sources: MassSources,
  day: WorkingDay,
  date: Date
): Judgement {
  const { catalog } = sources;
  const liturgicalClass =
    choice.liturgicalClass ??
    votive.classes.find((each) => refusalOn(catalog, votive, each, day, date) === undefined) ??
    votive.classes[0]!;
  if (!votive.classes.includes(liturgicalClass)) return { refused: "class" };

  const plain = votiveSaid(catalog, votive, liturgicalClass, date);
  const said =
    saint === undefined
      ? byFormulary(plain, choice, sources, date)
      : { ...plain, proper: saint.proper, ...(saint.title && { title: saint.title }) };
  if (said === undefined) return { refused: "formulary" };

  const refused = refusalOn(catalog, votive, liturgicalClass, day, date);
  if (refused !== undefined) {
    const collect = refused === "day" && addsCollect(catalog, votive, liturgicalClass, day, date);
    return { refused, ...(collect && { collect: said }) };
  }
  const own = saint?.colors ?? [votive.color];
  return inColor(said, choice.color, [
    ...own,
    ...colorsOfVotive(own[0]!, liturgicalClass, day).slice(1),
  ]);
}

/**
 * The external solemnity of a feast (nn. 356-361): its Mass as a votive of the
 * second class, for the good of the faithful, on a Sunday or another day than
 * the feast's own. It is granted to a feast, whatever it is of, so the
 * mysteries may be, which are never votive otherwise.
 */
function judgeSolemnity(
  choice: MassChoice,
  sources: MassSources,
  day: WorkingDay,
  date: Date
): Judgement {
  const feast = sources.feasts.get(choice.id ?? "");
  if (feast === undefined) return { refused: "unknown" };
  if (day.id === feast.id) return { refused: "day" };
  const votive: Votive = {
    id: feast.id,
    category: feast.category,
    rubric: "356",
    classes: [2],
    color: feast.color,
    honours: feast.honours,
    mass: feast.id,
    ...(feast.local && { local: feast.local }),
    excludedOn: [],
    solemnity: true,
  };
  return judgeSaid(choice, votive, undefined, sources, day, date);
}

/** Whether `date` is within eight days of All Souls, that day the first (n. 422). */
function inOctaveOfAllSouls(date: Date): boolean {
  const second = new Date(date.getFullYear(), 10, 2);
  // On a Sunday it gives way, and is kept on the Monday (n. 16b).
  const kept = second.getDay() === 0 ? new Date(date.getFullYear(), 10, 3) : second;
  const after = daysBetween(kept, date);
  return after >= 0 && after < 8;
}

/** A Mass of the dead (nn. 390-423), All Souls' own aside. */
function judgeDead(
  choice: MassChoice,
  { dead }: MassSources,
  day: WorkingDay,
  date: Date
): Judgement {
  const mass = dead.items[choice.id ?? ""];
  if (mass === undefined) return { refused: "unknown" };
  const { liturgicalClass } = mass;
  if ((choice.liturgicalClass ?? liturgicalClass) !== liturgicalClass) return { refused: "class" };
  if (!classAdmits(dead.classes[liturgicalClass], day, date)) return { refused: "day" };
  if (mass.octaveOfAllSouls && !inOctaveOfAllSouls(date)) return { refused: "day" };
  const masses = (day.id === ALL_SOULS ? mass.massesOnAllSouls : undefined) ?? mass.masses;
  const formulary = choice.formulary ?? masses[0]!;
  if (!masses.includes(formulary)) return { refused: "formulary" };
  return inColor(
    {
      id: mass.id,
      liturgicalClass,
      color: "black",
      admits: { count: 0 }, // 391
      honours: [],
      defunctorum: true,
      proper: { id: formulary },
    },
    choice.color,
    ["black"]
  );
}

/** Weigh a choice against the day kept on `date`: the Mass it says, or why it says none. */
export function judge(
  choice: MassChoice,
  sources: MassSources,
  day: WorkingDay,
  date: Date
): Judgement {
  switch (choice.kind) {
    case "day":
      return judgeOfDay(choice, day);
    case "festive":
      return judgeFestive(choice, sources, day, date);
    case "votive":
      return judgeVotive(choice, sources, day, date);
    case "solemnity":
      return judgeSolemnity(choice, sources, day, date);
    case "dead":
      return judgeDead(choice, sources, day, date);
  }
}

/** Say one of the day's own Masses, or its own in the color chosen: the day stays as it is. */
function sayOfDay(day: WorkingDay, said: SaidMass): void {
  if (day.color === "black") day.defunctorum = true;
  day.color = said.color;
  delete day.alternativeColor;
  if (said.id === (day.id ?? "")) return;
  day.officiumOf = day.officiumOf ?? day.proper;
  day.proper = said.proper;
  day.id = said.id;
  day.naming = { template: said.id, count: 1 };
}

/**
 * Say the Mass chosen on the day, where the rubrics let it be said. Where they
 * do not, the day keeps its own Mass, and takes the collect of a votive it
 * impedes that is owed one (n. 318).
 */
export function choose(
  choice: MassChoice,
  sources: MassSources,
  day: WorkingDay,
  date: Date
): void {
  const judged = judge(choice, sources, day, date);
  if ("refused" in judged) {
    if (judged.collect !== undefined) addCollect(day, judged.collect);
    return;
  }
  if (choice.kind === "day") sayOfDay(day, judged.said);
  else sayInstead(day, judged.said, sources.rules);
  day.chosen = choice.kind;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The date a choice is for, as a day of the calendar. */
export function dateOf(date: string | Date): Date {
  if (date instanceof Date) return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const [, year, month, day] = (ISO_DATE.exec(date) ?? []).map(Number);
  const read = new Date(year!, month! - 1, day!);
  if (read.getDate() !== day) throw new Error(`"${date}" is not a date: give "YYYY-MM-DD" or a Date.`);
  return read;
}

/** Say the Masses chosen for the dates of `year`; of two said on one date, the first. */
export function applyMassChoices(
  assets: Assets,
  calendar: WorkingCalendar,
  year: number,
  choices: readonly DatedMassChoice[],
  properNames: readonly string[] = []
): void {
  const ofYear = choices
    .map((choice) => ({ choice, date: dateOf(choice.date) }))
    .filter(({ date }) => date.getFullYear() === year);
  if (ofYear.length === 0) return;
  const sources = massSources(assets, properNames);
  for (const { choice, date } of ofYear) {
    const day = calendar[date.getMonth() + 1]?.[date.getDate()];
    if (day === undefined || day.chosen !== undefined) continue;
    choose(choice, sources, day, date);
  }
}

// --- What may be chosen --------------------------------------------------------

/** A Mass whose texts may be said, and whether the calendar has them. */
export type FormularyOption = { id: string; title?: string; texts: boolean };

/** A Mass that may be chosen on a day. */
export type MassOption = {
  kind: MassKind;
  id: string;
  /** What it is called in the first language asked for that names it. */
  title?: string;
  /** The rubric that lets it be said, by its number in the Rubricae generales. */
  rubric: string;
  /** What a votive is of (n. 307). */
  category?: VotiveCategory;
  /** The classes it may be said as that day, the one it is said as unless asked first. */
  liturgicalClasses: LiturgicalClass[];
  /** The colors it may be said in as the first of them, its own first. */
  colors: Color[];
  /** The Masses it may be said by, the one it is said by unless asked first. */
  formularies: FormularyOption[];
};

/** A Mass of the commons that may be said on a day, for a saint without his own. */
export type CommonOption = FormularyOption & { colors: Color[] };

/** All that may be said on a day. */
export type MassOptions = {
  masses: MassOption[];
  /** The Masses of the commons, for a saint without a Mass of his own. */
  commons: CommonOption[];
  /** The kinds, and for a votive the classes, such a saint's Mass may be said as. */
  saint: { festive: boolean; votive: LiturgicalClass[] };
};

/** The same choice in each class it may be said as on the day. */
function classesOf(
  choice: MassChoice,
  classes: readonly LiturgicalClass[],
  sources: MassSources,
  day: WorkingDay,
  date: Date
): LiturgicalClass[] {
  return classes.filter(
    (liturgicalClass) => "said" in judge({ ...choice, liturgicalClass }, sources, day, date)
  );
}

/** Every Mass the rubrics let be chosen on the day kept on `date`. */
export function optionsOn(
  assets: Assets,
  sources: MassSources,
  day: WorkingDay,
  date: Date,
  languages: Language[]
): MassOptions {
  const { catalog, dead, feasts } = sources;
  const translations = loadTranslations(languages);
  const titleOf = (id: string, local?: string): string | undefined =>
    nameDay(id, 1, date, translations) ?? filedTitle(assets, id, local);

  const formulary = (id: string, local?: string): FormularyOption => {
    const title = titleOf(id, local);
    return { id, ...(title && { title }), texts: hasMass(assets, id, local) };
  };
  /** An option where the choice is said, in the classes given that it may be said as. */
  const option = (
    choice: MassChoice & { id: string },
    about: Pick<MassOption, "rubric" | "category"> & {
      classes: readonly LiturgicalClass[];
      colors?: (liturgicalClass: LiturgicalClass) => Color[];
      formularies?: FormularyOption[];
    }
  ): MassOption[] => {
    const liturgicalClasses =
      choice.kind === "votive"
        ? classesOf(choice, about.classes, sources, day, date)
        : "said" in judge(choice, sources, day, date)
          ? [...about.classes]
          : [];
    const [first] = liturgicalClasses;
    if (first === undefined) return [];
    const judged = judge(
      choice.kind === "votive" ? { ...choice, liturgicalClass: first } : choice,
      sources,
      day,
      date
    );
    if (!("said" in judged)) return [];
    const { said } = judged;
    const own = said.proper?.id;
    const elsewhere = Object.keys(catalog.certainPlaces)
      .filter((id) => id !== own && isOfSaint(sources, id, said.honours))
      .map((id) => formulary(id, CERTAIN_PLACES));
    const title =
      titleOf(choice.id, said.proper?.local) ??
      (own === undefined ? undefined : titleOf(own, said.proper?.local));
    return [
      {
        kind: choice.kind,
        id: choice.id,
        ...(title && { title }),
        rubric: about.rubric,
        ...(about.category && { category: about.category }),
        liturgicalClasses,
        colors: about.colors?.(first) ?? [said.color],
        formularies: about.formularies ?? [
          ...(own === undefined ? [] : [formulary(own, said.proper?.local)]),
          ...elsewhere,
          ...commonsFor(said, sources, date).map(({ id }) => formulary(id)),
        ],
      },
    ];
  };

  const ofDay = (MASSES_OF_THE_DAY[day.id ?? ""] ?? (day.id === undefined ? [] : [day.id])).flatMap(
    (id) => {
      const read = id === day.id && day.proper !== undefined ? day.proper : { id };
      return option(
        { kind: "day", id },
        {
          rubric: "270",
          classes: [day.liturgicalClass],
          colors: () => colorsOfDay(day),
          formularies: [formulary(read.id, read.local)],
        }
      );
    }
  );

  const festive = day.commemorations.flatMap((each) =>
    each.id === undefined
      ? []
      : option(
          { kind: "festive", id: each.id },
          {
            rubric: day.liturgicalClass === 3 ? "302a" : "302b",
            classes: [each.liturgicalClass],
          }
        )
  );

  // A feast the catalogue names a votive of is offered once, under its name there.
  const named = new Set(
    Object.values(catalog.items).flatMap(({ id, mass, classes }) =>
      typeof mass === "string" && classes.includes(4) ? [id, mass] : [id]
    )
  );
  const ofFeasts = [...feasts.keys()].filter((id) => !named.has(id));
  const votives = [...Object.keys(catalog.items), ...ofFeasts].flatMap((id) => {
    const votive = votiveOf(id, sources);
    if (typeof votive === "string") return [];
    return option(
      { kind: "votive", id },
      {
        rubric: votive.rubric,
        category: votive.category,
        classes: votive.classes,
        colors: (liturgicalClass) => colorsOfVotive(votive.color, liturgicalClass, day),
      }
    );
  });

  const solemnities = [...feasts.values()]
    .filter(
      ({ id, liturgicalClass }) =>
        liturgicalClass !== undefined && liturgicalClass <= 2 && !WITHOUT_SOLEMNITY.has(id)
    )
    .flatMap(({ id, category }) =>
      option({ kind: "solemnity", id }, { rubric: "356", category, classes: [2] })
    );

  const ofTheDead = Object.values(dead.items).flatMap((mass) => {
    const masses = (day.id === ALL_SOULS ? mass.massesOnAllSouls : undefined) ?? mass.masses;
    return option(
      { kind: "dead", id: mass.id },
      {
        rubric: mass.rubric,
        classes: [mass.liturgicalClass],
        formularies: masses.map((id) => formulary(id)),
      }
    );
  });

  const commons = commonsOn(sources, date).map(({ id, colors }) => ({ ...formulary(id), colors }));
  const anySaint: MassChoice = { kind: "votive", ...(commons[0] && { formulary: commons[0].id }) };
  return {
    masses: [...ofDay, ...festive, ...votives, ...solemnities, ...ofTheDead],
    commons,
    saint: {
      festive: "said" in judge({ ...anySaint, kind: "festive" }, sources, day, date),
      votive: classesOf(anySaint, [4, 2, 1], sources, day, date),
    },
  };
}

/** Whether a choice may be said on a day, and why not where it may not. */
export type MassVerdict =
  | { allowed: true }
  | {
      allowed: false;
      reason: MassRefusal;
      /** Whether its collect is added to the Mass of the day (n. 318). */
      collectAdded: boolean;
    };

export function verdictOn(
  choice: MassChoice,
  sources: MassSources,
  day: WorkingDay,
  date: Date
): MassVerdict {
  const judged = judge(choice, sources, day, date);
  if ("said" in judged) return { allowed: true };
  return { allowed: false, reason: judged.refused, collectAdded: judged.collect !== undefined };
}
