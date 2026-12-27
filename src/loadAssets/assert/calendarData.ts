import { z } from "zod";
import type {
  Admits,
  CalendarData,
  CalendarEntry,
  CalendarMap,
  CommemorationRules,
  LoadedCalendar,
  Matcher,
  Occurence,
  OccurenceType,
} from "../../types";
import { weekdays } from "../../constants";
import { dateStringSchema, liturgicalDateSchema, relativeDateSchema } from "./relativeDate";
import { maybeArraySchema, zRegex } from "./utils";
import { flattenCalendar } from "../flattenCalendar";
import { insertPropers, type LocalProper } from "../insertPropers";
import { problemsOf } from "../../calendarValidity";

const weekdayKeys = Object.keys(weekdays);

const occurenceTypeSchema: z.ZodType<OccurenceType> = zRegex(
  `!?(${weekdayKeys.join("|")})`,
  "occurence type",
);

export const occurenceSchema: z.ZodType<Occurence> = z.union([
  occurenceTypeSchema,
  relativeDateSchema,
  z.object({
    type: occurenceTypeSchema.optional(),
    start: liturgicalDateSchema.optional(),
    end: liturgicalDateSchema.optional(),
    date: liturgicalDateSchema.optional(),
    default: liturgicalDateSchema.optional(),
  }),
]);

/**
 * A day's id: a slug — lowercase, digits and hyphens — with `$count`, `$day`
 * or `$feria` where the date fills it in. It names the day; what the day is
 * called is the language's to say.
 */
export const idSchema = z
  .string()
  .regex(/^[a-z0-9$]+(?:-[a-z0-9$]+)*$/, "an id is a slug: lowercase, digits and hyphens");

/** Whom a day honours: slugs, as an id is (n. 112). */
const honoursSchema = z.array(idSchema);

/**
 * A day of a `calendar` map: an id, or an id with a color of its own or with
 * whom it honours.
 */
const calendarEntrySchema: z.ZodType<CalendarEntry> = z.union([
  idSchema,
  z
    .object({ id: idSchema, color: z.string().optional(), honours: honoursSchema.optional() })
    .strict(),
]);

const oneOrMany = <T extends z.ZodTypeAny>(schema: T) => z.union([schema, z.array(schema)]);

/**
 * A kind of day, by its own fields. Strict, so a field misspelt is refused
 * rather than never matching; its values are checked once merged.
 */
export const matcherSchema: z.ZodType<Matcher> = z
  .object({
    id: oneOrMany(z.string()).optional(),
    type: oneOrMany(z.string()).optional(),
    class: oneOrMany(z.number()).optional(),
    commemorated: oneOrMany(z.string()).optional(),
    "of-the-season": z.boolean().optional(),
    slot: oneOrMany(z.string()).optional(),
  })
  .strict();

export const admitsSchema: z.ZodType<Admits> = z
  .object({
    count: z.number().int().nonnegative().optional(),
    of: z.array(matcherSchema).optional(),
    "privileged-first": z.boolean().optional(),
  })
  .strict();

const commemorationRulesSchema: z.ZodType<CommemorationRules> = z
  .object({
    excludes: z.array(z.union([z.literal("honours"), z.tuple([matcherSchema, matcherSchema])])),
    order: z.array(z.union([matcherSchema, z.literal("precedence")])),
  })
  .strict();

const calendarMapSchema = z.record(
  dateStringSchema as z.ZodString,
  maybeArraySchema(calendarEntrySchema)
) as z.ZodType<CalendarMap>;

/** A local proper: its days, by the slot they fill and then by date. */
export const properSchema = z.record(z.string(), calendarMapSchema);

/**
 * The shape of a calendar: which fields it has, at any depth, and what kind of
 * value each holds. Any type, class, color or commemoration is taken here;
 * whether the calendar declares it is asked once the propers are in it, against
 * the calendar's own lists.
 */
export const calendarDataSchema: z.ZodType<CalendarData> = z.lazy(() =>
  z
    .object({
      "valid-types": z.array(z.string()).optional(),
      "valid-liturgical-classes": z.array(z.number()).optional(),
      "valid-commemorated": z.array(z.string()).optional(),
      "valid-colors": z.array(z.string()).optional(),
      commemorations: commemorationRulesSchema.optional(),

      id: idSchema.optional(),
      type: z.string().optional(),
      "liturgical-class": z.number().optional(),
      color: z.string().optional(),

      commemorated: z.string().optional(),
      admits: admitsSchema.optional(),
      "omitted-on": z.array(matcherSchema).optional(),
      honours: honoursSchema.optional(),
      "of-the-season": z.boolean().optional(),

      occurence: occurenceSchema.optional(),
      calendar: calendarMapSchema.optional(),
      slot: z.string().optional(),
      items: z.array(calendarDataSchema).optional(),
    })
    .strict()
);

/**
 * The calendar, its propers inserted and checked: its shape read, the
 * propers' days put in the slots they name, and every day then checked against
 * the lists the calendar declares.
 */
export function calendarSchema(propers: readonly LocalProper[]): z.ZodType<LoadedCalendar> {
  return calendarDataSchema
    .transform((data, ctx) => {
      const { calendar, problems } = insertPropers(data, propers);
      for (const message of problems) ctx.addIssue({ code: "custom", message });
      return { ...calendar, days: flattenCalendar(calendar) };
    })
    .superRefine((calendar, ctx) => {
      for (const message of problemsOf(calendar)) ctx.addIssue({ code: "custom", message });
    });
}
