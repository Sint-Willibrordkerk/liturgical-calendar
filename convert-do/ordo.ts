/**
 * The Ordo Missae: the fixed prayers of the Mass, read from the sources'
 * `missa/<language>/Ordo/` and written beside the propers.
 *
 * The days of the propers hold keys and each language holds what the keys
 * say; the Ordo is published the same way. Its **structure** — the parts of the
 * Mass in order, which texts each says, under which condition, and where the
 * day's propers go — is read from the base language and is the same in every
 * language: `ordo/ordo.yml`, bundled with the calendar. Each language's
 * **store** — `ordo/<code>/ordo.yml` — holds the words: the headings, the
 * texts, the prayers the Ordo takes from elsewhere (the dismissal, the
 * Asperges), the prefaces, and the Communicantes and Hanc igitur of the
 * seasons.
 *
 * A translation is matched to the base language's structure segment by
 * segment, so a reader can set the two side by side; a segment a translation
 * cannot be matched on is left out of its store, and the calendar says it in a
 * fallback language.
 *
 * The sources mark up the Ordo as Divinum Officium's `propers.pl` reads it:
 *
 * - `# Title` opens a part of the Mass, `!!Title` a heading within one, and
 *   `!!!TEXT` the words of consecration.
 * - `!text` is a rubric; `(text)` within a line is one too, and is kept in the
 *   line for the reader to set apart.
 * - `V.`, `R.`, `S.`, `M.`, `D.` and `O.` say who speaks — versicle, response,
 *   priest, server, deacon, all; `v.` and an unmarked line are said by the one
 *   speaking.
 * - `!*X` makes the lines that follow, up to the next blank line, conditional:
 *   `D` in a Requiem, `nD` outside one, `S` at a solemn Mass, `R` at a low
 *   Mass, `&Name` where the script function of that name allows it.
 * - `&name` is a script function: the day's proper, or a prayer the Ordo takes
 *   from elsewhere.
 * - `_` separates, and `wait10` paces the spoken Mass; neither is text.
 */
import { join } from "path";
import { existsSync, readFileSync } from "fs";
import { mkdir, writeFile } from "fs/promises";
import { stringify } from "yaml";

/** Who says a line: versicle, response, priest, server, deacon, all. */
export type Persona = "V" | "R" | "S" | "M" | "D" | "O";

/** One line of the Ordo as it is published. */
export type OrdoLine =
  | { rubrica: string }
  | { titulus: string }
  | { verba: string }
  | { text: string; persona?: Persona };

/**
 * A segment of the structure: a text of the Ordo, filed in each language's
 * store under `textus`; the day's proper of the section named; or a prayer
 * the Ordo takes from elsewhere, which the calendar chooses for the day. Each
 * is said where every token of `condicio` holds of the day.
 */
export type OrdoSegment = {
  textus?: string;
  proprium?: string;
  preces?: string;
  condicio?: string[];
};

/**
 * A part of the Mass: its heading, filed in each language under `titulus`, and
 * its segments. A part without a heading goes on the part before it, as the
 * lines after a solemn Mass's incensation go on with the Offertory.
 */
export type OrdoPart = {
  titulus?: string;
  condicio?: string[];
  segmenta: OrdoSegment[];
};

/** A language's words for the Ordo. */
export type OrdoStore = {
  tituli: Record<string, string>;
  textus: Record<string, OrdoLine[]>;
  preces: Record<string, OrdoLine[]>;
  prefationes: Record<string, OrdoLine[]>;
  communicantes: Record<string, OrdoLine[]>;
  hancigitur: Record<string, OrdoLine[]>;
};

/**
 * The script functions the Ordo calls for the day's propers, by the section of
 * the published day they read. `Ultimaev` reads the day's last Gospel where it
 * has one of its own, and the beginning of St John's otherwise.
 */
const PROPRIA: Record<string, string> = {
  introitus: "introitus",
  collect: "oratio",
  lectio: "lectio",
  graduale: "graduale",
  evangelium: "evangelium",
  offertorium: "offertorium",
  secreta: "secreta",
  communio: "communio",
  postcommunio: "postcommunio",
  ultimaev: "ultima-evangelium",
};

/**
 * The script functions that say a prayer of the Ordo's own, which the calendar
 * chooses for the day, by the name it is filed under in `preces` — or, for the
 * preface and the Canon's seasonal parts, in their own stores.
 */
const PRECES: Record<string, string> = {
  vidiaquam: "asperges",
  dominusvobiscum: "dominus-vobiscum",
  gloria: "gloria-patri",
  prefatio: "prefatio",
  communicantes: "communicantes",
  hancigitur: "hanc-igitur",
  itemissaest: "ite-missa-est",
  communio_populi: "communio-populi",
  ultimaev: "ultimum-evangelium",
};

