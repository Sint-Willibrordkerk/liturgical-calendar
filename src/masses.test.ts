import { describe, expect, it } from "vitest";
import { calendarOf, dayOf, massCheckOf, massesOf } from "./generate";
import { calendarAssets } from "../scripts/assets.mjs";
import { loadCalendar, loadCommons, loadDeadCatalog, loadPropers, loadVotiveCatalog } from "./loadAssets";
import type { MassChoice } from "./masses";
import type { MassKind, VotiveMatcher } from "./types";
import { asList } from "./utils";

/**
 * What may be said on a date, and what comes of saying it, by the days alone:
 * no propers and no language are needed to weigh a choice.
 */
const assets = calendarAssets("assets", { days: false });
const generateDay = dayOf(assets);
const massesOn = massesOf(assets);
const checkMass = massCheckOf(assets);
const propers = ["neerlandia/ultrajectum", "fsspx"];

const day = (date: string, mass?: MassChoice) => generateDay({ date, propers, ...(mass && { mass }) });
const verdict = (date: string, mass: MassChoice) => checkMass({ date, mass, propers });
const offered = (date: string, kind: MassKind) =>
  massesOn({ date, propers }).masses.filter((mass) => mass.kind === kind);
const ids = (date: string, kind: MassKind) => offered(date, kind).map(({ id }) => id);

describe("the festive Masses (n. 302)", () => {
  it("offers a feast of the third class another of its rank impedes, and not one below it (n. 302a)", () => {
    // Utrecht keeps St Lidwina, who impedes St Justin; the martyrs commemorated
    // with them are of the fourth class.
    expect(day("2027-04-14").id).toBe("liduinae-virginis");
    expect(offered("2027-04-14", "festive")).toMatchObject([
      { id: "justini-martyris", rubric: "302a", colors: ["red"], liturgicalClasses: [3] },
    ]);
    expect(verdict("2027-04-14", { kind: "festive", id: "tiburtii-valeriani-et-maximi-martyrum" })).toEqual({
      allowed: false,
      reason: "day",
      collectAdded: false,
    });
  });

  it("commemorates the feast that impeded it, as it would have been", () => {
    const said = day("2027-04-14", { kind: "festive", id: "justini-martyris" });
    expect(said).toMatchObject({ id: "justini-martyris", type: "festum", color: "red", liturgicalClass: 3, chosen: "festive" });
    expect(said.votive).toBeUndefined();
    expect(said.commemorations?.map(({ id }) => id)).toEqual([
      "liduinae-virginis",
      "tiburtii-valeriani-et-maximi-martyrum",
    ]);
  });

  it("does not offer a feast that a feria of the third class impedes (n. 303a)", () => {
    expect(day("2026-03-06").commemorations?.map(({ id }) => id)).toContain("perpetuae-et-felicitatis-martyrum");
    expect(ids("2026-03-06", "festive")).toEqual([]);
  });

  it("offers what a day of the fourth class commemorates, and it alone is then said (n. 302b)", () => {
    expect(day("2027-06-15")).toMatchObject({ liturgicalClass: 4, type: "feria" });
    const [vitus] = ids("2027-06-15", "festive");
    expect(vitus).toMatch(/^viti/);
    const said = day("2027-06-15", { kind: "festive", id: vitus! });
    expect(said).toMatchObject({ id: vitus, type: "festum", color: "red" });
    expect(said.commemorations).toBeUndefined();
  });

  it("is festive that day and not votive (n. 306)", () => {
    const [vitus] = ids("2027-06-15", "festive");
    expect(ids("2027-06-15", "votive")).not.toContain(vitus);
    expect(verdict("2027-06-15", { kind: "votive", id: vitus! })).toMatchObject({ reason: "festive" });
  });

  it("says a saint of the Martyrology by a common, on a day of the fourth class alone (nn. 302c, 305b)", () => {
    const xenia: MassChoice = {
      kind: "festive",
      formulary: "commune-virginis-non-martyris-dilexisti",
      saint: { title: { nl: "H. Xenia" }, name: { nl: "Xenia" } },
    };
    expect(day("2027-06-15", xenia)).toMatchObject({ title: "H. Xenia", type: "festum", color: "white" });
    expect(verdict("2027-06-16", xenia)).toEqual({
      allowed: day("2027-06-16").liturgicalClass === 4,
      ...(day("2027-06-16").liturgicalClass !== 4 && { reason: "day", collectAdded: false }),
    });
    expect(verdict("2027-04-14", xenia)).toMatchObject({ allowed: false, reason: "day" });
    expect(verdict("2027-06-15", { kind: "festive" })).toMatchObject({ allowed: false, reason: "formulary" });
  });
});

