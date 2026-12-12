import { describe, expect, it } from "vitest";
import {
  align,
  cleanText,
  ordoTexts,
  precesOf,
  prefationesOf,
  readCondition,
  readLine,
  readOrdo,
  readSections,
  slug,
  structureOf,
  withSpeakers,
  withTerMiserere,
} from "./ordo";

describe("reading a line of the Ordo", () => {
  it("reads who speaks", () => {
    expect(readLine("V. Dóminus vobíscum.")).toEqual({ text: "Dóminus vobíscum.", persona: "V" });
    expect(readLine("M. Ad Deum, qui lætíficat juventútem meam.")).toEqual({
      text: "Ad Deum, qui lætíficat juventútem meam.",
      persona: "M",
    });
  });

  it("reads a line said by the one speaking without a speaker", () => {
    expect(readLine("v. Orémus.")).toEqual({ text: "Orémus." });
    expect(readLine("Qui tecum vivit et regnat")).toEqual({ text: "Qui tecum vivit et regnat" });
  });

  it("reads rubrics, headings and the words of consecration", () => {
    expect(readLine("!Signat se, dicens:")).toEqual({ rubrica: "Signat se, dicens:" });
    expect(readLine("(Tenens manus expansas super Oblata, dicit:) ")).toEqual({
      rubrica: "Tenens manus expansas super Oblata, dicit:",
    });
    expect(readLine("!! Gloria")).toEqual({ titulus: "Gloria" });
    expect(readLine("!!!HOC EST ENIM CORPUS MEUM.")).toEqual({ verba: "HOC EST ENIM CORPUS MEUM." });
  });

  it("keeps a rubric within a line in its parentheses", () => {
    expect(readLine("v. Orémus, (ei ascendens ad Altare, dicit secreto: )")).toEqual({
      text: "Orémus, (ei ascendens ad Altare, dicit secreto: )",
    });
  });

  it("leaves out what is no text", () => {
    expect(readLine("_")).toBeUndefined();
    expect(readLine("wait5")).toBeUndefined();
    expect(readLine("   ")).toBeUndefined();
  });

  it("drops the pacing, leaves the Pope and the bishop open, and marks the cross", () => {
    expect(cleanText("una cum fámulo tuo Papa nostro N.p  et Antístite nostro N.b  et")).toBe(
      "una cum fámulo tuo Papa nostro N. et Antístite nostro N. et",
    );
    expect(cleanText("N. et N. wait10 (Jungit manus)")).toBe("N. et N. (Jungit manus)");
    expect(cleanText("In nómine Patris, + et Fílii")).toBe("In nómine Patris, ✠ et Fílii");
    expect(cleanText("Inítium ++ sancti Evangélii")).toBe("Inítium ✠ sancti Evangélii");
    expect(cleanText("ópere: /:percutit sibi pectus:/ mea culpa")).toBe("ópere: (percutit sibi pectus) mea culpa");
  });
});

describe("reading a condition", () => {
  it("reads the letters of a condition", () => {
    expect(readCondition("!*D ")).toEqual({ condicio: ["defunctorum"] });
    expect(readCondition("!*nD")).toEqual({ condicio: ["non-defunctorum"] });
    expect(readCondition("!*S")).toEqual({ condicio: ["sollemnis"] });
    expect(readCondition("!*R")).toEqual({ condicio: ["lecta"] });
    expect(readCondition("!*SnD")).toEqual({ condicio: ["sollemnis", "non-defunctorum"] });
  });

  it("reads a script function as the condition it settles", () => {
    expect(readCondition("!*&GloriaM")).toEqual({ condicio: ["gloria"] });
    expect(readCondition("!*&Credo")).toEqual({ condicio: ["credo"] });
    expect(readCondition("!*&placeattibi")).toEqual({ condicio: [] });
  });

  it("reads a rubric after the condition on its line", () => {
    expect(readCondition("!*D In Missis Defunctorum dicit:  Requiescant in pace.")).toEqual({
      condicio: ["defunctorum"],
      rubrica: "In Missis Defunctorum dicit:  Requiescant in pace.",
    });
  });
});

