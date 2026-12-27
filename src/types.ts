import { weekdays, namedDates, colors, seasons, dayTypes, liturgicalClasses } from "./constants";

export type Digit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
/** A type of day (n. 6): `dominica`, `feria`, `vigilia`, `festum` or `octava`. */
export type DayType = (typeof dayTypes)[number];
/** A class of day (n. 8), the first to the fourth. */
export type LiturgicalClass = (typeof liturgicalClasses)[number];

export type DateString = `${0 | 1 | 2 | 3}${Digit}-${0 | 1}${Digit}`;
export type NamedDate = (typeof namedDates)[number];
export type RelativeDate = {
  date: NamedDate;
  difference: number;
};
export type LiturgicalDate = DateString | NamedDate | RelativeDate;

/** A color of the vestments: `white`, `red`, `green`, `violet`, `rose` or `black`. */
export type Color = (typeof colors)[number];
/** A season of the year, as the rubrics name it: `adventus`, `paschatis`, … */
export type Season = (typeof seasons)[number];


export type Weekday = keyof typeof weekdays;
export type OccurenceType = Weekday | `!${Weekday}`;

export type Occurence =
  | OccurenceType
  | RelativeDate
  | {
      type?: OccurenceType;
      start?: LiturgicalDate;
      end?: LiturgicalDate;
      date?: LiturgicalDate;
      default?: LiturgicalDate;
    };

/** An antiphon or verse: a reference and its text. */
export type RawVerse = { ref?: string; text?: string };

/**
 * A reading. A biblical one carries `verses`, one per verse; anything else
 * carries `text`. A reading the pipeline could not structure carries its lines.
 */
export type RawReading =
  | { ref?: string; verses: string[] }
  | { ref?: string; text: string }
  | string[];

/**
 * Which fields of the object that holds it are said in a language other than
 * the one asked for, each by the code of the language it is said in:
 * `{ oratio: "la" }`. It appears only where something is: an object said wholly
 * in the language asked for carries none.
 *
 * Several languages may be passed, the first being the one asked for; the rest
 * say what it has no words for.
 */
export type Fallback = Record<string, string>;

export type RawMassProper = {
  /**
   * What the Mass is called: the formal designation, from the source's
   * officium, unless the language calls the Mass otherwise than its day.
   */
  title?: string;
  /** The short name of the celebration. */
  name?: string;
  /** The sections said in another language than the one asked for. */
  fallback?: Fallback;
  prefatio?: string;
  /**
   * The lines of the day's rule that shape the Ordinary of its Mass —
   * `gloria`, `non-credo`, `benedicamus-domino` … — as the sources give them.
   * Read to settle the day's `ordo`, and not published.
   */
  regula?: string[];
  introitus?: { antiphon?: RawVerse; verse?: RawVerse };
  oratio?: { text?: string; closure?: string };
  lectio?: RawReading;
  graduale?: { antiphon?: RawVerse; verse?: RawVerse };
  /** The Alleluia sung after the Gradual. */
  alleluia?: RawVerse;
  /**
   * The extended Alleluia that replaces the Gradual in paschaltide — the source
   * calls it a `gradualep`, but it is an Alleluia, and so a list of verses.
   */
  alleluiap?: { verses: RawVerse[] };
  /** A tract is a series of verses, not an antiphon and a verse. */
  tractus?: { verses: RawVerse[] };
  evangelium?: RawReading;
  "ultima-evangelium"?: RawReading;
  offertorium?: RawVerse;
  secreta?: { text?: string; closure?: string };
  communio?: RawVerse;
  postcommunio?: { text?: string; closure?: string };
};

/**
 * Where a day's Mass is read from, and how: the same in every language. The
 * days are settled from these alone, and the propers read through them after.
 */
export type ProperReference = {
  /** The id the propers are filed under: the day's own, or another's it borrows. */
  id: string;
  /** The local calendar searched before the general ones. */
  local?: string;
  /** The date whose season decides what is sung; the day's own where absent. */
  season?: Date;
  /** A variant of the file read beside the rubric in force. */
  variant?: string;
  /**
   * The Preface said in place of the Mass's own: always, or only where the
   * Mass names one.
   */
  prefatio?: { name: string; always: boolean };
  /** Borrowed from another day: the Mass is said, but not that day's Office. */
  borrowed?: true;
  /** What a common's open `N.` is said as: the saint's name, by language code. */
  name?: Record<string, string>;
};

