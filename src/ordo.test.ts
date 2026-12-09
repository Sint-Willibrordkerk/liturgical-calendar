import { describe, expect, it } from "vitest";
import { existsSync } from "fs";
import { calendarAssets, readLanguage } from "../scripts/assets.mjs";
import { calendarOf } from "./generate";
import type { Language } from "./language";
import type { LiturgicalDay, OrdoMissae, WorkingDay } from "./types";
import { communicantesOf, dismissalOf, ordoOf, prefaceOf, saysCredo, saysGloria } from "./ordo";

const EASTER_2026 = new Date(2026, 3, 5);

/** A day as the calendar settles it, with only what the Ordo reads. */
function day(fields: Partial<WorkingDay> & { date?: Date; rule?: string[] } = {}) {
  const { date = new Date(2026, 6, 8), rule = [], ...entry } = fields;
  const settled = {
    type: "feria",
    liturgicalClass: 4,
    season: "per-annum",
    color: "green",
    commemorations: [],
    mass: { introitus: { antiphon: { text: "Introit" } } },
    ...entry,
  } as WorkingDay;
  return {
    date,
    easter: EASTER_2026,
    entry: settled,
    rule: new Set(rule),
    defunctorum: settled.color === "black",
    passionis: settled.season === "passionis" && settled.type !== "festum",
  };
}

describe("the Gloria and the Credo", () => {
  it("says both on a Sunday after Pentecost", () => {
    const sunday = day({ type: "dominica", date: new Date(2026, 6, 12) });
    expect(saysGloria(sunday)).toBe(true);
    expect(saysCredo(sunday)).toBe(true);
  });

  it("says the Credo but not the Gloria on a Sunday of Advent", () => {
    const sunday = day({ type: "dominica", season: "adventus", date: new Date(2026, 11, 6) });
    expect(saysGloria(sunday)).toBe(false);
    expect(saysCredo(sunday)).toBe(true);
  });

  it("says the Gloria without the Credo on a feast of the third class", () => {
    const feast = day({ type: "festum", liturgicalClass: 3 });
    expect(saysGloria(feast)).toBe(true);
    expect(saysCredo(feast)).toBe(false);
  });

  it("says both on a feast of the second class, unless the day says otherwise", () => {
    expect(saysCredo(day({ type: "festum", liturgicalClass: 2 }))).toBe(true);
    expect(saysCredo(day({ type: "festum", liturgicalClass: 2, rule: ["non-credo"] }))).toBe(false);
  });

  it("says neither on a feria through the year, nor in a Requiem", () => {
    expect(saysGloria(day())).toBe(false);
    expect(saysCredo(day())).toBe(false);
    const requiem = day({ color: "black", rule: ["gloria"] });
    expect(saysGloria(requiem)).toBe(false);
  });

  it("says the Gloria on a feria of paschaltide", () => {
    expect(saysGloria(day({ season: "paschatis", date: new Date(2026, 3, 21) }))).toBe(true);
  });

  it("does not take the Gloria and Credo of the Sunday whose Mass a feria says", () => {
    const feria = day({ rule: ["gloria", "credo"], proper: { id: "dominica-vi-post-pentecosten", borrowed: true } });
    expect(saysGloria(feria)).toBe(false);
    expect(saysCredo(feria)).toBe(false);
  });

  it("takes what a feria's own Mass says", () => {
    expect(saysGloria(day({ season: "passionis", rule: ["gloria"] }))).toBe(true);
  });
});

describe("the preface", () => {
  it("is the Mass's own, with the feast of Our Lady it names", () => {
    expect(prefaceOf(day({ mass: { prefatio: "maria=transfixióne;" } }))).toEqual({
      name: "maria",
      feast: "transfixióne",
    });
  });

  it("is the season's where the Mass names none", () => {
    expect(prefaceOf(day({ season: "quadragesimae", date: new Date(2026, 2, 3) })).name).toBe("quad");
    expect(prefaceOf(day({ season: "passionis", date: new Date(2026, 2, 24) })).name).toBe("quad5");
    expect(prefaceOf(day({ season: "paschatis", date: new Date(2026, 3, 21) })).name).toBe("pasch");
    expect(prefaceOf(day({ date: new Date(2026, 11, 29) })).name).toBe("nat");
  });

  it("is the Trinity's on a Sunday, the common one on another day, and the Requiem's in a Requiem", () => {
    expect(prefaceOf(day({ type: "dominica", season: "adventus", date: new Date(2026, 11, 6) })).name).toBe(
      "trinitate",
    );
    expect(prefaceOf(day({ season: "adventus", date: new Date(2026, 11, 9) })).name).toBe("communis");
    expect(prefaceOf(day({ color: "black" })).name).toBe("defunctorum");
  });
});