const ORDO = [
  "&Vidiaquam",
  "",
  "# Incipit",
  "v. In nómine Patris, + et Fílii, et Spíritus Sancti. Amen.",
  "",
  "!*D ",
  "!In Missis Defunctorum omittitur Psalmus.",
  "",
  "# Kyrie",
  "S. Kýrie, eléison.",
  "",
  "!! Gloria",
  "!*&GloriaM",
  "v. Glória in excélsis Deo.",
  "",
  "# Offertorium",
  "&offertorium",
  "",
  "!*S",
  "# Incensatio",
  "v. Per intercessiónem beáti Michaélis.",
  "",
  "!Sacerdos lavat manus, dicens:",
  "v. Lavábo inter innocéntes manus meas.",
  "!*nD",
  "&Gloria",
  "",
  "!*nD",
  "v. Agnus Dei, qui tollis peccáta mundi: miserére nobis.",
  "v. Agnus Dei, qui tollis peccáta mundi: miserére nobis.",
  "v. Agnus Dei, qui tollis peccáta mundi: dona nobis pacem.",
  "!&AgnusHook",
  "",
  "# Conclusio",
  "&Ultimaev",
].join("\n");

describe("reading the Ordo", () => {
  const parts = readOrdo(ORDO);
  const { structure } = structureOf(parts);

  it("gives the parts in order, the propers and the prayers in their places", () => {
    expect(structure).toEqual([
      { segmenta: [{ preces: "asperges" }] },
      {
        titulus: "incipit",
        segmenta: [{ textus: "incipit-1" }, { textus: "incipit-2", condicio: ["defunctorum"] }],
      },
      { titulus: "kyrie", segmenta: [{ textus: "kyrie-1" }, { textus: "kyrie-2", condicio: ["gloria"] }] },
      { titulus: "offertorium", segmenta: [{ proprium: "offertorium" }] },
      { titulus: "incensatio", condicio: ["sollemnis"], segmenta: [{ textus: "incensatio-1" }] },
      {
        segmenta: [
          { textus: "offertorium-1" },
          { preces: "gloria-patri", condicio: ["non-defunctorum"] },
          { textus: "offertorium-2", preces: "agnus-dei", condicio: ["non-defunctorum"] },
        ],
      },
      {
        titulus: "conclusio",
        segmenta: [{ proprium: "ultima-evangelium", preces: "ultimum-evangelium" }],
      },
    ]);
  });

  it("gives a heading standing before a condition to the text under it", () => {
    const kyrie = parts.find((part) => part.title === "Kyrie")!;
    expect(kyrie.segments[1]!.lines![0]).toEqual({ titulus: "Gloria" });
  });

  it("matches a translation to the structure, segment by segment", () => {
    const { keys } = structureOf(parts);
    const translation = readOrdo(
      ORDO.replace("Kýrie, eléison.", "Heer, ontferm U over ons.").replace("# Kyrie", "#Kyrie"),
    );
    const { textus, tituli } = ordoTexts(parts, keys, translation);
    expect(textus["kyrie-1"]).toEqual([{ text: "Heer, ontferm U over ons.", persona: "S" }]);
    expect(tituli.kyrie).toBe("Kyrie");
  });

  it("files the Agnus Dei of Holy Thursday beside the one said otherwise", () => {
    const { keys } = structureOf(parts);
    const { textus } = ordoTexts(parts, keys, parts);
    expect(textus["offertorium-2-ter-miserere"]!.map((line) => ("text" in line ? line.text : ""))).toEqual([
      "Agnus Dei, qui tollis peccáta mundi: miserére nobis.",
      "Agnus Dei, qui tollis peccáta mundi: miserére nobis.",
      "Agnus Dei, qui tollis peccáta mundi: miserére nobis.",
    ]);
  });

  it("leaves out of a translation what it cannot be matched on", () => {
    const { keys } = structureOf(parts);
    const shorter = readOrdo(ORDO.replace("!*D \n!In Missis Defunctorum omittitur Psalmus.\n\n", ""));
    const { textus } = ordoTexts(parts, keys, shorter);
    expect(textus).not.toHaveProperty("incipit-2");
    expect(textus).toHaveProperty("kyrie-1");
  });
});