/**
 * A celebration as it is published: what it is, what it is called, and its
 * Mass. A day kept is one, and so is each day commemorated with it.
 */
export type Commemoration = {
  /**
   * What the day is, the same in every language: a slug such as
   * `dominica-i-adventus`, to compare and to look up by. Absent on a feria
   * the calendar names nothing for.
   */
  id?: string;
  /**
   * What the day is called in the language: its name there, or, where the
   * language has none, the title of its Mass. Absent where nothing names it;
   * the id still says which day it is. A language may call the day and its
   * Mass apart: the Saturday of Our Lady is "Onze Lieve Vrouw op zaterdag",
   * its Mass "Onze Lieve Vrouw op zaterdag in de Advent".
   */
  title?: string;
  type: DayType;
  liturgicalClass: LiturgicalClass;
  /** The Mass, in the language. Absent where the language says nothing of it. */
  mass?: RawMassProper;
};


/**
 * Who says a line of the Ordo: the versicle and its response, the priest, the
 * server, the deacon, or all present.
 */
export type OrdoPersona = "V" | "R" | "S" | "M" | "D" | "O";

/**
 * A line of the Ordo: what the priest does (`rubrica`), a heading within a
 * part (`titulus`), the words of consecration (`verba`), or what is said
 * (`text`), by whom where the sources say so. A text may carry a rubric in
 * parentheses — *(Percutit sibi pectus)* — to be set apart as the rubrics are.
 * `✠` marks the sign of the cross.
 */
export type OrdoLinea =
  | { rubrica: string }
  | { titulus: string }
  | { verba: string }
  | { text: string; persona?: OrdoPersona };

/**
 * A segment of a part: lines of the Ordo, or the place of the day's proper of
 * the section named — `introitus`, `oratio`, `lectio`, `graduale` (with the
 * Alleluia, the tract or the sequence the day sings), `evangelium`,
 * `offertorium`, `secreta`, `communio`, `postcommunio` or
 * `ultima-evangelium` — which is in `mass`. Lines said in a fallback language
 * name it in `fallback`. Every language gives the same segments in the same
 * order, so two can be set side by side.
 */
export type OrdoSegmentum =
  | { lineae: OrdoLinea[]; fallback?: Fallback }
  | { proprium: string };

/** A part of the Mass — Incipit, Kyrie, Canon … — with its heading in the language. */
export type OrdoPars = {
  titulus?: string;
  segmenta: OrdoSegmentum[];
  fallback?: Fallback;
};

/**
 * The Ordo Missae of a day: the fixed prayers of its Mass, in order, as the
 * day says them — with or without Gloria and Credo, with its Preface and the
 * Communicantes of its season, the dismissal it takes, a Requiem's changes —
 * and where its propers go.
 */
export type OrdoMissae = OrdoPars[];

/** A day of the calendar as it is published. */
export type LiturgicalDay = Commemoration & {
  /**
   * The propers of the Office, Hour by Hour. Present only when asked for, and
   * only where the language says something of the day's Office. A
   * commemoration carries none.
   */
  officium?: Officium;
  /**
   * The Ordo Missae of the day's Mass, its propers in their places. Present
   * only when asked for, and only on a day with a Mass said by the Ordo: Good
   * Friday and the Easter Vigil are rites of their own.
   */
  ordo?: OrdoMissae;
  /**
   * True where the Mass said is a votive Mass, asked for in the options: the
   * id, title, class, color and Mass are then the votive's, and the type that
   * of the day it is said on, whose Office is still said.
   */
  votive?: boolean;
  /**
   * Set where the Mass said was chosen for the date, in the options' `masses`:
   * the kind of Mass it is. The id, title, class, color and Mass are then the
   * chosen Mass's, whose day keeps its Office.
   */
  chosen?: MassKind;
  /** The days commemorated with the day kept. Absent where there are none. */
  commemorations?: Commemoration[];
  /**
   * The votive Masses the day impedes, whose collect is added to the collect of
   * the day under a single conclusion (nn. 318, 380), before the
   * commemorations. Absent where there are none.
   */
  collects?: Commemoration[];
  /** The season the day falls in. */
  season: Season;
  /**
   * The color of the Mass said. A commemoration carries none: it is a collect
   * added to the day's Mass, not a Mass of its own.
   */
  color: Color;
  /**
   * A color that may be worn in place of `color`: rose on Gaudete and Laetare
   * Sunday. Absent on every other day.
   */
  alternativeColor?: Color;
  /**
   * The season, the color and the alternative color as the language names
   * them — "Advent", "paars". Present only where a language supplies them; the
   * identifiers above are what to compare against.
   */
  seasonName?: string;
  colorName?: string;
  alternativeColorName?: string;
  /**
   * The Martyrology printed under the day's date — read at Prime on the day
   * before it. Present only when asked for, and only in a language that has a
   * Martyrology.
   */
  martyrologium?: Martyrologium;
};