/**
 * The conditions a script function places on the lines after it, as tokens
 * the calendar decides for the day (see `src/ordo.ts`).
 */
const FUNCTION_CONDITIONS: Record<string, string> = {
  gloriam: "gloria",
  credo: "credo",
  introibo: "psalmus-judica",
  checkquidixisti: "qui-dixisti",
  checkpax: "pax",
  checkblessing: "benedictio",
  checkultimaev: "ultimum-evangelium",
};

/** The conditions of a `!*` line's letters: `SnD` is solemn and not a Requiem. */
function letterConditions(letters: string): string[] {
  const out: string[] = [];
  let rest = letters;
  if (rest.startsWith("S")) {
    out.push("sollemnis");
    rest = rest.slice(1);
  } else if (rest.startsWith("R")) {
    out.push("lecta");
    rest = rest.slice(1);
  }
  if (rest === "nD") out.push("non-defunctorum");
  else if (rest === "D") out.push("defunctorum");
  else if (rest !== "") throw new Error(`Unknown condition in the Ordo: !*${letters}`);
  return out;
}

/**
 * A `!*` line read: its conditions, and a rubric that stands after them on the
 * same line (`!*D In Missis Defunctorum dicit: …`).
 */
export function readCondition(line: string): { condicio: string[]; rubrica?: string } {
  const fn = line.match(/^!\*&(\w+)\s*$/);
  if (fn) {
    const token = FUNCTION_CONDITIONS[fn[1]!.toLowerCase()];
    // A function that never omits anything (`placeattibi`) conditions nothing.
    return { condicio: token === undefined ? [] : [token] };
  }
  const m = line.match(/^!\*([A-Za-z]+)\s*(.*)$/);
  if (!m) throw new Error(`Unreadable condition in the Ordo: ${line}`);
  const rubrica = m[2]!.trim();
  return { condicio: letterConditions(m[1]!), ...(rubrica ? { rubrica } : {}) };
}

/**
 * A line of text as published: the pacing marks dropped, the Pope's and the
 * bishop's names left open as `N.`, the sign of the cross as `✠`, and a
 * rubric the prayers mark `/:…:/` in parentheses, as the Ordo marks its own.
 */
