import { join } from "path";
import { readFile } from "fs/promises";

import { consola } from "consola";
import {
  collectYmlFiles,
  writeTreeFile,
  runBatched,
  DEFAULT_CONCURRENCY,
} from "./lib/batch";
import { isVariantArray, mapVariants } from "./lib/variants";
import { canonicalizeRef } from "./lib/references.js";
import { getIncludesExcludes } from "./condition.js";
import { officeKindOf, structureOffice } from "./lib/office.js";
import { STEP_EXT, stripStepExt, parseStep, stringifyStep } from "./lib/serialize.js";

/**
 * Step 5 — structure the sections.
 *
 * Runs on the lines step 4 assembled, and before step 6 files them: a store key
 * is derived from the structured text, so a section is structured first.
 *
 * Converts introit/oratio/lectio/graduale/… line arrays into typed objects:
 * - verse:      `{ ref, text }`
 * - prayer:     `{ text, closure }`
 * - antiphonal: `{ antiphon, verse }`
 *
 * A gradual's Alleluia is lifted into its own section (`alleluia`, and
 * `alleluiap` for the paschal form), as `Prefatio=X` is lifted out of `rule`.
 *
 * The Office's proper texts — antiphons, psalmody, hymns, chapters,
 * responsories, versicles — are structured by their kind (see `lib/office`).
 *
 * Also cleans the `rule` array: `Prefatio=X` is lifted into a `prefatio` key,
 * and the lines that shape the Ordinary of the day's Mass — Gloria, Credo,
 * the dismissal, the blessing — into a `regula` key (see `RULE_TOKENS`). Any
 * other key passes through unchanged.
 */
export type Step5Output = { [key: string]: unknown };

const MISSA_SECTION_TYPES: Record<string, "antiphonal" | "prayer" | "verse"> = {
  introitus: "antiphonal",
  oratio: "prayer",
  lectio: "verse",
  graduale: "antiphonal",
  tractus: "antiphonal",
  gradualep: "antiphonal",
  evangelium: "verse",
  offertorium: "verse",
  secreta: "prayer",
  communio: "verse",
  postcommunio: "prayer",
  "ultima-evangelium": "verse",
};

const V_START = /^\s*v\.\s*/i;
/**
 * Where Matins says the *Te Deum*, the sources close the last lesson with this
 * mark. The Hymn is the reader's, not the lesson's.
 */
const TE_DEUM_MARK = /^\s*&te\s?deum\.?\s*$/i;

/**
 * The lines of a lesson of Matins without the *Te Deum* mark, or none at all
 * where a rubric leaves the lesson out: an empty section says nothing, and is
 * not a lesson of no words.
 */
function matinsLines(lines: unknown): unknown {
  if (!Array.isArray(lines)) return lines;
  const kept = lines.filter((line) => typeof line !== "string" || !TE_DEUM_MARK.test(line));
  // A lesson read in place of another is headed by a direction — `!de Homilía
  // Feriæ.` — before its own introduction; it is no reference.
  const [heading, introduction] = kept;
  if (
    typeof heading === "string" &&
    heading.startsWith("!") &&
    typeof introduction === "string" &&
    LECTIO_INTRODUCTION.test(introduction)
  ) {
    kept.shift();
  }
  return kept.every((line) => typeof line === "string" && line.trim() === "") ? [] : kept;
}

const LECTIO_INTRODUCTION = /^\s*(Léctio|Lectio|Sequéntia|Sequentia)\s+.+$/i;
const ALLELUIA_CUE = /\s*,?\s*Allel[uú][ji]a\s*,?\s*Allel[uú][ji]a\.?\s*$/i;
const PREFATIO_PREFIX = /^Prefatio\s*=\s*(.+)$/i;
/** The preface the 1960 rubrics say in place of the day's: `Prefatio1960=Trinitate`. */
const PREFATIO_1960_PREFIX = /^Prefatio1960\s*=\s*(.+)$/i;

/**
 * The lines of a day's `[Rule]` that shape the Ordinary of its Mass, and the
 * token each is published as in the day's `regula`. The calendar reads them to
 * say which fixed prayers the day's Mass says (see `src/ordo.ts`); a day that
 * says nothing of one takes the rubrics' rule for its kind of day.
 *
 * `CredoDA` is the Credo the 1960 rubrics took away from a day that had it;
 * the published rubric is that one, so it is read as no Credo.
 */
