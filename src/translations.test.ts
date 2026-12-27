import { existsSync, readFileSync, readdirSync } from "fs";
import { join } from "path";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { colors, seasons } from "./constants";
import { namedForms } from "./naming";

/**
 * The translations are keyed by the name the calendar files a day under, so a
 * key that names nothing in the calendar translates nothing.
 *
 * This is how the Dutch quietly stopped working once the calendar was renamed
 * to match the Mass propers: the table was untouched and still looked right,
 * but almost none of its keys reached a day any more.
 */
const LANGUAGES = "languages";
const CALENDAR = join("assets", "calendar1962.yml");
const PROPERS = join("assets", "propers");

/**
 * The vocabulary files name no days: the ordinals titles are built from, and
 * the names of the seasons and the colors, keyed by their identifiers, and the
 * age of the moon the Martyrology announces.
 */
const VOCABULARY = new Set([
  "ordinals.yml",
  "seasons.yml",
  "colors.yml",
  "luna.yml",
]);

/**
 * Keys that name a day no calendar carries. Left in place rather than deleted —
 * a day may come back, and the Dutch is worth keeping — but pinned here so the
 * list cannot grow unnoticed. One: English's `$day infra octavam Paschæ`,
 * keyed by a title rather than an id; it names the days of the Easter octave
 * one by one instead.
 */
const UNREACHABLE = 1;

function names(node: unknown, out: string[] = []): string[] {
  if (node == null) return out;
  if (Array.isArray(node)) {
    for (const n of node) names(n, out);
    return out;
  }
  if (typeof node !== "object") return out;
  for (const [key, value] of Object.entries(node)) {
    if (key === "id" && typeof value === "string") out.push(value);
    else if (key === "calendar" && value && typeof value === "object") {
      for (const day of Object.values(value)) {
        for (const entry of Array.isArray(day) ? day : [day]) {
          if (typeof entry === "string") out.push(entry);
          else if (entry && typeof entry === "object" && "id" in entry)
            out.push(String(entry.id));
        }
      }
    } else names(value, out);
  }
  return out;
}

/**
 * The keys of a file as written, so a key said twice shows. Only the top
 * level: beneath a key stand the titles of a day and its Mass, where the
 * language calls them apart.
 */