export function cleanText(text: string): string {
  return text
    .replace(/\bwait\d+\b/g, "")
    .replace(/N\.[pb]\b/g, "N.")
    .replace(/\/:\s*(.*?)\s*:\//g, "($1)")
    .replace(/(^|\s)\+{1,2}(?=\s|$)/g, "$1✠")
    .replace(/\s+/g, " ")
    .trim();
}

const PERSONA = /^([VRSMDO])\.\s*(.*)$/;

/**
 * One line of the sources as published, or undefined for a line that is no
 * text: a separator, a pacing mark, a script function.
 */
export function readLine(raw: string): OrdoLine | undefined {
  const line = raw.trim();
  if (line === "" || line === "_" || /^wait\d+$/.test(line)) return undefined;
  if (line.startsWith("!!!")) return { verba: cleanText(line.slice(3)) };
  if (line.startsWith("!!")) return { titulus: cleanText(line.slice(2)) };
  if (line.startsWith("!")) {
    const rubrica = cleanText(line.slice(1));
    return rubrica ? { rubrica } : undefined;
  }
  // A line that is a rubric in parentheses and nothing else.
  const bracketed = line.match(/^\((.*)\)$/);
  if (bracketed && !bracketed[1]!.includes(")")) return { rubrica: cleanText(bracketed[1]!) };
  const persona = line.match(PERSONA);
  if (persona) {
    const text = cleanText(persona[2]!);
    return text ? { text, persona: persona[1] as Persona } : undefined;
  }
  const unmarked = line.replace(/^[vr]\.\s*/, "");
  const text = cleanText(unmarked);
  return text ? { text } : undefined;
}

/** The lines of a passage as published, leaving out what is no text. */
export function readLines(lines: readonly string[]): OrdoLine[] {
  return lines.map(readLine).filter((line): line is OrdoLine => line !== undefined);
}

/** A file's lines, without the carriage returns some languages are saved with. */
function linesOf(text: string): string[] {
  return text.replace(/^﻿/, "").split(/\r?\n/);
}

/** The sections of a `[Name]`-sectioned file, by name, as raw lines. */
export function readSections(text: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  let current: string[] | undefined;
  for (const line of linesOf(text)) {
    const header = line.match(/^\[(.+)\]\s*$/);
    if (header) {
      current = out[header[1]!] = [];
    } else {
      current?.push(line);
    }
  }
  return out;
}

/** A heading as a key: `Præfatio` is `praefatio`, `Preparatio Communionis` `preparatio-communionis`. */
export function slug(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/æ/gi, "ae")
    .replace(/œ/gi, "oe")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * A segment as one language reads it: its place in the structure and, for a
 * text, its lines. `signature` is what a translation is matched on.
 */
type ReadSegment = OrdoSegment & { part: number; lines?: OrdoLine[] };
type ReadPart = { title?: string; condicio?: string[]; segments: ReadSegment[] };

/** The conditions of a part and a segment within it, each named once. */
function joined(...lists: (string[] | undefined)[]): string[] | undefined {
  const all = [...new Set(lists.flatMap((list) => list ?? []))];
  return all.length > 0 ? all : undefined;
}

/**
 * The Ordo of one language read into parts and segments.
 *
 * A blank line ends a condition. A part opened under one ends with it, and the
 * lines after it go on the part before, under no heading of their own. A
 * heading within a part (`!!Gloria`) belongs to the text after it, so it is
 * said under that text's condition.
 */
export function readOrdo(text: string): ReadPart[] {
  const parts: ReadPart[] = [{ segments: [] }];
  let part = parts[0]!;
  let condition: string[] | undefined;
  let buffer: OrdoLine[] = [];
  let carried: OrdoLine[] = [];

  const current = () => parts.length - 1;
  const flush = () => {
    const lines = [...carried, ...buffer];
    carried = [];
    buffer = [];
    if (lines.length === 0) return;
    part.segments.push({ part: current(), lines, condicio: joined(condition) });
  };
  const push = (segment: OrdoSegment) => {
    flush();
    part.segments.push({ ...segment, part: current(), condicio: joined(segment.condicio, condition) });
  };

  for (const raw of linesOf(text)) {
    const line = raw.trim();

    if (line === "") {
      flush();
      if (part.condicio !== undefined && part.segments.length > 0) {
        // The conditional part ends here; what follows goes on before it.
        part = { segments: [] };
        parts.push(part);
      }
      condition = undefined;
      continue;
    }

    const heading = line.match(/^#\s*(.*)$/);
    if (heading) {
      flush();
      part = { title: heading[1]!.trim(), condicio: joined(condition), segments: [] };
      parts.push(part);
      // The part carries the condition; its segments need not repeat it.
      condition = undefined;
      continue;
    }

    if (line.startsWith("!*")) {
      // A heading standing alone before a condition is that text's heading.
      if (buffer.length > 0 && buffer.every((each) => "titulus" in each)) {
        carried = buffer;
        buffer = [];
      } else {
        flush();
      }
      const read = readCondition(line);
      condition = read.condicio;
      if (read.rubrica) buffer.push({ rubrica: cleanText(read.rubrica) });
      continue;
    }

    // A hook (`!&AgnusHook`) changes the lines before it; see `withTerMiserere`.
    if (/^!&\w+$/.test(line)) {
      flush();
      const last = part.segments[part.segments.length - 1];
      if (last) last.preces = "agnus-dei";
      continue;
    }

    const fn = line.match(/^&(\w+)\s*$/);
    if (fn) {
      const name = fn[1]!.toLowerCase();
      const proprium = PROPRIA[name];
      const preces = PRECES[name];
      if (proprium === undefined && preces === undefined) {
        throw new Error(`Unknown script function in the Ordo: ${line}`);
      }
      push({ ...(proprium ? { proprium } : {}), ...(preces ? { preces } : {}) });
      continue;
    }

    if (line === "_") {
      flush();
      continue;
    }

    const read = readLine(line);
    if (read) buffer.push(read);
  }
  flush();
  return parts.filter((each) => each.segments.length > 0 || each.title !== undefined);
}

/** What a segment is matched on across languages: its kind, where it is, when it is said. */
function signature(segment: ReadSegment): string {
  const kind = segment.proprium ?? segment.preces ?? "text";
  return `${segment.part}|${kind}|${(segment.condicio ?? []).join(",")}`;
}

/**
 * The pairs of indices at which two lists agree, in order: the longest common
 * subsequence of their signatures.
 */
export function align(base: readonly string[], other: readonly string[]): [number, number][] {
  const n = base.length;
  const m = other.length;
  const table = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i]![j] =
        base[i] === other[j]
          ? table[i + 1]![j + 1]! + 1
          : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (base[i] === other[j]) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) {
      i++;
    } else {
      j++;
    }
  }
  return pairs;
}