describe("the votive Masses (n. 306)", () => {
  it("offers each class where its days admit it (nn. 328, 341, 384, 387)", () => {
    const classes = (date: string, id: string) =>
      offered(date, "votive").find((mass) => mass.id === id)?.liturgicalClasses;
    // A feria of the fourth class, a feast of the third, a Sunday, All Souls.
    expect(classes("2027-06-15", "spiritus-sancti")).toEqual([4, 2, 1]);
    expect(classes("2027-04-14", "spiritus-sancti")).toEqual([2, 1]);
    expect(classes("2027-06-13", "spiritus-sancti")).toEqual([2, 1]);
    expect(classes("2027-11-02", "spiritus-sancti")).toBeUndefined();
  });

  it("says the third class of the Sacred Heart on the first Friday alone (n. 385b)", () => {
    const heart = { kind: "votive", id: "sacratissimi-cordis-domini-nostri-jesu-christi", liturgicalClass: 3 } as const;
    expect(verdict("2027-03-05", heart)).toEqual({ allowed: true });
    expect(verdict("2027-03-12", heart)).toMatchObject({ reason: "day" });
  });

  it("says a votive in the first of its classes the day admits, where none is asked for", () => {
    const heart: MassChoice = { kind: "votive", id: "sacratissimi-cordis-domini-nostri-jesu-christi" };
    expect(day("2027-03-05", heart)).toMatchObject({ id: heart.id, liturgicalClass: 3 });
    expect(day("2027-06-15", heart)).toMatchObject({ id: heart.id, liturgicalClass: 4 });
  });

  it("says every votive it offers without a class being asked for", () => {
    for (const date of ["2027-06-15", "2027-04-14", "2027-06-13", "2027-03-05"]) {
      for (const id of ids(date, "votive")) {
        expect(verdict(date, { kind: "votive", id }), `${date} ${id}`).toEqual({ allowed: true });
      }
    }
  });

  it("lets the High Priest be said on the first Thursday or the first Saturday (n. 385a)", () => {
    const priest = {
      kind: "votive",
      id: "domini-nostri-jesu-christi-summi-et-aeterni-sacerdotis",
      liturgicalClass: 3,
    } as const;
    // The first days of October 2026.
    expect(verdict("2026-10-01", priest)).toEqual({ allowed: true });
    expect(verdict("2026-10-03", priest)).toEqual({ allowed: true });
    expect(verdict("2026-10-10", priest)).toMatchObject({ reason: "day" });
  });

  it("wears the day's color at the fourth class, but violet and black neither give nor take it (n. 323)", () => {
    const colors = (date: string, id: string) => offered(date, "votive").find((mass) => mass.id === id)?.colors;
    expect(colors("2027-06-15", "spiritus-sancti")).toEqual(["red", "green"]);
    expect(colors("2027-06-15", "pro-pace")).toEqual(["violet"]);
    expect(colors("2027-06-13", "spiritus-sancti")).toEqual(["red"]);
    expect(day("2027-06-15", { kind: "votive", id: "spiritus-sancti", color: "green" }).color).toBe("green");
    expect(verdict("2027-06-15", { kind: "votive", id: "pro-pace", color: "green" })).toMatchObject({ reason: "color" });
  });

  it("offers no mystery of the life of the Lord or of Our Lady (nn. 308, 309)", () => {
    expect(verdict("2027-06-15", { kind: "votive", id: "in-epiphania-domini" })).toMatchObject({ reason: "mystery" });
    const votives = ids("2027-06-15", "votive");
    expect(votives).not.toContain("in-assumptione-beatae-mariae-virginis");
    expect(votives).toContain("in-conceptione-immaculata-beatae-mariae-virginis");
  });

  it("offers each Mass once", () => {
    for (const kind of ["festive", "votive", "solemnity", "dead"] as const) {
      const all = ids("2027-06-15", kind);
      expect(new Set(all).size).toBe(all.length);
    }
  });

  it("goes before a votive the year asks for on the same date", () => {
    const asked = calendarOf(assets)({
      year: 2027,
      votiveMasses: ["sacratissimi-cordis-domini-nostri-jesu-christi"],
      masses: [{ date: "2027-03-05", kind: "votive", id: "spiritus-sancti", liturgicalClass: 2 }],
    });
    expect(asked[3]![5]!.id).toBe("spiritus-sancti");
    expect(asked[2]![5]).toMatchObject({ votive: true });
    expect(asked[2]![5]!.chosen).toBeUndefined();
  });

  it("adds a wedding's collect to the Sunday it is not said on (n. 380)", () => {
    const wedding: MassChoice = { kind: "votive", id: "pro-sponso-et-sponsa" };
    expect(verdict("2027-06-13", wedding)).toEqual({ allowed: false, reason: "day", collectAdded: true });
    const sunday = day("2027-06-13", wedding);
    expect(sunday.type).toBe("dominica");
    expect(sunday.chosen).toBeUndefined();
    expect(sunday.collects?.map(({ id }) => id)).toEqual(["pro-sponso-et-sponsa"]);
  });
});