export const RULE_TOKENS: readonly [RegExp, string][] = [
  [/^Gloria$/i, "gloria"],
  [/^no Gloria$/i, "non-gloria"],
  [/^Credo$/i, "credo"],
  [/^(no Credo|CredoDA)$/i, "non-credo"],
  [/^Benedicamus Domino$/i, "benedicamus-domino"],
  [/^no Benedictio$/i, "non-benedictio"],
  [/^no Ultima Evangelium$/i, "non-ultimum-evangelium"],
  [/^no Pax$/i, "non-pax"],
  [/^no Qui dixisti$/i, "non-qui-dixisti"],
  [/^ter miserere$/i, "ter-miserere"],
  [/^Full text$/i, "textus-plenus"],
  [/^omit\s+(.+)$/i, "omitte"],
];

/**
 * The token a rule line is published as in `regula`, or undefined for a line
 * that does not shape the Ordinary. `omit X Y` omits each part it names, as
 * `omitte-x` and `omitte-y`.
 */
export function ruleTokens(line: string): string[] {
  const s = line.trim().replace(/;$/, "");
  for (const [pattern, token] of RULE_TOKENS) {
    const m = s.match(pattern);
    if (!m) continue;
    if (token !== "omitte") return [token];
    return m[1]!.trim().toLowerCase().split(/\s+/).map((part) => `omitte-${part}`);
  }
  return [];
}

/**
 * The readings of Matins: `lectio1` … `lectio9`, plus the `…-in-N-loco` forms
 * that place a reading elsewhere in the Office. `lectio` itself (the Mass
 * reading) is covered by the table above, and `lectio-prima` is not a reading.
 */
const MATINS_READING = /^lectio\d+(-in-\d+-loco)?$/;

/** The Mass readings. `offertorium`/`communio` are antiphons, not readings. */
const MASS_READINGS = new Set(["lectio", "evangelium", "ultima-evangelium"]);

/** True for a section holding a reading, at Mass or at Matins. */
export function isReadingSection(key: string): boolean {
  const base = key.split("/")[0]!;
  return MASS_READINGS.has(base) || MATINS_READING.test(base);
}

export function getSectionType(
  key: string
): "antiphonal" | "prayer" | "verse" | null {
  const base = key.split("/")[0]!;
  if (MATINS_READING.test(base)) return "verse";
  return MISSA_SECTION_TYPES[base] ?? null;
}

/** How many reference markers a reading's lines carry. */
function countRefMarkers(lines: unknown): number {
  if (!Array.isArray(lines)) return 0;
  return lines.filter((l) => typeof l === "string" && l.startsWith("!")).length;
}

/**
 * A reference naming a book, chapter and verse (`2 Cor 1:1-5`, `Matt 11:25-30`)
 * rather than a patristic citation (`Sermo 1 de Nativitate Domini`).
 */
const BIBLICAL_REF = /^[1-3]?\s*[A-Za-zÀ-ÿ.]+\.?\s+\d+[:.]\d+/;

/** A line announcing the passage the reference already names. */
const READING_INTRODUCTION =
  /^\s*(Léctio|Lectio|Sequéntia|Sequentia|Incipit|De|Ex)\s+\S/i;

/** A body line opening with its verse number. */
const VERSE_NUMBER = /^\s*\d+\s+(?=\S)/;

export type Reading =
  | { ref: string; verses: string[] }
  | { ref: string; text: string }
  | { text: string };

/**
 * Structure a reading's lines. A biblical reference drops the introduction and
 * splits the body into verses; any other reference keeps its introduction, since
 * there that line names the author; with no reference the lines are kept as
 * text. A reading carrying several references is left to the caller.
 */
export function linesToReading(lines: unknown): Reading {
  if (!Array.isArray(lines) || lines.length === 0) return { text: "" };

  const markerAt = lines.findIndex(
    (l) => typeof l === "string" && l.startsWith("!")
  );
  const body = (from: number) =>
    lines
      .slice(from)
      .map((l) => (typeof l === "string" ? l : String(l)))
      .filter((s) => !s.startsWith("$") && !s.startsWith("!"));

  if (markerAt === -1) {
    return { text: stripLeadingV(body(0).join("\n").trim()) };
  }

  const ref = canonicalizeRef(String(lines[markerAt]).slice(1).trim());
  if (!BIBLICAL_REF.test(ref)) {
    return { ref, text: stripLeadingV(body(0).join("\n").trim()) };
  }

  // Biblical: the line above the marker only announces the passage.
  const before = body(0).slice(0, markerAt);
  const after = body(markerAt + 1);
  const kept =
    before.length && READING_INTRODUCTION.test(before[before.length - 1]!)
      ? before.slice(0, -1)
      : before;

  const verses = [...kept, ...after]
    .map((s) => stripLeadingV(s.replace(VERSE_NUMBER, "").trim()))
    .filter((s) => s !== "");
  return { ref, verses };
}