/** An antiphon. Its `*` marks where the choir takes up the intonation. */
export type Antiphona = { text: string };

/** A versicle and its response. */
export type Versus = { versus: string; responsum: string };

/**
 * What stands where a versicle is said. Usually the versicle; during the Easter
 * octave an antiphon (*Hæc dies*) takes its place. Tell them apart by `text`.
 */
export type VersusVelAntiphona = Versus | Antiphona;

/**
 * The antiphons of an Hour's psalms, in order. An antiphon names the psalm it
 * is said with; an entry with a psalm and no text is said under the antiphon
 * before it. At Matins a nocturn's versicle may stand among them.
 */
export type Psalmodia = {
  antiphonae: ({ text?: string; psalmus?: string } | Versus)[];
};

/** A hymn: its stanzas, and the doxology that closes it. */
export type Hymnus = { strophae: string[][]; doxologia?: string[] };

/** A chapter, or the short lesson of Prime. */
export type Capitulum = { ref?: string; text: string };

/**
 * A responsory: the response, its versicle, the part of the response repeated
 * after the versicle, and what is repeated after the *Glória Patri*, where it
 * is said. In the Office of the Dead the *Réquiem* stands in the *Glória Patri*'s
 * place, and `gloria` follows it.
 */
export type Responsorium = {
  responsum: string;
  versus: string;
  repetitio?: string;
  gloria?: string;
};

/** A homily: its author and its text, and the Gospel it expounds. */
export type Homilia = { ref?: string; text: string; evangelium: RawReading };

/** A lesson of Matins, numbered as it is read, with the responsory after it. */
export type LectioMatutini = {
  numerus: number;
  lectio: RawReading | Homilia;
  responsorium?: Responsorium;
  fallback?: Fallback;
};

export type Nocturnus = {
  versus?: Versus;
  lectiones: LectioMatutini[];
  fallback?: Fallback;
};

/** A small Hour: Terce, Sext or None. */
export type HoraMinor = {
  capitulum?: Capitulum;
  responsorium?: Responsorium;
  versus?: VersusVelAntiphona;
  fallback?: Fallback;
};

export type Vesperae = {
  psalmodia?: Psalmodia;
  capitulum?: Capitulum;
  hymnus?: Hymnus;
  versus?: VersusVelAntiphona;
  magnificat?: Antiphona;
  fallback?: Fallback;
};

/**
 * The propers of the Office of a day: what it says at each Hour of its own, or
 * takes from its common. An Hour, or a part of one, the day says nothing of is
 * absent, and is said from the psalter. First Vespers are said on the evening
 * before.
 */
export type Officium = {
  primaeVesperae?: Vesperae;
  matutinum?: {
    invitatorium?: Antiphona;
    hymnus?: Hymnus;
    psalmodia?: Psalmodia;
    nocturni?: Nocturnus[];
    /** The saint's legend in one lesson, read as the last on a lesser day. */
    legenda?: RawReading;
    fallback?: Fallback;
  };
  laudes?: {
    psalmodia?: Psalmodia;
    capitulum?: Capitulum;
    hymnus?: Hymnus;
    versus?: VersusVelAntiphona;
    benedictus?: Antiphona;
    fallback?: Fallback;
  };
  prima?: { lectioBrevis?: Capitulum; fallback?: Fallback };
  tertia?: HoraMinor;
  sexta?: HoraMinor;
  nona?: HoraMinor;
  vesperae?: Vesperae;
  /** The collect, said at every Hour after Prime, and at Mass. */
  oratio?: { text?: string; closure?: string };
  /** The collect, where it is said in another language than the one asked for. */
  fallback?: Fallback;
};