describe("the parts that change with the season", () => {
  it("names the Communicantes of the season", () => {
    expect(communicantesOf(new Date(2026, 11, 25), EASTER_2026)).toBe("nat");
    expect(communicantesOf(new Date(2026, 0, 6), EASTER_2026)).toBe("epi");
    expect(communicantesOf(new Date(2026, 3, 11), EASTER_2026)).toBe("pasc");
    expect(communicantesOf(new Date(2026, 4, 14), EASTER_2026)).toBe("asc");
    expect(communicantesOf(new Date(2026, 4, 23), EASTER_2026)).toBe("pent");
    expect(communicantesOf(new Date(2026, 6, 8), EASTER_2026)).toBe("common");
  });

  it("names the dismissal", () => {
    expect(dismissalOf(day({ date: new Date(2026, 3, 8) }))).toBe("ite-missa-est-alleluia");
    expect(dismissalOf(day({ color: "black" }))).toBe("requiescant-in-pace");
    expect(dismissalOf(day({ rule: ["benedicamus-domino"] }))).toBe("benedicamus-domino");
    expect(dismissalOf(day())).toBe("ite-missa-est");
  });
});

describe("the Ordo of a day", () => {
  const structure = [
    { segmenta: [{ preces: "asperges" }] },
    {
      titulus: "incipit",
      segmenta: [{ textus: "incipit-1" }, { textus: "incipit-2", condicio: ["psalmus-judica"] }],
    },
    { titulus: "introitus", segmenta: [{ proprium: "introitus" }] },
    { titulus: "kyrie", segmenta: [{ textus: "kyrie-1" }, { textus: "kyrie-2", condicio: ["gloria"] }] },
    { titulus: "incensatio", condicio: ["sollemnis"], segmenta: [{ textus: "incensatio-1" }] },
    { segmenta: [{ textus: "offertorium-1" }, { preces: "gloria-patri", condicio: ["non-defunctorum"] }] },
    { titulus: "praefatio", segmenta: [{ preces: "prefatio" }] },
    {
      titulus: "conclusio",
      segmenta: [
        { preces: "ite-missa-est" },
        { proprium: "ultima-evangelium", preces: "ultimum-evangelium", condicio: ["ultimum-evangelium"] },
      ],
    },
  ];
  const line = (text: string) => [{ text }];
  const latin: Language = {
    code: "la",
    assets: {
      masspropers: {
        ordo: {
          tituli: { incipit: "Incipit", introitus: "Introitus", kyrie: "Kyrie", praefatio: "Præfatio", conclusio: "Conclusio", incensatio: "Incensatio" },
          textus: {
            "incipit-1": line("In nómine Patris"),
            "incipit-2": line("Júdica me, Deus"),
            "kyrie-1": line("Kýrie, eléison."),
            "kyrie-2": line("Glória in excélsis Deo."),
            "incensatio-1": line("Per intercessiónem"),
            "offertorium-1": line("Lavábo"),
          },
          preces: {
            "gloria-patri": line("Glória Patri."),
            "ite-missa-est": line("Ite, Missa est."),
            "requiescant-in-pace": line("Requiéscant in pace."),
            "ultimum-evangelium": line("Inítium sancti Evangélii"),
          },
          prefationes: {
            communis: line("Vere dignum."),
            maria: line("Et te in *Festivitáte* beátæ Maríæ"),
          },
        },
      },
    },
  };
  const dutch: Language = {
    code: "nl",
    assets: { masspropers: { ordo: { tituli: { kyrie: "Kyrie" }, textus: { "kyrie-1": line("Heer, ontferm U.") } } } },
  };
  const texts = (ordo: OrdoMissae | undefined) =>
    (ordo ?? []).flatMap((part) =>
      part.segmenta.map((segment) =>
        "proprium" in segment ? `[${segment.proprium}]` : segment.lineae.map((l) => ("text" in l ? l.text : "")).join(" "),
      ),
    );

  it("says the parts the day says, the propers in their places", () => {
    const ordo = ordoOf(structure, day({ type: "festum", liturgicalClass: 3 }), [latin]);
    expect(ordo?.map((part) => part.titulus)).toEqual(["Incipit", "Introitus", "Kyrie", "Præfatio", "Conclusio"]);
    expect(texts(ordo)).toEqual([
      "In nómine Patris",
      "Júdica me, Deus",
      "[introitus]",
      "Kýrie, eléison.",
      "Glória in excélsis Deo.",
      "Lavábo",
      "Glória Patri.",
      "Vere dignum.",
      "Ite, Missa est.",
      "Inítium sancti Evangélii",
    ]);
  });

  it("leaves out what a Requiem and Passiontide leave out", () => {
    expect(texts(ordoOf(structure, day({ color: "black" }), [latin]))).not.toContain("Júdica me, Deus");
    const passiontide = texts(ordoOf(structure, day({ season: "passionis" }), [latin]));
    expect(passiontide).not.toContain("Júdica me, Deus");
    expect(passiontide).not.toContain("Glória Patri.");
    expect(texts(ordoOf(structure, day({ color: "black" }), [latin]))).toContain("Requiéscant in pace.");
  });

  it("says the parts of a solemn Mass only when asked for one, under the part they interrupt", () => {
    const ordo = ordoOf(structure, day(), [latin], { sollemnis: true });
    expect(ordo?.map((part) => part.titulus)).toContain("Incensatio");
    expect(ordo?.find((part) => part.titulus === "Incensatio")?.segmenta).toHaveLength(3);
  });

  it("puts the feast of Our Lady in the Latin preface", () => {
    const ordo = ordoOf(structure, day({ type: "festum", mass: { prefatio: "maria=transfixióne;" } }), [latin]);
    expect(texts(ordo)).toContain("Et te in Transfixióne beátæ Maríæ");
  });

  it("omits a part the day omits", () => {
    const ordo = ordoOf(structure, day({ rule: ["omitte-incipit"] }), [latin]);
    expect(ordo?.map((part) => part.titulus)).not.toContain("Incipit");
  });

  it("says in the fallback what the language has no words for, and says so", () => {
    const ordo = ordoOf(structure, day(), [dutch, latin]);
    const kyrie = ordo?.find((part) => part.titulus === "Kyrie");
    expect(kyrie?.segmenta[0]).toEqual({ lineae: line("Heer, ontferm U.") });
    const incipit = ordo?.find((part) => part.titulus === "Incipit");
    expect(incipit?.fallback).toEqual({ titulus: "la" });
    expect(incipit?.segmenta[0]).toEqual({ lineae: line("In nómine Patris"), fallback: { lineae: "la" } });
  });
});