/**
 * A homily at Matins: the Gospel it expounds, a `_` line, and the homily, each
 * one reading. Structured as the homily with the Gospel beside it; undefined
 * where the lines are not two such parts.
 */
export function linesToHomily(
  lines: unknown
): (Reading & { evangelium: Reading }) | undefined {
  if (!Array.isArray(lines)) return undefined;
  const at = lines.indexOf("_");
  if (at === -1) return undefined;
  const gospel = lines.slice(0, at);
  const homily = lines.slice(at + 1);
  if (countRefMarkers(gospel) !== 1 || countRefMarkers(homily) !== 1) return undefined;
  return { ...linesToReading(homily), evangelium: linesToReading(gospel) };
}

/**
 * A reading is only structured when it carries at most one reference marker.
 * With several, structuring it would keep one reference and lose the interior
 * ones, so it keeps its lines and step 6 leaves it inline.
 */
function canStructureReading(lines: unknown): boolean {
  return countRefMarkers(lines) <= 1;
}

function stripLeadingV(text: string): string {
  if (!text || typeof text !== "string") return text;
  const lines = text.split("\n");
  if (lines.length === 0) return text;
  lines[0] = lines[0]!.trim().replace(V_START, "").trim();
  return lines.join("\n").trim();
}

export function linesToVerse(lines: unknown): { ref: string; text: string } {
  if (!Array.isArray(lines) || lines.length === 0) return { ref: "", text: "" };
  let ref = "";
  const textParts: string[] = [];
  for (const line of lines) {
    const s = typeof line === "string" ? line : String(line);
    if (s.startsWith("!")) ref = canonicalizeRef(s.slice(1).trim());
    else if (!s.startsWith("$")) textParts.push(s);
  }
  return {
    ref,
    text: stripTrailingAlleluia(stripLeadingV(textParts.join("\n").trim())),
  };
}

export function linesToPrayer(lines: unknown): { text: string; closure: string } {
  if (!Array.isArray(lines) || lines.length === 0)
    return { text: "", closure: "" };
  let closure = "";
  const textParts: string[] = [];
  for (const line of lines) {
    const s = typeof line === "string" ? line : String(line);
    if (s.startsWith("$")) closure = s.slice(1).trim();
    else textParts.push(s);
  }
  return { text: textParts.join("\n").trim(), closure };
}

/**
 * Strip the `Allelúja` a chant's text trails off with.
 *
 * The Alleluia is the response sung after the words, not part of them, and the
 * sources append it — once, or two and three times over — to antiphons and
 * verses throughout paschaltide. The punctuation that introduced it goes with
 * it, and the sentence is closed off again.
 */
export function stripTrailingAlleluia(text: string): string {
  if (typeof text !== "string" || text === "") return text;
  // The response comes either plain — `… manet. Allelúja.` — or parenthesized as
  // a paschaltide-only cue — `… manet. (Allelúja, allelúja).`; both are removed.
  let t = text
    .replace(/\s*\(\s*(?:allel[uú][ji]a\b[\s,.;]*)+\)\.?\s*$/i, "")
    .replace(/(?:\s*\ballel[uú][ji]a\b[\s,.;]*)+$/i, "");
  if (t === text) return text;
  t = t.replace(/[\s,;]+$/, "");
  return t === "" || /[.!?:]$/.test(t) ? t : `${t}.`;
}

/** A line that is nothing but the `Allelúja, allelúja.` opening cue. */
const ALLELUIA_OPENING = /^\s*Allel[uú][ji]a\s*,?\s*Allel[uú][ji]a\.?\s*$/i;

export type AlleluiaVerses = { verses: { ref: string; text: string }[] };

/**
 * A marker naming the chant that follows rather than citing its source. It marks
 * where that chant begins, and gives its verse no reference of its own.
 */
const CHANT_LABEL = /^(Tractus|Allel[uú][ji]a)\.?$/i;