/**
 * A day's reading of the Roman Martyrology, in the order it is read: the date
 * and the moon, the announcement of a movable day, the entries, the
 * conclusion.
 */
export type Martyrologium = {
  /** The date in the Roman reckoning: "Duodécimo Kaléndas Februárii". */
  titulus: string;
  /** The age of the moon, 1–30, as the Martyrology's tables reckon it. */
  luna?: number;
  /** The age of the moon as the language says it: "Luna secúnda". */
  lunaName?: string;
  /** The announcement of the movable day it is, read before the entries. */
  mobile?: string[];
  /** The entries — the elogia of the saints — in the order they are read. */
  elogia: string[];
  /** The versicle that closes every reading, and its response. */
  conclusio?: { versus: string; responsum: string };
  /** The parts said in another language than the one asked for. */
  fallback?: Fallback;
};

/** The calendar of a year as it is published: its days by month and day. */
export type Calendar = Record<
  number,
  Record<number, LiturgicalDay | undefined> | undefined
>;

/**
 * A celebration while the days are being settled: what is published of it,
 * and what settles it — how it is commemorated, what it admits, where its Mass
 * is filed. None of the latter is published: `publish` builds the published
 * day from this one, field by field.
 */
export type WorkingCommemoration = Omit<Commemoration, "type" | "liturgicalClass"> & {
  // The calendar's own days all have one, checked as it loads; the stages
  // ask for no more than they read.
  type?: DayType;
  liturgicalClass: LiturgicalClass;
  /** How the day is commemorated when it gives way (nn. 107-108). */
  commemorated?: Commemorated;
  /** What the day admits when it is kept (n. 111). */
  admits?: Admits;
  /** The days it is left out on, not commemorated (n. 33). */
  omittedOn?: Matcher[];
  /** Whom it honours, where it says so (n. 112). */
  honours?: string[];
  /** Whether it is of the season (nn. 112c, 113). */
  ofTheSeason?: boolean;
  /** The slot of the calendar it fills, for a local proper's day. */
  slot?: string;
  /**
   * The color its own Mass wears, kept on a day given way: a commemoration
   * wears none, but its Mass may be chosen in place of the day's (n. 302b).
   */
  ownColor?: Color;
  /** Where the Mass is read from. */
  proper?: ProperReference;
  /**
   * The id as the calendar writes it, `$count` and `$day` still to fill, and
   * the count to fill them with: named in the language once the Mass is read.
   */
  naming?: {
    template: string;
    count: number;
    /** What it is called, by language code, where that was given with it. */
    title?: Record<string, string>;
  };
  /** The Latin title of a saint whose own Mass the assets do not hold, though they name him. */
  filedTitle?: string;
  /** Set on the day kept alone, where its Office is asked for. */
  officium?: Officium;
  /**
   * Where the day's Office is read from when it is not where its Mass is: a
   * votive Mass is said outside the order of the Office (n. 306), which stays
   * that of the day.
   */
  officiumOf?: ProperReference;
  /** Set where the Mass said is a votive Mass, with what it is of. */
  votive?: { category: VotiveCategory };
  /** Set where the Mass said was chosen for the date, with what kind it is. */
  chosen?: MassKind;
  /** Set where the Mass is a Mass of the dead, whatever color it wears. */
  defunctorum?: true;
};

/** A day of the calendar while it is being settled. */
export type WorkingDay = WorkingCommemoration &
  Omit<LiturgicalDay, keyof Commemoration | "commemorations" | "collects" | "votive" | "chosen"> & {
    commemorations: WorkingCommemoration[];
    /** The impeded votives whose collect is added (n. 318). */
    collects?: WorkingCommemoration[];
  };