describe("the external solemnity of a feast (n. 356)", () => {
  it("is said on a Sunday of the second class, which it commemorates, with the feast's color", () => {
    const john: MassChoice = { kind: "solemnity", id: "in-nativitate-s-joannis-baptistae" };
    expect(day("2027-06-20", john)).toMatchObject({
      id: "in-nativitate-s-joannis-baptistae",
      liturgicalClass: 2,
      votive: true,
      chosen: "solemnity",
      commemorations: [{ type: "dominica" }],
    });
    // Not on a Sunday of the first class, nor on the feast's own day.
    expect(verdict("2027-03-07", john)).toMatchObject({ reason: "day" });
    expect(verdict("2027-06-24", john)).toMatchObject({ reason: "day" });
  });

  it("is offered by right on its own Sunday alone (n. 358), and as one asked for on others", () => {
    const right = "solemnitas-externa-sacratissimi-cordis-domini-nostri-jesu-christi";
    // The third Sunday after Pentecost, the next, and a weekday.
    expect(ids("2027-06-06", "votive")).toContain(right);
    for (const date of ["2027-06-13", "2027-06-15"]) {
      expect(ids(date, "votive"), date).not.toContain(right);
      expect(ids(date, "solemnity"), date).toContain("sacratissimi-cordis-domini-nostri-jesu-christi-pent02-5");
    }
  });

  it("may be of a mystery of the Lord, and does not then commemorate the Sunday (n. 112b)", () => {
    // Corpus Christi, on 27 May in 2027, on the Sunday after.
    const corpus: MassChoice = { kind: "solemnity", id: "festum-sanctissimi-corporis-christi" };
    const said = day("2027-05-30", corpus);
    expect(said.id).toBe("festum-sanctissimi-corporis-christi");
    expect(said.commemorations).toBeUndefined();
  });
});