/**
 * Structure an extended Alleluia: the `Allelúja, allelúja.` opening followed by
 * its verses.
 *
 * This is the paschal chant that replaces the Gradual — it is an Alleluia rather
 * than a gradual, so it is a list of verses rather than an antiphon and a verse.
 * A verse opens at its `!ref`, or at a `v.` where the source gives none.
 * The opening is dropped: it is the same words every time, and the section
 * being an Alleluia already says them.
 */
export function linesToVerses(lines: unknown): AlleluiaVerses {
  if (!Array.isArray(lines)) return { verses: [] };

  const verses: { ref: string; text: string[] }[] = [];
  let current: { ref: string; text: string[] } | undefined;
  let labelledAt = -1;
  const open = (ref: string) => {
    current = { ref, text: [] };
    verses.push(current);
  };

  for (const line of lines) {
    const s = typeof line === "string" ? line : String(line);
    if (s.startsWith("$")) continue;
    if (s.startsWith("!")) {
      const marker = s.slice(1).trim();
      // A label names the chant that follows; the verses before it belong to
      // another chant sharing the section.
      if (CHANT_LABEL.test(marker)) {
        labelledAt = verses.length;
        open("");
      } else open(marker);
      continue;
    }
    if (ALLELUIA_OPENING.test(s)) continue;
    // A blank line — empty or a lone `_` — separates chants rather than
    // belonging to one.
    if (s.trim() === "" || s.trim() === "_") continue;
    if (V_START.test(s)) {
      // A `v.` opens a further verse, unless it only marks the first one.
      if (current && current.text.length) open("");
      else if (!current) open("");
      current!.text.push(s.trim().replace(V_START, "").trim());
      continue;
    }
    if (!current) open("");
    current!.text.push(s);
  }

  // Where a label named the chant, only what follows it belongs to this
  // section; the verses before are another chant sharing the source section.
  const kept = labelledAt >= 0 ? verses.slice(labelledAt) : verses;
  return {
    verses: kept
      .map((v) => ({
        ref: v.ref,
        text: stripTrailingAlleluia(v.text.join("\n").trim()),
      }))
      .filter((v) => v.text !== ""),
  };
}

function splitRefPair(refStr: string): { antiphonRef: string; verseRef: string } {
  if (!refStr || typeof refStr !== "string")
    return { antiphonRef: "", verseRef: "" };
  const parts = refStr
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length < 2) return { antiphonRef: refStr.trim(), verseRef: "" };
  const first = parts[0]!;
  const bookMatch = first.match(/^(.+?)\s+\d/);
  const book = bookMatch ? bookMatch[1]!.trim() : "";
  const second = parts[1]!;
  const verseRef = /^\d/.test(second) && book ? `${book} ${second}` : second;
  return { antiphonRef: first, verseRef };
}

type RefSegment = { refIndex: number; start: number; end: number };

/**
 * Parse `!ref`-delimited segments from a line array.
 *
 * Text before the first marker forms an opening segment of its own, with no
 * reference: a chant often gives its antiphon and verse before naming a source,
 * and dropping those lines left the antiphon with a reference and no words. The
 * `Allelúja, allelúja.` cue is not such text — it is the same words every time —
 * and is skipped.
 */
function parseRefSegments(lines: unknown[]): { refs: string[]; segments: RefSegment[] } {
  const refs: string[] = [];
  const segments: RefSegment[] = [];
  let i = 0;

  const isMarker = (n: number) => {
    const l = lines[n];
    return typeof l === "string" && l.startsWith("!");
  };
  while (i < lines.length && !isMarker(i) && ALLELUIA_OPENING.test(String(lines[i]))) {
    i++;
  }
  const opening = i;
  let firstMarker = opening;
  while (firstMarker < lines.length && !isMarker(firstMarker)) firstMarker++;
  if (firstMarker > opening) {
    refs.push("");
    segments.push({ refIndex: 0, start: opening, end: firstMarker });
    i = firstMarker;
  }
  while (i < lines.length) {
    const s = typeof lines[i] === "string" ? (lines[i] as string) : String(lines[i]);
    if (s.startsWith("!")) {
      refs.push(canonicalizeRef(s.slice(1).trim()));
      const seg: RefSegment = { refIndex: refs.length - 1, start: i + 1, end: i + 1 };
      i++;
      while (i < lines.length) {
        const t =
          typeof lines[i] === "string" ? (lines[i] as string) : String(lines[i]);
        if (t.startsWith("!")) break;
        i++;
      }
      seg.end = i;
      segments.push(seg);
    } else {
      i++;
    }
  }
  return { refs, segments };
}

