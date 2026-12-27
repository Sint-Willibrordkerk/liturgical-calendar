import { z } from "zod";
import type {
  CommonMass,
  DeadCatalog,
  LiturgicalClass,
  MassOfPeriod,
  VotiveCatalog,
  VotiveMatcher,
  VotiveOccurence,
  Weekday,
} from "../../types";
import { colors, liturgicalClasses, seasons, weekdays } from "../../constants";
import { admitsSchema, idSchema, matcherSchema, occurenceSchema } from "./calendarData";
import { liturgicalDateSchema } from "./relativeDate";

const weekdaySchema = z.enum(Object.keys(weekdays) as [Weekday, ...Weekday[]]);
const classSchema = z.union(
  liturgicalClasses.map((each) => z.literal(each)) as unknown as [
    z.ZodLiteral<LiturgicalClass>,
    z.ZodLiteral<LiturgicalClass>,
  ]
);

const oneOrMany = <T extends z.ZodTypeAny>(schema: T) => z.union([schema, z.array(schema)]);

/** A day by its own fields, as the calendar matches one, or by its weekday or its season. */
const votiveMatcherSchema: z.ZodType<VotiveMatcher> = z.union([
  matcherSchema,
  z.object({ weekday: oneOrMany(weekdaySchema) }).strict(),
  z.object({ season: oneOrMany(z.enum(seasons)) }).strict(),
]);

const massOfPeriodSchema: z.ZodType<MassOfPeriod> = z
  .object({ id: idSchema, start: liturgicalDateSchema, end: liturgicalDateSchema })
  .strict() as unknown as z.ZodType<MassOfPeriod>;

const votiveOccurenceSchema: z.ZodType<VotiveOccurence> = z.union([
  z.object({ monthly: oneOrMany(weekdaySchema) }).strict(),
  z.object({ weekly: weekdaySchema }).strict(),
  occurenceSchema,
  z.array(occurenceSchema),
]);

const classRuleSchema = z
  .object({
    "on-days-of-class": z.array(classSchema),
    "excluded-on": z.array(votiveMatcherSchema).optional(),
  })
  .strict();

const itemSchema = z
  .object({
    category: z.string(),
    rubric: z.union([z.string(), z.number()]).transform(String),
    classes: z.array(classSchema).min(1),
    color: z.enum(colors),
    mass: z.union([idSchema, z.array(massOfPeriodSchema)]).optional(),
    honours: z.array(idSchema).optional(),
    solemnity: z.literal(true).optional(),
    admits: admitsSchema.optional(),
    occurence: votiveOccurenceSchema.optional(),
    "excluded-on": z.array(votiveMatcherSchema).optional(),
    "collect-excluded-on": z.array(votiveMatcherSchema).optional(),
  })
  .strict();

const byClass = <T extends z.ZodTypeAny>(schema: T) =>
  z.object({ 1: schema, 2: schema, 3: schema, 4: schema }).strict();

/** The rules of the classes, as the calendar reads them. */
function classRulesOf(
  classes: z.infer<ReturnType<typeof byClass<typeof classRuleSchema>>>
): VotiveCatalog["classes"] {
  return Object.fromEntries(
    Object.entries(classes).map(([key, rule]) => [
      key,
      { onDaysOfClass: rule["on-days-of-class"], excludedOn: rule["excluded-on"] ?? [] },
    ])
  ) as VotiveCatalog["classes"];
}

/**
 * `votive.yml`, checked and keyed into a catalogue: every item of a category
 * the file declares, every class with its rule.
 */
export const votiveCatalogSchema: z.ZodType<VotiveCatalog> = z
  .object({
    classes: byClass(classRuleSchema),
    admits: byClass(admitsSchema),
    "valid-categories": z.array(z.string()),
    "collect-excluded-on": z.array(votiveMatcherSchema),
    "mysteries-of-our-lady": z.array(idSchema),
    "certain-places": z.record(idSchema, z.enum(colors)),
    items: z.record(idSchema, itemSchema),
  })
  .strict()
  .superRefine((data, ctx) => {
    for (const [id, item] of Object.entries(data.items)) {
      if (!data["valid-categories"].includes(item.category)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", id, "category"],
          message: `${item.category} is not among the valid categories`,
        });
      }
    }
  })
  .transform((data) => ({
    classes: classRulesOf(data.classes),
    admits: data.admits as VotiveCatalog["admits"],
    collectExcludedOn: data["collect-excluded-on"],
    mysteriesOfOurLady: data["mysteries-of-our-lady"],
    certainPlaces: data["certain-places"],
    items: Object.fromEntries(
      Object.entries(data.items).map(([id, item]) => [
        id,
        {
          id,
          category: item.category as VotiveCatalog["items"][string]["category"],
          rubric: item.rubric,
          classes: item.classes,
          color: item.color,
          ...(item.mass !== undefined && { mass: item.mass }),
          ...(item.honours !== undefined && { honours: item.honours }),
          ...(item.solemnity && { solemnity: true }),
          ...(item.admits !== undefined && { admits: item.admits }),
          ...(item.occurence !== undefined && { occurence: item.occurence }),
          excludedOn: item["excluded-on"] ?? [],
          ...(item["collect-excluded-on"] !== undefined && {
            collectExcludedOn: item["collect-excluded-on"],
          }),
        },
      ])
    ),
  })) as unknown as z.ZodType<VotiveCatalog>;

/** `defunctorum.yml`, checked and keyed into a catalogue, every class with its rule. */
export const deadCatalogSchema: z.ZodType<DeadCatalog> = z
  .object({
    classes: byClass(classRuleSchema),
    items: z.record(
      idSchema,
      z
        .object({
          rubric: z.number().transform(String),
          class: classSchema,
          masses: z.array(idSchema).min(1),
          "masses-on-all-souls": z.array(idSchema).min(1).optional(),
          "octave-of-all-souls": z.literal(true).optional(),
        })
        .strict()
    ),
  })
  .strict()
  .transform((data) => ({
    classes: classRulesOf(data.classes),
    items: Object.fromEntries(
      Object.entries(data.items).map(([id, item]) => [
        id,
        {
          id,
          rubric: item.rubric,
          liturgicalClass: item.class,
          masses: item.masses,
          ...(item["masses-on-all-souls"] !== undefined && {
            massesOnAllSouls: item["masses-on-all-souls"],
          }),
          ...(item["octave-of-all-souls"] && { octaveOfAllSouls: true }),
        },
      ])
    ),
  })) as unknown as z.ZodType<DeadCatalog>;

/** `commons.yml`, checked and keyed: each Mass of the commons with its colors. */
export const commonsSchema: z.ZodType<Record<string, CommonMass>> = z
  .record(
    idSchema,
    z.object({ colors: z.array(z.enum(colors)).min(1), paschaltide: z.boolean().optional() }).strict()
  )
  .transform((data) =>
    Object.fromEntries(Object.entries(data).map(([id, common]) => [id, { id, ...common }]))
  ) as unknown as z.ZodType<Record<string, CommonMass>>;