/** The calendar of a year while its days are being settled. */
export type WorkingCalendar = Record<
  number,
  Record<number, WorkingDay | undefined> | undefined
>;

/**
 * A day of a `calendar` map: its id, or the id with the color its Mass wears
 * where that is not the default.
 */
export type CalendarEntry = string | { id: string; color?: string; honours?: string[] };

/** Days by the date they fall on. */
export type CalendarMap = Partial<Record<DateString, CalendarEntry[] | CalendarEntry>>;

/** How a day is commemorated when it gives way (nn. 107-108, 26). */
export type Commemorated = "privileged" | "ordinary" | "never";

/**
 * A kind of day, by its own fields: a day matches when every field named
 * matches it, a list matching any of its values. As written, so its values
 * are checked only once the calendar is merged.
 */
export type Matcher = {
  /** The day's id, as it is once its count and weekday are filled in. */
  id?: string | string[];
  type?: string | string[];
  class?: number | number[];
  commemorated?: string | string[];
  "of-the-season"?: boolean;
  /** The slot of the calendar a local proper's day fills. */
  slot?: string | string[];
};

/** What a day admits when it is kept (n. 111). */
export type Admits = {
  /** The most commemorations it admits; absent, any number. */
  count?: number;
  /** The kinds of commemoration it admits; absent, any. */
  of?: Matcher[];
  /** A privileged commemoration is said before, and so in place of, the others. */
  "privileged-first"?: boolean;
};

/** The rules of the commemorations that hold for every day alike (nn. 112-113). */
export type CommemorationRules = {
  /** `honours`: days honouring someone in common; a pair: days matching it. */
  excludes: ("honours" | [Matcher, Matcher])[];
  /** Commemorations matching an earlier entry first; `precedence` for the rest. */
  order: (Matcher | "precedence")[];
};

/**
 * A calendar or a proper as written. Its values are any of their kind until
 * the propers are merged into the calendar and checked against its lists.
 */
export type CalendarData = {
  "valid-types"?: string[];
  "valid-liturgical-classes"?: number[];
  "valid-commemorated"?: string[];
  "valid-colors"?: string[];

  commemorations?: CommemorationRules;

  /** The day's id, a slug; `$count`, `$day` and `$feria` filled in by date. */
  id?: string;
  type?: string;
  "liturgical-class"?: number;
  color?: string;

  commemorated?: string;
  admits?: Admits;
  "omitted-on"?: Matcher[];
  honours?: string[];
  "of-the-season"?: boolean;

  occurence?: Occurence;

  calendar?: CalendarMap;
  slot?: string;

  /**
   * The local calendar a proper's day is read from, set as the day is put in
   * its slot, from the proper's path. Never written in the YAML.
   */
  "local-calendar"?: string;

  /**
   * The slot a proper's day fills, set as it is put there. Never written in the
   * YAML, where a proper's days are written under the slot.
   */
  "filled-slot"?: string;

  items?: CalendarData[];
};

/** A day of the calendar with what its groups say of it, its values as written. */
export type CalendarDay = {
  id?: string;
  type: string;
  liturgicalClass: number;
  commemorated?: string;
  admits?: Admits;
  omittedOn?: Matcher[];
  honours?: string[];
  ofTheSeason?: boolean;
  color?: string;
  occurence: Occurence;
  /** The local calendar a proper's day is read from before the general ones. */
  localCalendar?: string;
  /** The slot a proper's day fills. */
  slot?: string;
};

/** The calendar with its propers inserted, as a list of checked days. */
export type LoadedCalendar = CalendarData & { days: CalendarDay[] };

// Votive Masses

/** What a votive Mass is of (n. 307). */
export type VotiveCategory =
  | "mysteries-of-the-lord"
  | "blessed-virgin-mary"
  | "angels"
  | "saints"
  | "ad-diversa";

/**
 * A kind of day a votive Mass may not be said on: by the day's own fields, as
 * the calendar matches a day, or by the weekday its date falls on.
 */
export type VotiveMatcher = Matcher & { weekday?: Weekday | Weekday[]; season?: Season | Season[] };

/**
 * The days the rubrics give a votive Mass: as the calendar writes a day's
 * occurence, or the first such weekday of each month, or every one.
 */