function segmentLines(lines: unknown[], seg: RefSegment | undefined): string[] {
  if (!seg || seg.end <= seg.start) return [];
  return lines.slice(seg.start, seg.end).filter((l) => !String(l).startsWith("&")) as string[];
}

export function linesToAntiphonal(lines: unknown): {
  antiphon: { ref: string; text: string };
  verse: { ref: string; text: string };
} {
  const empty = { ref: "", text: "" };
  if (!Array.isArray(lines) || lines.length === 0) {
    return { antiphon: { ...empty }, verse: { ...empty } };
  }
  const { refs, segments } = parseRefSegments(lines);
  const antiphonLines = segmentLines(lines, segments[0]);
  const verseLines = segmentLines(lines, segments[1]);
  const antiphonText = stripLeadingV(antiphonLines.join("\n").trim());
  let verseText = verseLines.join("\n").trim();
  // If the verse ends by repeating the antiphon (with or without "v."), drop it.
  if (antiphonText) {
    const verseLinesArr = verseText.split("\n");
    while (verseLinesArr.length > 0) {
      const last = verseLinesArr[verseLinesArr.length - 1]!.trim();
      const lastNorm = last.replace(V_START, "").trim();
      if (lastNorm === antiphonText) {
        verseLinesArr.pop();
        verseText = verseLinesArr.join("\n").trim();
      } else break;
    }
  }
  const pair = splitRefPair(refs[0] ?? "");
  return {
    antiphon: { ref: pair.antiphonRef, text: stripTrailingAlleluia(antiphonText) },
    verse: {
      ref: refs[1] ?? pair.verseRef,
      text: stripTrailingAlleluia(stripLeadingV(verseText)),
    },
  };
}

function filterGradualeLines(lines: string[]): string[] {
  return lines.filter((l) => String(l).trim() !== "_");
}

/**
 * The `Allelúja, allelúja.` cue that marks the boundary from Gradual to Alleluia.
 * It may be a line of its own, or trail the end of the Gradual's last line —
 * `…manet. Allelúja, allelúja.` — in which case the text before it is the last of
 * the Gradual (`inline`). A cue opening the whole section is not a boundary; it is
 * skipped, as `parseRefSegments` skips it. `index` is -1 when there is none.
 */
function boundaryCue(lines: unknown[]): { index: number; inline: boolean } {
  let sawContent = false;
  for (let i = 0; i < lines.length; i++) {
    const s = String(lines[i]).trim();
    if (ALLELUIA_OPENING.test(s)) {
      if (sawContent) return { index: i, inline: false };
      continue;
    }
    if (ALLELUIA_CUE.test(s)) return { index: i, inline: true };
    if (s !== "" && s !== "_") sawContent = true;
  }
  return { index: -1, inline: false };
}

/** Split a single gradual block into antiphon and verse at its `v.` marker. */
function splitGradualBlock(
  block: string[],
  combinedRef: string
): { antiphon: { ref: string; text: string }; verse: { ref: string; text: string } } {
  const vIdx = block.findIndex((l) => V_START.test(String(l).trim()));
  let antiphonText = "";
  let verseText = "";
  if (vIdx < 0) {
    antiphonText = stripLeadingV(block.join("\n").trim());
  } else {
    antiphonText = block.slice(0, vIdx).join("\n").trim();
    const verseBlock = block.slice(vIdx);
    verseBlock[0] = String(verseBlock[0]).trim().replace(V_START, "").trim();
    verseText = verseBlock.join("\n").trim();
  }
  const pair = splitRefPair(combinedRef);
  return {
    antiphon: {
      ref: pair.antiphonRef,
      text: stripTrailingAlleluia(stripLeadingV(antiphonText)),
    },
    verse: { ref: pair.verseRef, text: stripTrailingAlleluia(stripLeadingV(verseText)) },
  };
}

/**
 * The Gradual's antiphon and verse. Antiphon and verse are told apart by the
 * `v.` marker, not by order: where they are given under separate references, the
 * marked block is the verse and the unmarked the antiphon, each keeping its own
 * reference; where they share one block, it is split at the `v.` as usual.
 */