describe("the Masses of the dead (nn. 390-423)", () => {
  const dead = (date: string) => ids(date, "dead");
  const allowed = (date: string, id: string) => verdict(date, { kind: "dead", id }).allowed;

  it("says a funeral on a Sunday of the second class, but on no greater one, nor a holy day (n. 406)", () => {
    expect(allowed("2027-06-13", "missa-exsequialis")).toBe(true);
    // Laetare, Easter, the Epiphany, SS Peter and Paul, Holy Thursday.
    for (const date of ["2027-03-07", "2027-03-28", "2027-01-06", "2027-06-29", "2027-03-25"]) {
      expect(allowed(date, "missa-exsequialis"), date).toBe(false);
    }
    // The Monday of Easter week, Ash Wednesday and All Souls are not among them.
    for (const date of ["2027-03-29", "2027-02-10", "2027-11-02"]) {
      expect(allowed(date, "missa-exsequialis"), date).toBe(true);
    }
  });

  it("offers the three Masses of All Souls for a funeral on that day (n. 408)", () => {
    expect(offered("2027-11-02", "dead")).toMatchObject([
      { id: "missa-exsequialis", formularies: [{}, {}, {}] },
    ]);
  });

  it("says those of the second class on no Sunday and no day of the first (n. 411)", () => {
    expect(allowed("2027-12-28", "missa-pro-die-obitus")).toBe(true);
    expect(allowed("2027-06-13", "missa-pro-die-obitus")).toBe(false);
    expect(allowed("2027-06-29", "missa-pro-die-obitus")).toBe(false);
  });

  it("says those of the third class on days of the third and fourth (n. 416)", () => {
    expect(allowed("2027-04-14", "missa-in-anniversario-defunctorum")).toBe(true);
    expect(allowed("2027-12-28", "missa-in-anniversario-defunctorum")).toBe(false);
  });

  it("counts eight days from All Souls, from the Monday where it falls on a Sunday (n. 422)", () => {
    const octave = "missa-defunctorum-infra-octavam-omnium-fidelium-defunctorum";
    // In 2027 All Souls is kept on 2 November, a Tuesday; in 2025 on Monday the 3rd.
    expect(dead("2027-11-08")).toContain(octave);
    expect(verdict("2027-11-10", { kind: "dead", id: octave })).toMatchObject({ reason: "day" });
    expect(dead("2025-11-10")).toContain(octave);
  });

  it("says the daily Mass on a feria of the fourth class outside Christmastide (n. 423)", () => {
    const daily = "missa-cotidiana-defunctorum";
    expect(allowed("2027-06-15", daily)).toBe(true);
    expect(allowed("2027-04-14", daily)).toBe(false);
    // 4 January, a feria of the fourth class.
    expect(day("2027-01-04").liturgicalClass).toBe(4);
    expect(allowed("2027-01-04", daily)).toBe(false);
  });

  it("commemorates nothing, in black (n. 391)", () => {
    const said = day("2027-04-14", { kind: "dead", id: "missa-in-anniversario-defunctorum" });
    expect(said).toMatchObject({ color: "black", chosen: "dead", liturgicalClass: 3 });
    expect(said.commemorations).toBeUndefined();
  });

  it("takes the first Mass of All Souls for a priest (n. 394), and no other", () => {
    const first = "in-commemoratione-omnium-fidelium-defunctorum-ad-primam-missam";
    expect(verdict("2027-06-15", { kind: "dead", id: "missa-exsequialis", formulary: first })).toEqual({ allowed: true });
    expect(
      verdict("2027-06-15", { kind: "dead", id: "missa-exsequialis", formulary: "missa-cotidiana-defunctorum" })
    ).toMatchObject({ reason: "formulary" });
  });
});

