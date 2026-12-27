import { describe, expect, it } from "vitest";
import { calendarOf } from "./generate";
import { calendarAssets } from "../scripts/assets.mjs";
import { parseCalendarData } from "./parseCalendarData";
import { applyFerialMass } from "./ferias";
import { applyResumedSundays } from "./resumedSundays";
import { applyCommemorations } from "./commemorations";
import { loadCommemorationRules, loadVotiveCatalog } from "./loadAssets";
import { applyVotiveMasses, type VotiveMassRequest } from "./votive";
import { saysCredo, saysGloria } from "./ordo";
import type { Calendar, LiturgicalDay, WorkingDay } from "./types";

const assets = calendarAssets("assets", { days: false });
const generate = calendarOf(assets);
const YEAR = 2026; // Easter on 5 April, the Ascension on 14 May.

const base = generate({ year: YEAR });
const withVotives = (votiveMasses: VotiveMassRequest[], year = YEAR) =>
  generate({ year, votiveMasses });

const on = (calendar: Calendar, month: number, day: number): LiturgicalDay => calendar[month]![day]!;
const votiveDays = (calendar: Calendar) =>
  Object.entries(calendar).flatMap(([month, days]) =>
    Object.entries(days!)
      .filter(([, day]) => day?.votive)
      .map(([day]) => [Number(month), Number(day)] as const)
  );

describe("the catalogue of votive Masses", () => {
  it("loads, every class with its rule", () => {
    const catalog = loadVotiveCatalog(assets);
    expect(Object.keys(catalog.classes)).toEqual(["1", "2", "3", "4"]);
    expect(catalog.items["sanctorum-angelorum"]?.occurence).toEqual({ weekly: "feriaIII" });
  });
});

describe("votive Masses said on the days the rubrics give them", () => {
  it("says none unless asked for", () => {
    expect(votiveDays(base)).toEqual([]);
  });

  it("says the Sacred Heart on the first Friday, as a votive of the third class (n. 385b)", () => {
    const calendar = withVotives(["sacratissimi-cordis-domini-nostri-jesu-christi"]);
    const january2 = on(calendar, 1, 2);
    expect(january2).toMatchObject({
      id: "sacratissimi-cordis-domini-nostri-jesu-christi",
      liturgicalClass: 3,
      color: "white",
      votive: true,
    });
    // Every day taken is a first Friday, and was of the third or fourth class.
    for (const [month, day] of votiveDays(calendar)) {
      const date = new Date(YEAR, month - 1, day);
      expect(date.getDay()).toBe(5);
      expect(day).toBeLessThanOrEqual(7);
      expect(on(base, month, day).liturgicalClass).toBeGreaterThanOrEqual(3);
    }
  });

  it("says it on a Lenten feria, of the third class (n. 384), but not on Good Friday", () => {
    const calendar = withVotives(["sacratissimi-cordis-domini-nostri-jesu-christi"]);
    expect(on(base, 3, 6).liturgicalClass).toBe(3);
    expect(on(calendar, 3, 6).votive).toBe(true);
    expect(on(calendar, 4, 3).votive).toBeUndefined();
    expect(on(calendar, 4, 3).id).toBe(on(base, 4, 3).id);
  });

  it("says the votive of the angels on the Tuesdays of the fourth class alone (n. 387)", () => {
    const calendar = withVotives(["sanctorum-angelorum"]);
    const taken = votiveDays(calendar);
    expect(taken.length).toBeGreaterThanOrEqual(5);
    for (const [month, day] of taken) {
      expect(new Date(YEAR, month - 1, day).getDay()).toBe(2);
      expect(on(base, month, day).liturgicalClass).toBe(4);
    }
  });

  it("says the Mass of the rogations on the greater and lesser litanies (n. 346)", () => {
    const calendar = withVotives(["rogationum"]);
    expect(votiveDays(calendar)).toEqual([
      [4, 25],
      [5, 11],
      [5, 12],
      [5, 13],
    ]);
    // St Mark, of the second class, gives way to a votive of the second
    // class, and is commemorated (n. 343).
    expect(on(calendar, 4, 25).color).toBe("violet");
    expect(on(calendar, 4, 25).commemorations?.map((each) => each.id)).toEqual(["marci-evangelistae"]);
  });

  it("says the external solemnities on the Sundays they have by right (n. 358)", () => {
    const heart = "solemnitas-externa-sacratissimi-cordis-domini-nostri-jesu-christi";
    const rosary = "solemnitas-externa-sanctissimi-rosarii-beatae-mariae-virginis";
    const calendar = withVotives([heart, rosary]);
    expect(votiveDays(calendar)).toEqual([
      [6, 14],
      [10, 4],
    ]);
    expect(on(calendar, 6, 14)).toMatchObject({ id: heart, liturgicalClass: 2, color: "white" });
    expect(on(calendar, 10, 4)).toMatchObject({ id: rosary, liturgicalClass: 2, color: "white" });
  });

  it("says every votive that has days of its own on some of them", () => {
    const { items } = loadVotiveCatalog(assets);
    const withDays = Object.values(items).filter(({ occurence }) => occurence !== undefined);
    expect(withDays.length).toBeGreaterThan(5);
    for (const { id } of withDays) {
      expect(votiveDays(withVotives([id])).length, id).toBeGreaterThan(0);
    }
  });

  it("puts the Eternal High Priest on the first Saturday where asked (n. 385a)", () => {
    const calendar = withVotives([
      { id: "domini-nostri-jesu-christi-summi-et-aeterni-sacerdotis", weekday: "sabbato" },
      "immaculati-cordis-beatae-mariae-virginis",
    ]);
    for (const [month, day] of votiveDays(calendar)) {
      expect(new Date(YEAR, month - 1, day).getDay()).toBe(6);
      // Of one class, the one asked for first takes the day.
      expect(on(calendar, month, day).id).toBe("domini-nostri-jesu-christi-summi-et-aeterni-sacerdotis");
    }
  });
});