function linesToGradual(gradualLines: string[]): {
  antiphon: { ref: string; text: string };
  verse: { ref: string; text: string };
} {
  const { refs, segments } = parseRefSegments(gradualLines);
  const blocks = segments.map((seg) => ({
    ref: refs[seg.refIndex] ?? "",
    lines: filterGradualeLines(segmentLines(gradualLines, seg)),
  }));

  const isVerseBlock = (b: { lines: string[] }) =>
    b.lines.length > 0 && V_START.test(String(b.lines[0]).trim());

  const asPart = (block: { ref: string; lines: string[] }) => ({
    ref: block.ref,
    text: stripTrailingAlleluia(stripLeadingV(block.lines.join("\n").trim())),
  });

  // Antiphon and verse under separate references. Where one block is marked with
  // `v.`, that block is the verse and the unmarked one the antiphon, whatever
  // their order. Where neither is marked, they are read in order — antiphon then
  // verse — each keeping its own reference.
  const nonEmpty = blocks.filter((b) => b.lines.length);
  if (nonEmpty.length >= 2) {
    const verseAt = blocks.findIndex(isVerseBlock);
    if (verseAt >= 0) {
      const antiphonAt = blocks.findIndex((b, i) => i !== verseAt && b.lines.length);
      if (antiphonAt >= 0 && !isVerseBlock(blocks[antiphonAt]!)) {
        return {
          antiphon: asPart(blocks[antiphonAt]!),
          verse: asPart(blocks[verseAt]!),
        };
      }
    } else {
      return { antiphon: asPart(nonEmpty[0]!), verse: asPart(nonEmpty[1]!) };
    }
  }

  return splitGradualBlock(blocks[0]?.lines ?? [], refs[0] ?? "");
}

export function linesToGraduale(lines: unknown): {
  antiphon: { ref: string; text: string };
  verse: { ref: string; text: string };
  alleluia: { ref: string; text: string };
} {
  const empty = { ref: "", text: "" };
  if (!Array.isArray(lines) || lines.length === 0) {
    return { antiphon: { ...empty }, verse: { ...empty }, alleluia: { ...empty } };
  }

  // Where a cue marks the boundary, the Gradual is everything before it and the
  // Alleluia everything after — even across references. An inline cue keeps the
  // text before it as the Gradual's last line. The Alleluia's verse that merely
  // repeats the Gradual verse is dropped for the distinctive one.
  const { index: cueAt, inline } = boundaryCue(lines);
  if (cueAt >= 0) {
    const preCue = inline
      ? String(lines[cueAt]).replace(ALLELUIA_CUE, "").trim()
      : "";
    const gradualLines = [
      ...lines.slice(0, cueAt).map(String),
      ...(preCue ? [preCue] : []),
    ];
    const gradual = linesToGradual(gradualLines);
    const verses = linesToVerses(lines.slice(cueAt + 1)).verses;
    const distinct = verses.filter(
      (v) => v.text.trim() !== gradual.verse.text.trim()
    );
    const chosen = distinct[0] ?? { ref: "", text: "" };
    return {
      antiphon: gradual.antiphon,
      verse: gradual.verse,
      alleluia: { ref: chosen.ref, text: chosen.text },
    };
  }

  const { refs, segments } = parseRefSegments(lines);
  const block = filterGradualeLines(segmentLines(lines, segments[0]));
  const secondBlock = filterGradualeLines(segmentLines(lines, segments[1]));

  // No boundary cue here (those are handled above): the Gradual is the first
  // block, and any second block is the Alleluia, kept whole under its reference.
  const firstText = block.join("\n").trim();
  const vIdx = block.findIndex((l) => V_START.test(String(l).trim()));
  let antiphonText = "";
  let verseText = "";
  if (vIdx < 0) {
    antiphonText = stripLeadingV(firstText);
  } else {
    antiphonText = block.slice(0, vIdx).join("\n").trim();
    const verseBlock = block.slice(vIdx);
    if (verseBlock.length) {
      verseBlock[0] = String(verseBlock[0]).trim().replace(V_START, "").trim();
      verseText = verseBlock.join("\n").trim();
    }
  }
  const pair = splitRefPair(refs[0] ?? "");
  const secondRef = refs[1] ?? "";
  const isTractus = /^Tractus/i.test(secondRef);
  const alleluiaRef = isTractus ? "" : secondRef;
  const alleluiaText = isTractus
    ? ""
    : stripLeadingV(secondBlock.join("\n").trim());
  const verseTextClean = stripLeadingV(verseText).replace(ALLELUIA_CUE, "").trim();
  return {
    antiphon: {
      ref: pair.antiphonRef,
      text: stripTrailingAlleluia(stripLeadingV(antiphonText)),
    },
    verse: { ref: pair.verseRef, text: stripTrailingAlleluia(verseTextClean) },
    alleluia: { ref: alleluiaRef, text: stripTrailingAlleluia(alleluiaText) },
  };
}