/**
 * The Agnus Dei of Holy Thursday, where the third petition repeats the first
 * two: *miserére nobis* thrice.
 */
export function withTerMiserere(lines: readonly OrdoLine[]): OrdoLine[] {
  const texts = lines.flatMap((line, i) => ("text" in line ? [i] : []));
  if (texts.length < 3) return [...lines];
  const out = [...lines];
  out[texts[2]!] = out[texts[1]!]!;
  return out;
}

/** The structure of the Ordo, with each text keyed by its part and its place there. */
export function structureOf(parts: readonly ReadPart[]): {
  structure: OrdoPart[];
  keys: Map<ReadSegment, string>;
} {
  const keys = new Map<ReadSegment, string>();
  const counts = new Map<string, number>();
  let lastTitle = "ordo";
  const structure = parts.map((part): OrdoPart => {
    const titulus = part.title === undefined ? undefined : slug(part.title);
    // The texts of a conditional part are its own; those after it are the
    // part's it interrupted.
    if (titulus !== undefined && part.condicio === undefined) lastTitle = titulus;
    const filedUnder = part.condicio === undefined ? lastTitle : (titulus ?? lastTitle);
    const segmenta = part.segments.map((segment): OrdoSegment => {
      const { proprium, preces, condicio } = segment;
      if (segment.lines === undefined) {
        return { ...(proprium ? { proprium } : {}), ...(preces ? { preces } : {}), ...(condicio ? { condicio } : {}) };
      }
      const count = (counts.get(filedUnder) ?? 0) + 1;
      counts.set(filedUnder, count);
      const key = `${filedUnder}-${count}`;
      keys.set(segment, key);
      return { textus: key, ...(preces ? { preces } : {}), ...(condicio ? { condicio } : {}) };
    });
    return {
      ...(titulus === undefined ? {} : { titulus }),
      ...(part.condicio === undefined ? {} : { condicio: part.condicio }),
      segmenta,
    };
  });
  return { structure, keys };
}

/** Each segment in order, with the part it is in. */
function segmentsOf(parts: readonly ReadPart[]): ReadSegment[] {
  return parts.flatMap((part) => part.segments);
}

/** The Ordo's own texts and headings in one language, keyed by the base language's structure. */
export function ordoTexts(
  base: readonly ReadPart[],
  keys: Map<ReadSegment, string>,
  language: readonly ReadPart[],
): Pick<OrdoStore, "tituli" | "textus"> {
  const tituli: Record<string, string> = {};
  if (base.length === language.length) {
    base.forEach((part, i) => {
      const title = language[i]!.title;
      if (part.title !== undefined && title) tituli[slug(part.title)] = title;
    });
  }
  const textus: Record<string, OrdoLine[]> = {};
  const baseSegments = segmentsOf(base);
  const ownSegments = segmentsOf(language);
  for (const [i, j] of align(baseSegments.map(signature), ownSegments.map(signature))) {
    const key = keys.get(baseSegments[i]!);
    const lines = ownSegments[j]!.lines;
    if (key === undefined || lines === undefined) continue;
    textus[key] = lines;
    if (baseSegments[i]!.preces === "agnus-dei") textus[`${key}-ter-miserere`] = withTerMiserere(lines);
  }
  return { tituli, textus };
}

/** The four forms of the dismissal, in the order the sources give them. */
const DISMISSALS = ["ite-missa-est", "ite-missa-est-alleluia", "benedicamus-domino", "requiescant-in-pace"];

/** The prayers the Ordo takes from the prayers and the rite of Communion. */
export function precesOf(
  prayers: Record<string, string[]>,
  communio: string | undefined,
): Record<string, OrdoLine[]> {
  const out: Record<string, OrdoLine[]> = {};
  const put = (name: string, lines: string[] | undefined) => {
    const read = lines && readLines(lines);
    if (read && read.length > 0) out[name] = read;
  };
  put("dominus-vobiscum", prayers["Dominus vobiscum"]);
  put("gloria-patri", prayers["Gloria"]);
  put("ultimum-evangelium", prayers["Ultima Evangelium"]);

  const dismissal = readLines(prayers["IteMissa"] ?? []);
  DISMISSALS.forEach((name, i) => {
    const pair = dismissal.slice(i * 2, i * 2 + 2);
    if (pair.length === 2) out[name] = pair;
  });

  // The Asperges and the Vidi aquam say the Gloria Patri after their psalm.
  const gloria = prayers["Gloria"] ?? [];
  for (const [name, section] of [["asperges-me", "Asperges me"], ["vidi-aquam", "Vidi aquam"]] as const) {
    const lines = prayers[section]?.flatMap((line) =>
      line.trim() === "&Gloria" ? gloria : line.trim().startsWith("#") ? [] : [line],
    );
    put(name, lines?.map((line) => line.replace(/^(Ant|Ps)\.\s*/, "$1. ")));
  }

  if (communio !== undefined) put("communio-populi", linesOf(communio));
  return out;
}