/**
 * The Ordo as the pipeline publishes it. Skipped where the propers have not
 * been generated; in CI they are, and a missing one fails `officium.published`.
 */
const GENERATED = ["assets/mass-propers/Ordo", "languages/la/assets/mass-propers/la", "languages/nl/assets/mass-propers/nl"];
describe.skipIf(!GENERATED.every((path) => existsSync(path)))("the Ordo as published", () => {
  const generate = calendarOf(calendarAssets("assets"));
  const la = readLanguage("languages/la") as Language;
  const nl = readLanguage("languages/nl") as Language;
  const dutch = generate({ year: 2026, languages: [nl, la], ordo: true });
  const latin = generate({ year: 2026, languages: [la], ordo: true });
  const days = Object.values(dutch).flatMap((month) => Object.values(month ?? {})) as LiturgicalDay[];
  const all = (day: LiturgicalDay) => JSON.stringify(day.ordo ?? []);

  it("gives a day with a Mass its Ordo, but not Good Friday nor Holy Saturday", () => {
    expect(dutch[4]![3]!.ordo).toBeUndefined();
    expect(dutch[4]![4]!.ordo).toBeUndefined();
    const withMass = days.filter((day) => day.mass !== undefined && day.ordo === undefined);
    expect(withMass.map((day) => day.id)).toEqual(["feria-sexta-in-passione-et-morte-domini"]);
  });

  it("says the Ordo in Dutch and Latin with the same segments, to set side by side", () => {
    for (const [month, byDay] of Object.entries(dutch)) {
      for (const [date, day] of Object.entries(byDay ?? {})) {
        const other = latin[Number(month)]![Number(date)]!;
        const shape = (ordo: OrdoMissae | undefined) =>
          (ordo ?? []).map((part) => part.segmenta.map((segment) => ("proprium" in segment ? segment.proprium : "lines")));
        expect(shape(day!.ordo), `${month}/${date}`).toEqual(shape(other.ordo));
      }
    }
  });

  it("says nothing in a fallback where the Dutch has its own words", () => {
    expect(days.filter((day) => all(day).includes('"fallback"')).map((day) => day.id)).toEqual([]);
  });

  it("carries no markup of the sources", () => {
    for (const day of days) expect(all(day), day.id).not.toMatch(/"(text|rubrica)":"[&$#@]|wait\d/);
  });

  it("says the Gloria and the Credo as the day says them", () => {
    const has = (day: LiturgicalDay, words: string) => all(day).includes(words);
    const gloria = "Eer aan God in den hoge";
    expect(has(dutch[12]![6]!, gloria)).toBe(false); // the second Sunday of Advent
    expect(has(dutch[12]![8]!, gloria)).toBe(true); // the Immaculate Conception
    expect(has(dutch[7]![12]!, gloria)).toBe(true); // a Sunday after Pentecost
    // The ferias the calendar names nothing for: Our Lady on Saturday says the Gloria.
    const ferias = days.filter((day) => day.type === "feria" && day.season === "per-annum" && day.id === undefined);
    expect(ferias.length).toBeGreaterThan(0);
    expect(ferias.filter((day) => has(day, gloria)).map((day) => day.id)).toEqual([]);
  });

  it("does not publish the rule the Ordo was settled with", () => {
    expect(days.some((day) => day.mass !== undefined && "regula" in day.mass)).toBe(false);
  });
});