describe("votive Masses said on the dates asked for", () => {
  it("says a wedding Mass on its date, as a votive of the second class (n. 342j)", () => {
    const calendar = withVotives([{ id: "pro-sponso-et-sponsa", dates: ["2026-06-13"] }]);
    expect(votiveDays(calendar)).toEqual([[6, 13]]);
    expect(on(calendar, 6, 13)).toMatchObject({ id: "pro-sponso-et-sponsa", liturgicalClass: 2 });
  });

  it("never says the wedding Mass on a Sunday (n. 379)", () => {
    const calendar = withVotives([{ id: "pro-sponso-et-sponsa", dates: ["2026-06-14"] }]);
    expect(votiveDays(calendar)).toEqual([]);
  });

  it("reads a date as every year's, one year's, or one counted from Easter", () => {
    const calendar = withVotives([
      {
        id: "spiritus-sancti",
        liturgicalClass: 2,
        dates: ["17-06", "2026-06-18", "2027-06-19", new Date(2026, 5, 19), { date: "easter", difference: 64 }],
      },
    ]);
    expect(votiveDays(calendar)).toEqual([
      [6, 8],
      [6, 17],
      [6, 18],
      [6, 19],
    ]);
    expect(votiveDays(withVotives([{ id: "spiritus-sancti", liturgicalClass: 2, dates: ["17-06"] }], 2027))).toEqual([
      [6, 17],
    ]);
  });

  it("says the Mass of a feast as a votive (nn. 311, 314), in that feast's color", () => {
    const calendar = withVotives([{ id: "in-exaltatione-sanctae-crucis", dates: ["2026-06-09"] }]);
    expect(on(base, 6, 9).liturgicalClass).toBe(4);
    expect(on(calendar, 6, 9)).toMatchObject({
      id: "in-exaltatione-sanctae-crucis",
      liturgicalClass: 4,
      color: "red",
      votive: true,
    });
  });

  it("puts a higher class first, whatever the order asked: the Forty Hours over the first Friday", () => {
    const calendar = withVotives([
      "sacratissimi-cordis-domini-nostri-jesu-christi",
      { id: "sanctissimi-sacramenti", liturgicalClass: 2, dates: ["2026-01-02"] },
    ]);
    expect(on(calendar, 1, 2).id).toBe("sanctissimi-sacramenti");
    expect(on(calendar, 2, 6).id).toBe("sacratissimi-cordis-domini-nostri-jesu-christi");
  });

  it("does not say a votive of the first class on a day of nos. 1-8 (n. 328)", () => {
    const calendar = withVotives([
      { id: "sanctissimi-sacramenti", liturgicalClass: 1, dates: ["2026-02-18", "2026-02-19"] },
    ]);
    // Ash Wednesday, and the Thursday after it, a feria of the third class.
    expect(votiveDays(calendar)).toEqual([[2, 19]]);
  });
});

