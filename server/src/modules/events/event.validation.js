import { categories } from "../../../../shared/event-categories.js";
import { z } from "zod";
import { templates } from "../../../../shared/seat-layout.js";

const supported = new Set(Intl.supportedValuesOf("currency"));
const date = z.iso.datetime({ offset: true });
const integer = (min, max) => z.number().int().min(min).max(max);
const text = (max) => z.string().trim().min(1).max(max);
const field = (context, key, message) =>
  context.addIssue({ code: "custom", path: key.split("."), message });

const currencyCode = z
  .string()
  .refine(
    (value) => supported.has(value),
    "Enter a supported ISO currency code.",
  );
const optionalText = (max) => z.string().trim().max(max).optional();

export const metadataFields = z.strictObject({
  category: z.enum(Object.keys(categories)).nullish(),
  tags: z
    .array(text(30).normalize().toLowerCase())
    .max(10)
    .transform((tags) => [...new Set(tags)])
    .optional(),
  shortDescription: optionalText(240),
  city: optionalText(100),
  address: optionalText(240),
});

export const publishedMetadataInput = metadataFields.extend({
  description: text(3000),
  venue: text(160),
});

const eventFields = z.strictObject({
  ...metadataFields.shape,
  title: text(120),
  description: text(3000),
  venue: text(160),
  type: z.enum(Object.keys(templates)),
  startsAt: date,
  saleStartsAt: date,
  timeZone: text(100).refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return !/^[+-]/.test(value);
    } catch {
      return false;
    }
  }, "Enter an IANA time zone."),
  currency: currencyCode,
  tierPrices: z.record(z.string(), integer(0, 100_000_000)),
  isDemo: z.boolean().default(false),
  maxActive: integer(1, 500).default(10),
  overAdmitBuffer: integer(0, 500).default(2),
  maxSeatsPerUser: integer(1, 4).default(4),
  holdSeconds: integer(30, 1800).default(300),
  passSeconds: integer(60, 3600).default(600),
});

function checkEvent(input, context) {
  if (
    Date.parse(input.startsAt) - Date.parse(input.saleStartsAt) <
    24 * 60 * 60_000
  ) {
    field(
      context,
      "saleStartsAt",
      "Sale start must be at least 24 hours before the event starts.",
    );
  }
  const tiers = templates[input.type].tiers;
  for (const tier of tiers) {
    if (!Object.hasOwn(input.tierPrices, tier))
      field(context, `tierPrices.${tier}`, "Enter a price for this tier.");
  }
  if (Object.keys(input.tierPrices).some((tier) => !tiers.includes(tier))) {
    field(
      context,
      "tierPrices",
      "Prices must match the selected layout's tiers.",
    );
  }
}

export const createEventInput = eventFields.superRefine(checkEvent);
const draftRevision = integer(0, Number.MAX_SAFE_INTEGER);
export const editEventInput = eventFields
  .extend({ revision: draftRevision })
  .superRefine(checkEvent);
export const publishEventInput = z.strictObject({ revision: draftRevision });
export const eventId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid event ID.");
export const pageInput = z.strictObject({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(12),
});

const queryPrice = z
  .string()
  .regex(/^\d{1,9}$/)
  .transform(Number)
  .pipe(integer(0, 100_000_000));
export const discoveryInput = pageInput
  .extend({
    q: text(100).optional(),
    category: z.enum(Object.keys(categories)).optional(),
    city: text(100).optional(),
    from: date.optional(),
    until: date.optional(),
    minPrice: queryPrice.optional(),
    maxPrice: queryPrice.optional(),
    currency: currencyCode.optional(),
    sort: z.enum(["date", "price", "recent"]).default("date"),
    featured: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
    upcoming: z.literal("true").optional(),
  })
  .superRefine((value, context) => {
    if (
      value.from &&
      value.until &&
      Date.parse(value.from) >= Date.parse(value.until)
    )
      field(context, "until", "Choose an end after the start.");
    if (value.minPrice > value.maxPrice)
      field(context, "maxPrice", "Maximum price must be at least the minimum.");
  });

const website = z
  .url({ protocol: /^https$/ })
  .max(250)
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return value.startsWith("https://") && !url.username && !url.password;
  });
export const profileInput = z.strictObject({
  displayName: text(100),
  bio: z.string().trim().max(500).default(""),
  website: z.union([z.literal(""), website]).default(""),
});
export const publicProfileId = z.uuid();
export const featuredInput = z.strictObject({ featured: z.boolean() });
