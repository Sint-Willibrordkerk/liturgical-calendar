/**
 * The days as a language names them.
 *
 * The calendar gives each day an id, once, for every language: a slug such as
 * `dominica-$count-adventus`, its count and weekday filled in by date. What the
 * day is called is the language's to say, and is said once the days are
 * settled and their Masses read, since a day the language has no name for is
 * called by the title of its Mass.
 */
import type { WorkingCalendar, WorkingCommemoration, WorkingDay } from "./types";
import { ordinals, days, feriae } from "./ordinals";
import { eachDay } from "./utils";

type Translations = Record<string, string>;

/** A value spliced into a slug, kept lowercase and hyphenated so it stays one. */
function slugPart(value: string): string {
  return value.toLowerCase().replace(/\s+/g, "-");
}

/** The Latin words a template is filled with on `date`, as the `count`th of its days. */
function latinWords(count: number, date: Date) {
  return {
    count: ordinals[count as keyof typeof ordinals] || "",
    day: days[(date.getDay() + 1) as keyof typeof days] || "",
    feria: feriae[(date.getDay() + 1) as keyof typeof feriae] || "",
  };
}

/**
 * The id of the `count`th day of `template` on `date`: the template with its
 * count and weekday filled in, still a slug. `$day` gives the Roman numeral of
 * the weekday, `$feria` spells its ordinal out, as the propers are filed.
 */
export function idOf(template: string, count: number, date: Date): string {
  const words = latinWords(count, date);
  return template
    .replace("$count", slugPart(words.count))
    .replace("$day", slugPart(words.day))
    .replace("$feria", slugPart(words.feria));
}

/**
 * The counts a filed name may carry, by the word the slug spells them with:
 * the Roman numerals, and the ordinals the sources spell out for some days of
 * an octave (`die-quinta-infra-octavam-pentecostes`).
 */
const COUNTS = new Map<string, string>([
  ...Object.values(ordinals).map((numeral): [string, string] => [numeral.toLowerCase(), numeral]),
  ["secunda", "II"],
  ["tertia", "III"],
  ["quarta", "IV"],
  ["quinta", "V"],
  ["sexta", "VI"],
  ["septima", "VII"],
]);

/**
 * The name a day is filed under, without the Divinum Officium file a few ids
 * carry to tell two Masses apart: `dominica-iv-post-epiphaniam-epi4-0` is the
 * Fourth Sunday after Epiphany, wherever its Mass is filed.
 */
const withoutSource = (filed: string): string => filed.replace(/-[a-z]+\d+-\d+$/, "");

/**
 * The forms a language may name a filed day by, besides the name itself, each
 * with the count it stands for: the name with its count written `$count` —
 * `$feria-infra-hebdomadam-$count-in-quadragesima` for the ferias of Lent,
 * filed week by week, `die-$count-infra-octavam-nativitatis` for the days of
 * the octave — and the same without the file of its source.
 */
export function namedForms(filed: string): { key: string; numeral?: string }[] {
  const bare = withoutSource(filed);
  const forms = bare === filed ? [filed] : [filed, bare];
  return forms.flatMap((form) => {
    const parts = form.split("-");
    const counted = parts.flatMap((part, index) => {
      const numeral = COUNTS.get(part);
      if (numeral === undefined) return [];
      const key = parts.map((word, at) => (at === index ? "$count" : word)).join("-");
      return [{ key, numeral }];
    });
    return form === filed ? counted : [{ key: form }, ...counted];
  });
}

/**
 * What the language calls the `count`th day of `template` on `date`, or
 * nothing where it has no name for it.
 *
 * The language names the day itself — `dominica-i-adventus` — or names the
 * template, which is then filled in with its own numerals and weekdays:
 * `$count zondag na Pinksteren`. Failing both, it may name a form of the day's
 * name (`namedForms`). `$feria` exists only to file the propers, so it is
 * never shown: the day is called by its weekday like any other.
 */
export function nameDay(
  template: string,
  count: number,
  date: Date,
  translations: Translations = {}
): string | undefined {
  const words = latinWords(count, date);
  let own = translations[template];
  let numeral = words.count;
  if (own === undefined) {
    const id = idOf(template, count, date);
    if (translations[id] !== undefined) return translations[id];
    const form = namedForms(template).find(({ key }) => translations[key] !== undefined);
    if (form === undefined) return undefined;
    own = translations[form.key]!;
    numeral = form.numeral ?? numeral;
  }

  const ordinal = translations[numeral] || numeral;
  const day = translations[words.day] || words.day;
  // An ordinal opens a title as a capital, and within one is a word like any
  // other: "Tweede zondag na Pinksteren", "Maandag in de tweede week".
  const filled = own
    .replace(/(.)\$count/, (_, before: string) => before + ordinal.toLowerCase())
    .replace("$count", ordinal)
    .replace("$day", day)
    .replace("$feria", day);
  return translations[filled] || filled;
}

/**
 * Name a day or commemoration in the language: as the language calls it, or,
 * where it has no name for the day, by the title of the Mass said, so the
 * reader sees `Festum Sanctissimæ Trinitatis` rather than an id. A day with
 * neither has no title: its id still says which day it is. A saint whose Mass is
 * not held goes by the title of his file, said by a common or not. A Mass chosen for a
 * saint the calendar does not know is called what it was given as, in the first
 * of the languages that has it.
 *
 * The Mass keeps the Latin title of its source unless the language calls it
 * otherwise than its day. It is titled by the id it is filed under, so a day
 * that borrows it says it under the same title as the day it belongs to.
 */
function name(
  entry: WorkingCommemoration,
  date: Date,
  translations: Translations,
  massTitles: Translations,
  codes: readonly string[]
): void {
  const massTitle = entry.proper === undefined ? undefined : massTitles[entry.proper.id];
  // Copied rather than set in place, since a Mass may be shared.
  if (massTitle !== undefined && entry.mass !== undefined) entry.mass = { ...entry.mass, title: massTitle };

  if (entry.naming === undefined) return;
  const given = entry.naming.title;
  if (given !== undefined) {
    const code = [...codes, ...Object.keys(given)].find((each) => given[each] !== undefined);
    if (code !== undefined) entry.title = given[code];
    return;
  }
  const named = nameDay(entry.naming.template, entry.naming.count, date, translations);
  const title = named ?? entry.filedTitle ?? entry.mass?.title;
  if (title !== undefined) entry.title = title;
}

/**
 * Name every day of `year` and its commemorations in the language, and its
 * season and colors beside their identifiers, where the language names them.
 * `massTitles` holds the Masses the language calls otherwise than their days,
 * by the id each is filed under; `codes`, the languages in the order asked for.
 */
export function nameDays(
  calendar: WorkingCalendar,
  year: number,
  translations: Translations,
  massTitles: Translations = {},
  codes: readonly string[] = []
): void {
  const nameOf = (key: string | undefined): string | undefined =>
    key === undefined ? undefined : translations[key];

  eachDay(year, ({ date, month, day }) => {
    const entry: WorkingDay | undefined = calendar[month]?.[day];
    if (entry === undefined) return;
    for (const each of [entry, ...entry.commemorations, ...(entry.collects ?? [])]) {
      name(each, date, translations, massTitles, codes);
    }

    const seasonName = nameOf(entry.season);
    const colorName = nameOf(entry.color);
    const alternativeColorName = nameOf(entry.alternativeColor);
    if (seasonName !== undefined) entry.seasonName = seasonName;
    if (colorName !== undefined) entry.colorName = colorName;
    if (alternativeColorName !== undefined) entry.alternativeColorName = alternativeColorName;
  });
}
