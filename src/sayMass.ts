/**
 * Saying a Mass in the place of the day's own.
 *
 * A votive Mass, a festive Mass of a saint commemorated, a Mass of the dead:
 * each is said outside the order of the Office (nn. 302, 306, 390), so the day
 * keeps its Office and gives up its Mass. What the day was is commemorated as
 * any day given way is, by the same rules (nn. 106-114), under what the Mass
 * said admits.
 */
import type {
  Admits,
  Color,
  CommemorationRules,
  DayType,
  LiturgicalClass,
  ProperReference,
  VotiveCategory,
  WorkingCommemoration,
  WorkingDay,
} from "./types";
import { commemorationsOf } from "./commemorations";

/** A Mass as it is said in the day's place. */
export type SaidMass = {
  id: string;
  liturgicalClass: LiturgicalClass;
  color: Color;
  /** What it admits beside it: no commemoration at all in a Mass of the dead (n. 391). */
  admits: Admits;
  /** Whom it honours, and so whom it does not commemorate (nn. 112, 317). */
  honours: string[];
  /** Where its texts are read from; absent where the sources hold none. */
  proper?: ProperReference;
  /** Its name, where the languages are not to be asked for the name of its id. */
  title?: Record<string, string>;
  /** The type of day it is of, where it is a feast's: the day's own otherwise. */
  type?: DayType;
  votive?: { category: VotiveCategory };
  defunctorum?: true;
  /** The commemoration it takes the Mass of, which is then not commemorated. */
  of?: WorkingCommemoration;
};

/** The day as it gives way: what it is, without what belonged to its Mass or its date. */
function givenWay(day: WorkingDay): WorkingCommemoration {
  const {
    commemorations: _commemorations,
    collects: _collects,
    officium: _officium,
    officiumOf: _officiumOf,
    season: _season,
    color: ownColor,
    alternativeColor: _alternativeColor,
    seasonName: _seasonName,
    colorName: _colorName,
    alternativeColorName: _alternativeColorName,
    martyrologium: _martyrologium,
    ordo: _ordo,
    ...given
  } = day;
  return { ...given, ownColor };
}

/** Say the Mass on the day: in its Mass's place, the day's Office kept. */
export function sayInstead(day: WorkingDay, said: SaidMass, rules: CommemorationRules): void {
  const others = [givenWay(day), ...day.commemorations].filter((each) => each !== said.of);
  const commemorations = commemorationsOf(
    {
      id: said.id,
      type: said.type ?? "festum",
      liturgicalClass: said.liturgicalClass,
      honours: said.honours,
      admits: said.admits,
    },
    others,
    rules
  );
  const office = day.proper !== undefined && !day.proper.borrowed ? day.proper : undefined;

  day.id = said.id;
  delete day.title;
  if (said.type !== undefined) day.type = said.type;
  day.liturgicalClass = said.liturgicalClass;
  // Said in its own color (n. 323); the rose of Gaudete or Laetare belonged to
  // the Sunday's Mass, not to this one.
  day.color = said.color;
  delete day.alternativeColor;
  day.commemorations = commemorations;
  day.honours = said.honours;
  day.naming = { template: said.id, count: 1, ...(said.title && { title: said.title }) };
  if (said.votive === undefined) delete day.votive;
  else day.votive = said.votive;
  if (said.defunctorum) day.defunctorum = true;
  else delete day.defunctorum;
  if (said.proper === undefined) delete day.proper;
  else day.proper = { ...said.proper, borrowed: true };
  if (office === undefined) delete day.officiumOf;
  else day.officiumOf = office;
}
