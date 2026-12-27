import { beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "fs";
import { calendarAssets, readLanguage } from "../scripts/assets.mjs";
import { calendarOf, dayOf, massCheckOf, massesOf } from "./generate";
import { loadCommons, loadDeadCatalog, loadVotiveCatalog, hasDay } from "./loadAssets";
import type { Language, OrdoMissae } from "./index";
import type { MassChoice } from "./masses";

/**
 * The Masses said by choice, as the published packages say them.
 *
 * It reads what `pnpm pipeline && pnpm copy-mass-propers` writes, and is skipped
 * where that has not run.
 */
const GENERATED = [
  "assets/mass-propers/Commune",
  "languages/la/assets/mass-propers/la",
  "languages/nl/assets/mass-propers/nl",
];
const generated = GENERATED.every((path) => existsSync(path));
/** The published files are some megabytes of YAML: seconds to read, more on a busy machine. */
const READING = 60_000;
// In CI the propers are generated before the tests run, so there a missing one
// is a failure: these tests never pass by being skipped.
if (!generated && process.env.CI) {
  throw new Error(`The propers are not generated: ${GENERATED.filter((path) => !existsSync(path)).join(", ")}`);
}

describe.skipIf(!generated)("the Masses said by choice as published", () => {
  let assets: ReturnType<typeof calendarAssets>;
  let la: Language;
  let nl: Language;
  const propers = ["neerlandia/ultrajectum", "fsspx"];
  const say = (date: string, mass?: MassChoice, languages = [nl, la]) =>
    dayOf(assets)({ date, propers, languages, ordo: true, ...(mass && { mass }) });
  const said = (ordo: OrdoMissae | undefined) => JSON.stringify(ordo);

  beforeAll(() => {
    assets = calendarAssets("assets");
    la = readLanguage("languages/la") as Language;
    nl = readLanguage("languages/nl") as Language;
  }, READING);

  it("finds every Mass the catalogues name but those the sources do not hold", () => {
    const votives = Object.values(loadVotiveCatalog(assets).items).flatMap(({ mass }) =>
      mass === undefined ? [] : typeof mass === "string" ? [mass] : mass.map(({ id }) => id)
    );
    const dead = Object.values(loadDeadCatalog(assets).items).flatMap(({ masses }) => masses);
    const missing = [...votives, ...dead, ...Object.keys(loadCommons(assets))].filter((id) => !hasDay(assets, id));
    expect([...new Set(missing)]).toEqual(["missa-in-die-obitus-seu-depositionis", "missa-in-anniversario-defunctorum"]);
    for (const id of Object.keys(loadVotiveCatalog(assets).certainPlaces)) {
      expect(hasDay(assets, id, "aliquibus locis"), id).toBe(true);
    }
  });

  it("says All Souls by its first Mass (n. 404a), with its collect, and any of its three", () => {
    const allSouls = say("2027-11-02");
    expect(allSouls.id).toBe("in-commemoratione-omnium-fidelium-defunctorum-11-02");
    expect(allSouls.mass?.lectio).toMatchObject({ ref: "1 Cor 15:51-57" });
    expect(allSouls.mass?.oratio?.text).toBeTruthy();
    const third = say("2027-11-02", {
      kind: "day",
      id: "in-commemoratione-omnium-fidelium-defunctorum-ad-tertiam-missam",
      color: "violet",
    });
    expect(third).toMatchObject({ title: "Allerzielen, derde Mis", color: "violet" });
    // Still a Mass of the dead, whatever it wears (n. 351b).
    expect(said(third.ordo)).toContain("Requiéscant in pace".slice(0, 6));
  });

  it("gives no celebration the collect of another kept that day, nor one that leaves its saint unnamed", () => {
    // Where the source's variants of a day were not told apart, a saint only
    // commemorated has the Mass of the feast that took the day.
    for (const year of [2026, 2027]) {
      const calendar = calendarOf(assets)({ year, propers, languages: [la] });
      for (const [month, days] of Object.entries(calendar)) {
        for (const [date, day] of Object.entries(days!)) {
          const collects = [day!, ...(day!.commemorations ?? [])]
            .filter(({ type }) => type === "festum")
            .flatMap(({ mass }) => mass?.oratio?.text ?? []);
          expect(new Set(collects).size, `${year}-${month}-${date}`).toBe(collects.length);
          expect(collects.filter((text) => /\bN\./.test(text)), `${year}-${month}-${date}`).toEqual([]);
        }
      }
    }
  });

  it("finds the Masses filed under another name than the calendar's", () => {
    // The Ascension, the Sacred Heart, and St Hilarion, commemorated on a feria.
    for (const date of ["2027-05-06", "2027-06-04"]) expect(say(date).mass?.introitus, date).toBeTruthy();
    const hilarion = say("2027-10-21", { kind: "festive", id: "hilarionis" }, [la]);
    expect(hilarion.mass?.oratio?.text).toContain("Hilariónis Abbátis");
  });

  it("says a common of a saint whose Mass it does not hold, by his name", () => {
    const barbara = { kind: "votive", id: "barbarae-virginis-et-martyris", liturgicalClass: 4 } as const;
    const formularies = (on: string) =>
      massesOf(assets)({ date: on, propers, languages: [nl, la] }).masses.find(({ id }) => id === barbara.id)
        ?.formularies;
    const on = "2027-06-15";
    expect(formularies(on)?.[0]).toMatchObject({ id: barbara.id, texts: false });
    expect(formularies(on)?.slice(1).every(({ texts }) => texts)).toBe(true);
    // In red alone, and out of paschaltide.
    expect(formularies(on)?.map(({ id }) => id)).toContain("commune-virginis-et-martyris-loquebar");
    expect(formularies(on)?.map(({ id }) => id)).not.toContain("commune-abbatum-os-justi");
    for (const { id } of formularies(on) ?? []) {
      expect(massCheckOf(assets)({ date: on, propers, mass: { ...barbara, formulary: id } }), id).toEqual({
        allowed: true,
      });
    }

    const said = say(on, {
      ...barbara,
      formulary: "commune-virginis-et-martyris-loquebar",
      saint: { name: { la: "Bárbaræ", nl: "Barbara" } },
    });
    expect(said).toMatchObject({ id: barbara.id, color: "red", title: expect.stringContaining("Barbara") });
    expect(said.mass?.oratio?.text).toContain("Barbara");
    // Without one chosen it says none, rather than another saint's.
    expect(say(on, barbara)).toMatchObject({ id: barbara.id, chosen: "votive" });
    expect(say(on, barbara).mass).toBeUndefined();
    // In Latin he still goes by his own title, whichever Mass is said.
    const title = "S. Barbaræ Virginis et Martyris";
    expect(say(on, barbara, [la]).title).toBe(title);
    expect(say(on, { ...barbara, formulary: "commune-virginis-et-martyris-loquebar" }, [la]).title).toBe(title);
    // One whose Mass it holds keeps to it (n. 305).
    expect(
      massCheckOf(assets)({
        date: "2027-10-21",
        propers,
        mass: { kind: "festive", id: "hilarionis", formulary: "commune-abbatum-os-justi" },
      })
    ).toMatchObject({ reason: "formulary" });
  });

  it("says each of the three Masses of Christmas by its own texts", () => {
    const epistles = ["in-nativitate-domini-in-nocte", "in-nativitate-domini-in-aurora", "in-die-nativitatis-domini"].map(
      (id) => (say("2027-12-25", { kind: "day", id }).mass?.lectio as { ref?: string }).ref
    );
    expect(new Set(epistles).size).toBe(3);
    expect(epistles).not.toContain(undefined);
  });

  it("puts the saint's name in the common, in the language each text is said in (n. 305b)", () => {
    const blaise: MassChoice = {
      kind: "festive",
      formulary: "commune-unius-martyris-pontificis-statuit",
      saint: { title: { nl: "H. Blasius" }, name: { nl: "Blasius", la: "Blásii" } },
    };
    const dutch = say("2027-06-15", blaise);
    expect(dutch.title).toBe("H. Blasius");
    expect(dutch.mass?.oratio?.text).toContain("Blasius");
    const latin = say("2027-06-15", blaise, [la]);
    expect(latin.mass?.oratio?.text).toContain("Blásii");
    expect(JSON.stringify(latin.mass)).not.toMatch(/\bN\./);
  });

  it("says a festive Mass with the Gloria and without the Creed, a fourth-class votive with neither", () => {
    const gloria = "Glória in excélsis";
    const credo = "Credo in unum";
    const festive = said(say("2027-06-15", { kind: "festive", id: "viti-modesti-atque-crescentiae-martyrum" }, [la]).ordo);
    expect(festive).toContain(gloria);
    expect(festive).not.toContain(credo);
    const votive = said(say("2027-06-15", { kind: "votive", id: "passionis-domini-nostri-jesu-christi" }, [la]).ordo);
    expect(votive).not.toContain(gloria);
    expect(votive).not.toContain(credo);
  });

  it("says the Mass of Our Lady of the part of the year (n. 309a)", () => {
    const mass = (date: string) => say(date, { kind: "votive", id: "beatae-mariae-virginis", liturgicalClass: 2 }).mass?.title;
    expect(mass("2027-12-13")).toContain("Advent");
    expect(mass("2027-04-14")).not.toBe(mass("2027-06-15"));
  });

  it("titles every Mass it offers, and says which have no texts", () => {
    const { masses, commons } = massesOf(assets)({ date: "2027-06-15", propers, languages: [nl] });
    expect(masses.filter(({ title }) => !title)).toEqual([]);
    expect(commons.every(({ title, texts }) => title && texts)).toBe(true);
    const withTexts = (id: string) => masses.find((mass) => mass.id === id)?.formularies.some(({ texts }) => texts);
    expect(withTexts("missa-cotidiana-defunctorum")).toBe(true);
    expect(withTexts("pro-sponso-et-sponsa")).toBe(false);
  });
});