/**
 * The prefaces, and the Communicantes and Hanc igitur of the seasons, by the
 * names the days give them: lowercase, as the published days write `prefatio`.
 * The 1960 rubrics add St Joseph to the Communicantes, and theirs are taken.
 */
export function prefationesOf(
  sections: Record<string, string[]>,
): Pick<OrdoStore, "prefationes" | "communicantes" | "hancigitur"> {
  const prefationes: Record<string, OrdoLine[]> = {};
  const communicantes: Record<string, OrdoLine[]> = {};
  const hancigitur: Record<string, OrdoLine[]> = {};
  for (const [name, lines] of Object.entries(sections)) {
    const read = readLines(lines);
    if (read.length === 0) continue;
    const communicans = name.match(/^C-(.+)1962$/);
    if (communicans) {
      communicantes[communicans[1]!.toLowerCase()] = read;
    } else if (name.startsWith("H-")) {
      hancigitur[name.slice(2).toLowerCase()] = read;
    } else if (!name.startsWith("C-") && !name.endsWith("_")) {
      // The preface's name is its heading, the first line.
      prefationes[name.toLowerCase()] = read.filter((line, i) => !(i === 0 && "rubrica" in line));
    }
  }
  return { prefationes, communicantes, hancigitur };
}

/** The sources' folder of each language published, by its code. */
const ORDO_LANGUAGES: [string, string][] = [
  ["Latin", "la"],
  ["Nederlands", "nl"],
  ["English", "en"],
];

/**
 * Who a language's speaker letters name, where they are not the Latin's: the
 * English Ordo and Communion write `P.` for the priest, `S.` for the server and
 * `A.` for all, where the Latin writes `S.`, `M.` and `O.`.
 */
const SPEAKERS: Record<string, Record<string, Persona>> = {
  en: { A: "O", P: "S", S: "M" },
};

/** The text with its speaker letters read as the Latin's, all in one pass. */
export function withSpeakers(text: string, speakers: Record<string, Persona> | undefined): string {
  if (speakers === undefined) return text;
  return text.replace(/^([A-Z])\.(?=\s)/gm, (whole, letter: string) =>
    speakers[letter] === undefined ? whole : `${speakers[letter]}.`,
  );
}

/** The base language, whose Ordo gives the structure. */
const BASE = "la";

/** Where the Ordo is written, beside the pipeline's steps. */
export const ORDO_OUTPUT = ".divinum-officium/ordo";

function readSource(base: string, folder: string, file: string): string | undefined {
  const path = join(base, "missa", folder, "Ordo", file);
  return existsSync(path) ? readFileSync(path, "utf-8") : undefined;
}

/**
 * Read the Ordo of every language from the sources at `base` (`…/web/www`)
 * and write its structure and each language's store under `output`.
 */
export async function convertOrdo(base: string, output: string = ORDO_OUTPUT): Promise<string[]> {
  const read = Object.fromEntries(
    ORDO_LANGUAGES.flatMap(([folder, code]) => {
      const ordo = readSource(base, folder, "Ordo.txt");
      return ordo === undefined ? [] : [[code, { folder, parts: readOrdo(withSpeakers(ordo, SPEAKERS[code])) }]];
    }),
  );
  const baseRead = read[BASE];
  if (baseRead === undefined) throw new Error(`No Ordo in ${join(base, "missa", "Latin", "Ordo")}`);
  const { structure, keys } = structureOf(baseRead.parts);

  await mkdir(join(output, "Ordo"), { recursive: true });
  await writeFile(join(output, "Ordo", "ordo.yml"), stringify(structure), "utf-8");

  const written = [BASE];
  for (const [code, { folder, parts }] of Object.entries(read)) {
    const store: OrdoStore = {
      ...ordoTexts(baseRead.parts, keys, parts),
      preces: precesOf(
        readSections(readSource(base, folder, "Prayers.txt") ?? ""),
        withSpeakers(readSource(base, folder, "Communio.txt") ?? "", SPEAKERS[code]) || undefined,
      ),
      ...prefationesOf(readSections(readSource(base, folder, "Prefationes.txt") ?? "")),
    };
    await mkdir(join(output, code), { recursive: true });
    await writeFile(join(output, code, "ordo.yml"), stringify(store), "utf-8");
    if (code !== BASE) written.push(code);
  }
  return written;
}