describe("what cannot be asked for", () => {
  it("refuses a votive it does not know", () => {
    expect(() => withVotives(["missa-de-nihilo"])).toThrow(/missa-de-nihilo/);
  });

  it("refuses a class the votive is not said as", () => {
    expect(() =>
      withVotives([{ id: "pro-sponso-et-sponsa", liturgicalClass: 4, dates: ["2026-06-13"] }])
    ).toThrow(/class 4/);
  });

  it("asks for dates where the rubrics give the votive no day", () => {
    expect(() => withVotives(["spiritus-sancti"])).toThrow(/dates/);
  });

  it("refuses a date that is none", () => {
    expect(() => withVotives([{ id: "spiritus-sancti", dates: ["31-02"] }])).toThrow(/31-02/);
    expect(() => withVotives([{ id: "spiritus-sancti", dates: ["June 2"] as never }])).toThrow(/June 2/);
  });
});

describe("a day a votive Mass is said on", () => {
  const settled = (requests: VotiveMassRequest[]) => {
    const calendar = parseCalendarData(assets, YEAR, []);
    applyResumedSundays(calendar, YEAR);
    applyFerialMass(calendar, YEAR);
    applyCommemorations(calendar, YEAR, loadCommemorationRules(assets));
    applyVotiveMasses(assets, calendar, YEAR, requests);
    return calendar;
  };

  it("keeps the Office of the day kept, and reads the votive's Mass", () => {
    const day = settled(["sacratissimi-cordis-domini-nostri-jesu-christi"])[2]![6]!;
    expect(day.officiumOf?.id).toBe(on(base, 2, 6).id);
    expect(day.proper).toEqual({ id: "sacratissimi-cordis-domini-nostri-jesu-christi", borrowed: true });
  });

  const commemorated = (requests: VotiveMassRequest[], month: number, day: number) =>
    settled(requests)[month]![day]!.commemorations.map((each) => each.id);

  it("commemorates the day it is said on, the feria of Lent as well (nn. 108e, 386b)", () => {
    const sacredHeart = "sacratissimi-cordis-domini-nostri-jesu-christi";
    expect(commemorated([sacredHeart], 2, 6)[0]).toBe(on(base, 2, 6).id);
    expect(commemorated([sacredHeart], 3, 6)).toEqual([
      on(base, 3, 6).id,
      "perpetuae-et-felicitatis-martyrum",
    ]);
  });

  it("commemorates nothing of the same Person or saint (n. 317)", () => {
    // Our Lady on Saturday, and the Immaculate Heart on the first Saturday.
    const heart = "immaculati-cordis-beatae-mariae-virginis";
    const saturdays = Object.entries(base).flatMap(([month, days]) =>
      Object.entries(days!).flatMap(([day, entry]) =>
        entry?.id?.startsWith("maria-in-sabbato") && Number(day) <= 7 ? [[Number(month), Number(day)] as const] : []
      )
    );
    expect(saturdays.length).toBeGreaterThan(0);
    for (const [month, day] of saturdays) {
      expect(commemorated([heart], month, day)).not.toContain(on(base, month, day).id);
    }
  });

  it("is not said on a greater day of the same Person: the Forty Hours on a Sunday (n. 317)", () => {
    const calendar = withVotives([
      { id: "sanctissimi-sacramenti", liturgicalClass: 2, dates: ["2026-06-14", "2026-09-14", "2026-06-15"] },
      { id: "spiritus-sancti", liturgicalClass: 2, dates: ["2026-08-30"] },
    ]);
    // Neither a Sunday nor the Exaltation of the Cross; a Mass of the Holy
    // Spirit may be said on a Sunday.
    expect(votiveDays(calendar)).toEqual([[6, 15], [8, 30]]);
    expect(on(calendar, 6, 14).collects).toBeUndefined();
  });
});