function keysOf(file: string): string[] {
  const keys: string[] = [];
  for (const line of readFileSync(file, "utf-8").split(/\r?\n/)) {
    const match = line.match(/^([^\s:#][^:#]*):/);
    if (match?.[1]) keys.push(match[1]);
  }
  return keys;
}

// A day is named by the base calendar or by a local propers calendar, so a
// key that reaches either is reachable — the Utrecht propers give their own
// days ids, and the Dutch keys on those ids.
const calendarNames = new Set(names(parse(readFileSync(CALENDAR, "utf-8"))));
for (const file of (readdirSync(PROPERS, { recursive: true }) as string[]).map((f) => f.replace(/\\/g, "/"))) {
  if (!file.endsWith(".yml")) continue;
  const days = parse(readFileSync(join(PROPERS, file), "utf-8")) as Record<string, unknown>;
  for (const name of names(Object.values(days).map((calendar) => ({ calendar })))) {
    calendarNames.add(name);
  }
}

// A language may name a day by a form of its name as well — its count written
// `$count`, its source's file left off — so those forms reach it too.
for (const name of [...calendarNames]) {
  for (const { key } of namedForms(name)) calendarNames.add(key);
}

// The Masses said by choice are named by the ids their catalogues give them: the
// votive Masses, those of the dead, and the commons.
const catalogue = (file: string) =>
  parse(readFileSync(join("assets", file), "utf-8")) as Record<string, unknown>;
const dead = catalogue("defunctorum.yml").items as Record<string, { masses: string[] }>;
const choiceNames = new Set([
  ...Object.keys(catalogue("votive.yml").items as object),
  ...Object.entries(dead).flatMap(([id, { masses }]) => [id, ...masses]),
  ...Object.values(dead).flatMap((mass) => Object.values(mass).flat().map(String)),
  ...Object.keys(catalogue("commons.yml")),
]);

/** The languages that carry translations; a language may carry only propers. */
const translated = readdirSync(LANGUAGES).filter((code) =>
  existsSync(join(LANGUAGES, code, "assets", "translations", code))
);

describe.each(translated)("the %s translations", (language) => {
  const dir = join(LANGUAGES, language, "assets", "translations", language);
  const files = readdirSync(dir);

  it("says nothing twice", () => {
    for (const file of files) {
      const keys = keysOf(join(dir, file));
      expect(new Set(keys).size, `duplicate key in ${file}`).toBe(keys.length);
    }
  });

  it("names every season and every color, by its identifier", () => {
    const read = (file: string) =>
      existsSync(join(dir, file)) ? keysOf(join(dir, file)) : [];
    expect(read("seasons.yml").sort()).toEqual([...seasons].sort());
    expect(read("colors.yml").sort()).toEqual([...colors].sort());
  });

  it("calls a day and its Mass apart by the day's id, with both titles", () => {
    for (const file of files.filter((file) => !VOCABULARY.has(file))) {
      const entries = parse(readFileSync(join(dir, file), "utf-8")) as Record<string, unknown> | null;
      for (const [key, entry] of Object.entries(entries ?? {})) {
        if (typeof entry === "string") continue;
        // A Mass is titled by the id it is filed under, never by a template.
        expect(key, `${file}: ${key}`).not.toContain("$");
        expect(entry, `${file}: ${key}`).toEqual({
          title: expect.stringMatching(/\S/),
          mass: expect.stringMatching(/\S/),
        });
      }
    }
  });

  // A template is keyed as the calendar files it, `$feria` and all, or with
  // `$count` for its numeral: any other key reaches no day, which is then
  // called by its Latin Mass.
  it("keys its days by the name the calendar files them under", () => {
    const vocabulary = new Set(
      files.filter((file) => VOCABULARY.has(file)).flatMap((file) => keysOf(join(dir, file)))
    );
    const unreachable = files
      .filter((file) => !VOCABULARY.has(file))
      .flatMap((file) => keysOf(join(dir, file)))
      .filter(
        (key) =>
          !calendarNames.has(key) &&
          !choiceNames.has(key) &&
          !vocabulary.has(key)
      );
    expect(unreachable.length).toBeLessThanOrEqual(UNREACHABLE);
  });
});

/**
 * A day a language has no name for is called by the title of its Mass, which
 * for Dutch is the Latin one: "Feria Secunda infra Hebdomadam I in
 * Quadragesima" in the middle of a Dutch calendar. Every day English names,
 * the other languages that name days name too. Latin names none: its Mass
 * titles are its names.
 */
describe("the days English names", () => {
  const dayKeys = (language: string) => {
    const dir = join(LANGUAGES, language, "assets", "translations", language);
    return new Set(
      readdirSync(dir)
        .filter((file) => !VOCABULARY.has(file))
        .flatMap((file) => keysOf(join(dir, file)))
    );
  };
  const english = dayKeys("en");

  const naming = translated.filter(
    (language) =>
      language !== "en" && [...dayKeys(language)].some((key) => calendarNames.has(key))
  );

  it.each(naming)("%s names too", (language) => {
    const own = dayKeys(language);
    const named = (key: string) => own.has(key) || namedForms(key).some((form) => own.has(form.key));
    // Of the days English names: a key that reaches none names nothing.
    expect([...english].filter((key) => calendarNames.has(key) && !named(key))).toEqual([]);
  });
});

/**
 * A Mass said by choice has no day to be called by, and often no text in the
 * sources whose title could stand in: every language names it, Latin included.
 */
describe("the Masses said by choice", () => {
  it.each(translated)("are all named in %s", (language) => {
    const dir = join(LANGUAGES, language, "assets", "translations", language);
    const own = new Set(readdirSync(dir).flatMap((file) => keysOf(join(dir, file))));
    // Those of the calendar's own days are called by the title of their Mass.
    expect([...choiceNames].filter((key) => /^[a-z-]+$/.test(key) && key !== "true")
      .filter((key) => !own.has(key) && !calendarNames.has(key) && !key.startsWith("in-commemoratione-"))
    ).toEqual([]);
  });
});
