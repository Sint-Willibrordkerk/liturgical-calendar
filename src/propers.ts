/**
 * The propers of the days, read in the languages asked for.
 *
 * The days are settled first, the same in every language, and each holds
 * where its Mass is filed, among the assets. This is the one place they are
 * read from there:
 * the Mass of each day and of each of its commemorations, and the Office of
 * the celebration kept.
 */
import type { WorkingCalendar, ProperReference, RawMassProper } from "./types";
import type { Assets } from "./assets";
import { NO_LANGUAGE, type Language } from "./language";
import { DEFAULT_RUBRICS, loadMassPropersById, loadOfficiumById, titleWithoutMass } from "./loadAssets";
import { nameSaint } from "./massPropers";
import { calculateEaster, eachDay } from "./utils";

/**
 * Read the propers of every day of `year` in `languages`: the first is the
 * language asked for, the rest say what it has no words for. The Office is
 * read only when asked for, and only of the celebration: a commemoration is a
 * collect added to the Mass, and a borrowed Mass brings no Office with it.
 */
export function applyPropers(
  assets: Assets,
  calendar: WorkingCalendar,
  year: number,
  languages: Language[],
  { officium = false }: { officium?: boolean } = {}
): void {
  const [language = NO_LANGUAGE, ...fallbacks] = languages;
  const easter = calculateEaster(year);

  const massOf = (proper: ProperReference | undefined, date: Date) => {
    if (proper === undefined) return undefined;
    const rubrics =
      proper.variant === undefined ? undefined : new Set([...DEFAULT_RUBRICS, proper.variant]);
    const mass = loadMassPropersById(
      assets,
      proper.id,
      language,
      rubrics,
      { date: proper.season ?? date, easter },
      proper.local,
      fallbacks
    );
    return mass && withPreface(withName(mass, proper.name, language.code), proper.prefatio);
  };

  eachDay(year, ({ date, month, day }) => {
    const entry = calendar[month]?.[day];
    if (entry === undefined) return;
    const { proper } = entry;

    entry.mass = massOf(proper, date);
    // The Office of the day, wherever its Mass is from: a votive Mass leaves
    // the day its own (n. 306), a borrowed one brings none.
    const office = entry.officiumOf ?? (proper !== undefined && !proper.borrowed ? proper : undefined);
    if (officium && office !== undefined) {
      entry.officium = loadOfficiumById(
        assets,
        office.id,
        language,
        undefined,
        office.local,
        fallbacks
      );
    }
    const others = [...entry.commemorations, ...(entry.collects ?? [])];
    for (const each of others) each.mass = massOf(each.proper, date);
    if (languages.length === 0) return;
    for (const each of [entry, ...others]) {
      const title = each.naming && titleWithoutMass(assets, each.naming.template);
      if (title !== undefined) each.filedTitle = title;
    }
  });
}

/**
 * A common's Mass with the saint's name where it leaves one open, each text in
 * the name of the language it is said in: a text a fallback supplies takes that
 * language's own form of it. A language the name was not given in keeps the `N.`.
 */
function withName(
  mass: RawMassProper,
  names: ProperReference["name"],
  asked: string
): RawMassProper {
  if (names === undefined) return mass;
  return Object.fromEntries(
    Object.entries(mass).map(([key, value]) => {
      const name = names[mass.fallback?.[key] ?? asked];
      return [key, name === undefined ? value : nameSaint({ name, [key]: value })[key]];
    })
  ) as RawMassProper;
}

/**
 * The Mass with the Preface the day says in its place. Copied rather than set
 * in place, since a Mass may be shared.
 */
function withPreface(
  mass: RawMassProper,
  prefatio: ProperReference["prefatio"]
): RawMassProper {
  if (prefatio === undefined) return mass;
  if (!prefatio.always && mass.prefatio === undefined) return mass;
  return { ...mass, prefatio: prefatio.name };
}