export type VotiveOccurence =
  | { monthly: Weekday | Weekday[] }
  | { weekly: Weekday }
  | Occurence
  | Occurence[];

/** One votive Mass of the catalogue, keyed by its id. */
export type VotiveMass = {
  id: string;
  category: VotiveCategory;
  rubric: string;
  /** The classes it may be said as (n. 325), the first unless another is asked for. */
  classes: LiturgicalClass[];
  /** The color it is said in (n. 323), worn in place of the day's own. */
  color: Color;
  /**
   * The id its propers are filed under, where the propers carry them; where the
   * Mass changes with the part of the year, each with the days it is said on.
   */
  mass?: string | MassOfPeriod[];
  /** Whom it honours (n. 317), where its category does not say. */
  honours?: string[];
  /** The external solemnity of a feast, which n. 317 does not forbid (n. 358). */
  solemnity?: true;
  /** What it admits beside it, where its class does not say. */
  admits?: Admits;
  /** The days the rubrics give it; absent, it is said on the dates asked for. */
  occurence?: VotiveOccurence;
  /** Days it may not be said on, beyond those its class may not. */
  excludedOn: VotiveMatcher[];
  /** The days its collect is not added on when impeded, where they are its own (n. 380). */
  collectExcludedOn?: VotiveMatcher[];
};

/** The days a class of votive Mass may be said on (nn. 328, 341, 384, 387). */
export type VotiveClassRule = {
  onDaysOfClass: LiturgicalClass[];
  excludedOn: VotiveMatcher[];
};

/** The votive Masses the rubrics name, and the rules of their classes. */
export type VotiveCatalog = {
  classes: Record<LiturgicalClass, VotiveClassRule>;
  /** What a votive of each class admits beside it (nn. 330b, 343b, 386b, 389b). */
  admits: Record<LiturgicalClass, Admits>;
  /** The days the collect of an impeded votive is not added on (nn. 330c, 343c). */
  collectExcludedOn: VotiveMatcher[];
  /** The feasts of Our Lady whose Mass is never votive (n. 309). */
  mysteriesOfOurLady: string[];
  /** The saints given a Mass "for certain places", with its color (n. 315). */
  certainPlaces: Record<string, Color>;
  items: Record<string, VotiveMass>;
};

/** A Mass said in one part of the year, from a date to a date. */
export type MassOfPeriod = { id: string; start: LiturgicalDate; end: LiturgicalDate };

// Masses of the dead

/** One Mass of the dead (nn. 402, 410, 415, 423), keyed by its id. */
export type DeadMass = {
  id: string;
  rubric: string;
  liturgicalClass: LiturgicalClass;
  /** The Masses it is said by, the first unless another is asked for. */
  masses: string[];
  /** The same on All Souls (n. 408). */
  massesOnAllSouls?: string[];
  /** Said only within eight days of All Souls, that day the first (n. 422). */
  octaveOfAllSouls?: true;
};

/** The Masses of the dead, and the rules of their classes. */
export type DeadCatalog = {
  classes: Record<LiturgicalClass, VotiveClassRule>;
  items: Record<string, DeadMass>;
};

// Commons

/** One Mass of the commons (n. 305b), keyed by its id. */
export type CommonMass = {
  id: string;
  /** The colors its saint's Mass may be said in, the first unless another is asked for. */
  colors: Color[];
  /** Whether it is that of paschaltide; absent, it is said the whole year. */
  paschaltide?: boolean;
};

// Chosen Masses

/**
 * What a Mass chosen for a date is.
 *
 * - `day`: a Mass of the day itself, where it has several or may wear another
 *   color: Christmas, All Souls, Gaudete and Laetare.
 * - `festive`: the Mass of a feast in the broader sense (n. 302): of a feast of
 *   the third class impeded by another, of a commemoration, or of a saint the
 *   Martyrology names that day.
 * - `votive`: a votive Mass (n. 306).
 * - `solemnity`: the external solemnity of a feast (n. 356).
 * - `dead`: a Mass of the dead outside All Souls (n. 390).
 */
export type MassKind = "day" | "festive" | "votive" | "solemnity" | "dead";