describe("the collect of a votive Mass the day impedes (n. 318)", () => {
  const collects = (request: VotiveMassRequest, month: number, day: number) =>
    on(withVotives([request]), month, day).collects?.map((each) => each.id);

  it("is added for a wedding on a Sunday, and on the greatest feasts as well (n. 380)", () => {
    const wedding = (date: `${number}-${number}-${number}`) => ({ id: "pro-sponso-et-sponsa", dates: [date] });
    expect(collects(wedding("2026-06-14"), 6, 14)).toEqual(["pro-sponso-et-sponsa"]);
    expect(collects(wedding("2026-12-25"), 12, 25)).toEqual(["pro-sponso-et-sponsa"]);
    expect(collects(wedding("2026-11-02"), 11, 2)).toBeUndefined();
    expect(collects(wedding("2026-04-04"), 4, 4)).toBeUndefined();
  });

  it("is added for another of the second class on a day of the first, but not on Christmas (n. 343c)", () => {
    const missions = (date: `${number}-${number}-${number}`) => ({ id: "pro-fidei-propagatione", dates: [date] });
    expect(collects(missions("2026-06-29"), 6, 29)).toEqual(["pro-fidei-propagatione"]);
    expect(collects(missions("2026-12-25"), 12, 25)).toBeUndefined();
  });

  it("is not added for one of the third class (n. 386d)", () => {
    expect(collects("sacratissimi-cordis-domini-nostri-jesu-christi", 4, 3)).toBeUndefined();
  });
});

describe("the mysteries that are never votive (nn. 308, 309)", () => {
  it.each(["in-epiphania-domini", "in-transfiguratione-domini-nostri-jesu-christi", "in-assumptione-beatae-mariae-virginis"])(
    "refuses %s",
    (id) => {
      expect(() => withVotives([{ id, dates: ["2026-06-09"] }])).toThrow(/never votive/);
    }
  );

  it("lets the Immaculate Conception be said", () => {
    const id = "in-conceptione-immaculata-beatae-mariae-virginis";
    expect(on(withVotives([{ id, dates: ["2026-06-09"] }]), 6, 9).id).toBe(id);
  });
});

describe("the Gloria and Credo of a votive Mass", () => {
  const votive = (liturgicalClass: 1 | 2 | 3 | 4, extra: Partial<WorkingDay> = {}) =>
    ({
      liturgicalClass,
      type: "feria",
      color: "white",
      season: "per-annum",
      commemorations: [],
      votive: { category: "mysteries-of-the-lord" },
      ...extra,
    }) as WorkingDay;
  const say = (entry: WorkingDay, date = new Date(2026, 5, 10)) => ({
    gloria: saysGloria({ entry, rule: new Set(["credo", "gloria"]), defunctorum: false, date }),
    credo: saysCredo({ entry, rule: new Set(["credo", "gloria"]), defunctorum: false, date }),
  });

  it("follows its class, not the rule of the feast it borrows", () => {
    expect(say(votive(1))).toEqual({ gloria: true, credo: true }); // 330a
    expect(say(votive(2))).toEqual({ gloria: true, credo: false }); // 343a
    expect(say(votive(2, { color: "violet" }))).toEqual({ gloria: false, credo: false });
    expect(say(votive(2), new Date(2026, 5, 14))).toEqual({ gloria: true, credo: true });
    expect(say(votive(3))).toEqual({ gloria: true, credo: false }); // 386a
    expect(say(votive(4))).toEqual({ gloria: false, credo: false }); // 389a, c
  });

  it("says the Gloria at the fourth class of the angels, and of Our Lady on a Saturday (n. 389a)", () => {
    expect(say(votive(4, { votive: { category: "angels" } })).gloria).toBe(true);
    const ofOurLady = votive(4, { votive: { category: "blessed-virgin-mary" } });
    expect(say(ofOurLady).gloria).toBe(false);
    expect(say(ofOurLady, new Date(2026, 5, 13)).gloria).toBe(true);
  });
});