describe("aligning two lists", () => {
  it("pairs what agrees, in order", () => {
    expect(align(["a", "b", "c", "d"], ["a", "c", "x", "d"])).toEqual([
      [0, 0],
      [2, 1],
      [3, 3],
    ]);
  });
});

describe("the prayers the Ordo takes from elsewhere", () => {
  const prayers = readSections(
    [
      "[Gloria]",
      "V. Glória Patri.",
      "R. Sicut erat.",
      "",
      "[Dominus vobiscum]",
      "V. Dóminus vobíscum.",
      "R. Et cum spíritu tuo.",
      "",
      "[IteMissa]",
      "V. Ite, Missa est.",
      "R. Deo grátias.",
      "V. Ite, Missa est, allelúja, allelúja.",
      "R. Deo grátias, allelúja, allelúja.",
      "V. Benedicámus Dómino.",
      "R. Deo grátias.",
      "V. Requiéscant in pace.",
      "R. Amen.",
      "",
      "[Asperges me]",
      "# Asperges me",
      "Ant. Aspérges me.",
      "&Gloria",
    ].join("\r\n"),
  );

  it("gives each dismissal by its name", () => {
    const preces = precesOf(prayers, undefined);
    expect(preces["requiescant-in-pace"]).toEqual([
      { text: "Requiéscant in pace.", persona: "V" },
      { text: "Amen.", persona: "R" },
    ]);
    expect(preces["ite-missa-est-alleluia"]![0]).toEqual({ text: "Ite, Missa est, allelúja, allelúja.", persona: "V" });
  });

  it("says the Gloria Patri in the Asperges", () => {
    expect(precesOf(prayers, undefined)["asperges-me"]).toEqual([
      { text: "Ant. Aspérges me." },
      { text: "Glória Patri.", persona: "V" },
      { text: "Sicut erat.", persona: "R" },
    ]);
  });

  it("files the prefaces by name and the Communicantes of 1960", () => {
    const { prefationes, communicantes, hancigitur } = prefationesOf(
      readSections(
        [
          "[Adv_]",
          "v. Not in the 1962 Missal",
          "[Communis]",
          "!Communis",
          "v. Vere dignum.",
          "[C-common]",
          "v. Communicántes, et memóriam.",
          "[C-common1962]",
          "v. Communicántes, sed et beáti Joseph,",
          "[H-Pent]",
          "v. pro his quoque,",
        ].join("\n"),
      ),
    );
    expect(prefationes).toEqual({ communis: [{ text: "Vere dignum." }] });
    expect(communicantes).toEqual({ common: [{ text: "Communicántes, sed et beáti Joseph," }] });
    expect(hancigitur).toEqual({ pent: [{ text: "pro his quoque," }] });
  });
});

describe("helpers", () => {
  it("keys a heading", () => {
    expect(slug("Præfatio")).toBe("praefatio");
    expect(slug("Preparatio Communionis ")).toBe("preparatio-communionis");
  });

  it("reads a language's speaker letters as the Latin's", () => {
    expect(withSpeakers("P. The Lord be with you.\nS. And with thy spirit.\nA. Amen.\nV. x", { A: "O", P: "S", S: "M" })).toBe(
      "S. The Lord be with you.\nM. And with thy spirit.\nO. Amen.\nV. x",
    );
    expect(withSpeakers("S. Kýrie", undefined)).toBe("S. Kýrie");
  });

  it("repeats the second petition of the Agnus Dei as the third", () => {
    expect(withTerMiserere([{ text: "a" }, { rubrica: "r" }, { text: "b" }, { text: "c" }])).toEqual([
      { text: "a" },
      { rubrica: "r" },
      { text: "b" },
      { text: "b" },
    ]);
  });
});