/**
 * Lift `Prefatio=X` out as a lowercase `prefatio` value, the preface the 1960
 * rubrics name (`Prefatio1960=X`) apart as `prefatio1960`, and the lines that
 * shape the Ordinary as `regula` tokens. The rest of the rule stays.
 */
export function transformRule(value: unknown): {
  rule: unknown;
  prefatio: string | undefined;
  prefatio1960?: string;
  regula?: string[];
} {
  if (!Array.isArray(value)) return { rule: value, prefatio: undefined };
  let prefatio: string | undefined = undefined;
  let prefatio1960: string | undefined = undefined;
  const regula: string[] = [];
  const rule = value.filter((item) => {
    const s = typeof item === "string" ? item : String(item);
    const tokens = ruleTokens(s);
    if (tokens.length > 0) {
      regula.push(...tokens);
      return false;
    }
    const in1960 = s.match(PREFATIO_1960_PREFIX);
    if (in1960) {
      prefatio1960 = in1960[1]!.trim().replace(/;$/, "").toLowerCase();
      return false;
    }
    const m = s.match(PREFATIO_PREFIX);
    if (m) {
      prefatio = m[1]!.trim().toLowerCase();
      return false;
    }
    return true;
  });
  return {
    rule,
    prefatio,
    ...(prefatio1960 === undefined ? {} : { prefatio1960 }),
    ...(regula.length === 0 ? {} : { regula: [...new Set(regula)] }),
  };
}

function stripLectioIntroduction(text: string): string {
  if (!text || typeof text !== "string") return text;
  const lines = text.split("\n").map((l) => l.trimEnd());
  if (lines.length > 0 && LECTIO_INTRODUCTION.test(lines[0]!)) {
    return lines.slice(1).join("\n").trim();
  }
  return text;
}

function transformSection(
  key: string,
  value: unknown,
  sectionType: "antiphonal" | "prayer" | "verse"
): unknown {
  if (!Array.isArray(value)) return value;
  switch (sectionType) {
    case "verse":
      // A reading carries an introduction and, when biblical, numbered verses;
      // the other verse sections are antiphons and keep `{ ref, text }`.
      return isReadingSection(key) ? linesToReading(value) : linesToVerse(value);
    case "prayer":
      return linesToPrayer(value);
    case "antiphonal":
      if (key === "gradualep" || key === "tractus")
        return linesToVerses(value);
      if (key.startsWith("graduale")) return linesToGraduale(value);
      return linesToAntiphonal(value);
  }
}

/**
 * Where a gradual's Alleluia is lifted to. The Alleluia is a chant in its own
 * right, sung after the Gradual; the paschal form (`gradualep`) replaces the
 * Gradual with two Alleluia verses, and its second one is a different chant
 * again, so each keeps its own section.
 */
const ALLELUIA_OF: Record<string, string> = {
  graduale: "alleluia",
};

/**
 * Sections renamed on the way out. `gradualep` is not a gradual but the extended
 * Alleluia that replaces the Gradual in paschaltide, so it is published as one.
 */
const RENAMED: Record<string, string> = {
  gradualep: "alleluiap",
};

/** True when a value carries an Alleluia worth lifting out. */
function hasAlleluia(value: unknown): boolean {
  if (value == null || typeof value !== "object") return false;
  const a = (value as { alleluia?: { ref?: string; text?: string } }).alleluia;
  return a != null && (Boolean(a.text) || Boolean(a.ref));
}

/** The value without its `alleluia`, which is now a section of its own. */
function withoutAlleluia(value: unknown): unknown {
  if (value == null || typeof value !== "object") return value;
  const { alleluia, ...rest } = value as Record<string, unknown>;
  return rest;
}

/**
 * Structure one document's missa sections. Each section is a rubric-variant
 * list; the structuring is applied to every variant's `value`, keeping its
 * `condition`. Exported for the runner and tests.
 */
