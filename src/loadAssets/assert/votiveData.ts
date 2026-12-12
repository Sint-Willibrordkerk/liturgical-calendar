import { z } from "zod";
import type { LiturgicalClass, VotiveCatalog, VotiveMatcher, VotiveOccurence, Weekday } from "../../types";
import { colors, liturgicalClasses, weekdays } from "../../constants";
import { idSchema, matcherSchema, occurenceSchema } from "./calendarData";

const weekdaySchema = z.enum(Object.keys(weekdays) as [Weekday, ...Weekday[]]);
const classSchema = z.union(
  liturgicalClasses.map((each) => z.literal(each)) as unknown as [
    z.ZodLiteral<LiturgicalClass>,
    z.ZodLiteral<LiturgicalClass>,
  ]
);

/** A day by its own fields, as the calendar matches one, or by its weekday. */
const votiveMatcherSchema: z.ZodType<VotiveMatcher> = z.union([
  matcherSchema,
  z.object({ weekday: z.union([weekdaySchema, z.array(weekdaySchema)]) }).strict(),
]);

const votiveOccurenceSchema: z.ZodType<VotiveOccurence> = z.union([
  z.object({ monthly: weekdaySchema }).strict(),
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

const admitsSchema = z
  .object({
    count: z.number().int().nonnegative().optional(),
    of: z.array(matcherSchema).optional(),
  })
  .strict();

const itemSchema = z
  .object({
    category: z.string(),
    rubric: z.union([z.string(), z.number()]).transform(String),
    classes: z.array(classSchema).min(1),
    color: z.enum(colors),
    mass: idSchema.optional(),
    occurence: votiveOccurenceSchema.optional(),
    "excluded-on": z.array(votiveMatcherSchema).optional(),
  })
  .strict();

const byClass = <T extends z.ZodTypeAny>(schema: T) =>
  z.object({ 1: schema, 2: schema, 3: schema, 4: schema }).strict();

/**
 * `votive.yml`, checked and keyed into a catalogue: every item of a category
 * the file declares, every class with its rule.
 */
export const votiveCatalogSchema: z.ZodType<VotiveCatalog> = z
  .object({
    classes: byClass(classRuleSchema),
    admits: byClass(admitsSchema),
    "valid-categories": z.array(z.string()),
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
    classes: Object.fromEntries(
      Object.entries(data.classes).map(([key, rule]) => [
        key,
        { onDaysOfClass: rule["on-days-of-class"], excludedOn: rule["excluded-on"] ?? [] },
      ])
    ) as VotiveCatalog["classes"],
    admits: data.admits as VotiveCatalog["admits"],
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
          ...(item.occurence !== undefined && { occurence: item.occurence }),
          excludedOn: item["excluded-on"] ?? [],
        },
      ])
    ),
  })) as unknown as z.ZodType<VotiveCatalog>;