describe("the day's own Masses", () => {
  it("offers the three of Christmas and of All Souls (n. 403), and says the one chosen", () => {
    expect(ids("2027-12-25", "day")).toHaveLength(3);
    expect(ids("2027-11-02", "day")).toHaveLength(3);
    const night = day("2027-12-25", { kind: "day", id: "in-nativitate-domini-in-nocte" });
    expect(night).toMatchObject({ id: "in-nativitate-domini-in-nocte", type: "festum", liturgicalClass: 1 });
  });

  it("wears rose on Laetare where chosen, and on no other Sunday (n. 131)", () => {
    expect(day("2027-03-07", { kind: "day", color: "rose" })).toMatchObject({ color: "rose", chosen: "day" });
    expect(verdict("2027-02-28", { kind: "day", color: "rose" })).toMatchObject({ reason: "color" });
  });
});

describe("a choice the rubrics do not allow", () => {
  it("is not said, and the day keeps its own Mass", () => {
    const plain = day("2027-03-28");
    expect(day("2027-03-28", { kind: "votive", id: "spiritus-sancti" })).toEqual(plain);
    expect(day("2027-03-28", { kind: "votive", id: "missa-de-nihilo" })).toEqual(plain);
  });

  it("refuses a date that is none", () => {
    expect(() => day("2027-02-30")).toThrow(/2027-02-30/);
  });
});

describe("what is offered", () => {
  it("is what may be said: every option is allowed as it stands, all year", () => {
    // A day of each class, in and out of each season.
    for (const date of ["2027-01-04", "2027-02-10", "2027-03-05", "2027-04-14", "2027-06-13", "2027-08-15", "2027-12-08"]) {
      const { masses } = massesOn({ date, propers });
      for (const { kind, id, liturgicalClasses, colors } of masses) {
        const [liturgicalClass] = liturgicalClasses;
        for (const color of colors) {
          expect(
            verdict(date, { kind, id, color, ...(kind === "votive" && { liturgicalClass: liturgicalClass! }) }),
            `${date} ${kind} ${id} ${color}`
          ).toEqual({ allowed: true });
        }
      }
    }
  });

  it("offers the commons of paschaltide in it, and the others out of it", () => {
    const commons = (date: string) => massesOn({ date, propers }).commons.map(({ id }) => id);
    expect(commons("2027-04-14")).toContain("commune-unius-martyris-pontificis-tempore-paschali");
    expect(commons("2027-04-14")).not.toContain("commune-unius-martyris-pontificis-statuit");
    expect(commons("2027-06-15")).toContain("commune-unius-martyris-pontificis-statuit");
  });
});

/** An id the rules name but no day has would never match, and exclude nothing. */
describe("the days the rules name", () => {
  const known = new Set(
    loadCalendar(assets, propers.map((name) => loadPropers(assets, name))).days.map(({ id }) => id)
  );
  const slots = new Set(JSON.stringify(assets.files["calendar1962.yml"]).match(/(?<="slot":")[^"]+/g));
  const votive = loadVotiveCatalog(assets);
  const dead = loadDeadCatalog(assets);
  const matchers: VotiveMatcher[] = [
    ...Object.values(votive.classes).flatMap((rule) => rule.excludedOn),
    ...Object.values(dead.classes).flatMap((rule) => rule.excludedOn),
    ...votive.collectExcludedOn,
    ...Object.values(votive.items).flatMap((item) => [...item.excludedOn, ...(item.collectExcludedOn ?? [])]),
  ];

  it("are days of the calendar, and slots of it", () => {
    expect(matchers.flatMap(({ id }) => asList(id)).filter((id) => !known.has(id))).toEqual([]);
    expect(matchers.flatMap(({ slot }) => asList(slot)).filter((slot) => !slots.has(slot))).toEqual([]);
    expect(votive.mysteriesOfOurLady.filter((id) => !known.has(id))).toEqual([]);
  });

  it("give every common a color", () => {
    expect(Object.values(loadCommons(assets)).every(({ colors }) => colors.length > 0)).toBe(true);
  });
});