export function transform(obj: Record<string, unknown>): Step5Output {
  const result: Step5Output = {};
  for (const [key, value] of Object.entries(obj)) {
    if (key === "rule") {
      // `rule` cleanup can lift a `Prefatio=X` line out into a `prefatio` key;
      // do it per variant, keeping conditions aligned.
      if (!isVariantArray(value)) {
        result.rule = transformRule(value).rule;
        continue;
      }
      const ruleVariants: { value: unknown; condition: string[] }[] = [];
      const prefatioVariants: { value: string; condition: string[] }[] = [];
      const regulaVariants: { value: string[]; condition: string[] }[] = [];
      for (const variant of value) {
        const { rule, prefatio, prefatio1960, regula } = transformRule(variant.value);
        ruleVariants.push({ value: rule, condition: variant.condition });
        if (regula !== undefined) {
          regulaVariants.push({ value: regula, condition: variant.condition });
        }
        if (prefatio1960 !== undefined) {
          // Said under the 1960 rubrics alone, the ones published.
          prefatioVariants.push({
            value: prefatio1960,
            condition: [...new Set([...variant.condition, ...getIncludesExcludes("rubrica 1960")[0]!.includes])],
          });
        }
        if (prefatio !== undefined) {
          // A trailing `(…)` names the rubric the preface is said under —
          // `Prefatio=Cord (rubrica divino)`. Left in, it would become part of
          // the preface's name.
          const conditional = prefatio.match(/^(.*?)\s*\((.+)\)$/);
          if (conditional) {
            for (const { includes } of getIncludesExcludes(conditional[2]!)) {
              prefatioVariants.push({
                value: conditional[1]!,
                condition: [...new Set([...variant.condition, ...includes])],
              });
            }
          } else {
            prefatioVariants.push({ value: prefatio, condition: variant.condition });
          }
        }
      }
      result.rule = ruleVariants;
      if (prefatioVariants.length) result.prefatio = prefatioVariants;
      if (regulaVariants.length) result.regula = regulaVariants;
      continue;
    }
    // The Office's own texts, structured by what they are; a section whose
    // lines do not fit its kind keeps them.
    const officeKind = officeKindOf(key);
    if (officeKind) {
      result[key] = mapVariants(value, (v) => structureOffice(officeKind, v) ?? v);
      continue;
    }
    const sectionType = getSectionType(key);
    if (!sectionType) {
      result[key] = value;
      continue;
    }
    const isReading = isReadingSection(key);
    const isMatins = MATINS_READING.test(key.split("/")[0]!);
    const structured = mapVariants(value, (lines) => {
      const v = isMatins ? matinsLines(lines) : lines;
      if (isMatins && Array.isArray(v) && v.length === 0) return v;
      return isReading && !canStructureReading(v)
        ? (isMatins && linesToHomily(v)) || v
        : transformSection(key, v, sectionType);
    });

    // A gradual carries the Alleluia sung after it; lift it into its own
    // section, keeping each variant's condition.
    const alleluiaKey = ALLELUIA_OF[key];
    if (alleluiaKey && isVariantArray(structured)) {
      const alleluia: { value: unknown; condition: string[] }[] = [];
      for (const variant of structured) {
        if (!hasAlleluia(variant.value)) continue;
        alleluia.push({
          value: (variant.value as { alleluia: unknown }).alleluia,
          condition: variant.condition,
        });
      }
      result[key] = structured.map((variant) => ({
        value: withoutAlleluia(variant.value),
        condition: variant.condition,
      }));
      if (alleluia.length) result[alleluiaKey] = alleluia;
      continue;
    }

    result[RENAMED[key] ?? key] = structured;
  }
  return result;
}

/** Batch runner: structures every `.yml` under `inputDir` into `outputDir`. */
export async function run(
  inputDir: string,
  outputDir: string
): Promise<{ written: number }> {
  const files = await collectYmlFiles(inputDir);
  const mkdirCache = new Set<string>();

  const { processed } = await runBatched(
    files,
    DEFAULT_CONCURRENCY,
    async (rel) => {
      const raw = await readFile(join(inputDir, rel), "utf-8");
      const obj = parseStep(raw);
      if (typeof obj !== "object" || obj === null || Array.isArray(obj)) {
        throw new Error("Expected object");
      }
      const outPath = join(outputDir, rel);
      await writeTreeFile(outPath, stringifyStep(transform(obj as Record<string, unknown>)), mkdirCache);
    }
  );

  return { written: processed };
}
