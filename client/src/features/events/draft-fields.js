import { templates } from "../../../../shared/seat-layout.js";
import { currencyDigits, toMinor } from "./presentation.js";

export const steps = [
  "Event details",
  "Venue & schedule",
  "Seating & prices",
  "Photographs",
  "Review & publish",
];
export const stepKeys = ["details", "schedule", "seating", "photos", "review"];
export const settings = [
  ["maxActive", "Active checkout limit", 10, 1, 500],
  ["overAdmitBuffer", "Admission buffer", 2, 0, 500],
  ["maxSeatsPerUser", "Seats per attendee", 4, 1, 4],
  ["holdSeconds", "Hold duration (seconds)", 300, 30, 1800],
  ["passSeconds", "Pass duration (seconds)", 600, 60, 3600],
];

function localDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(+date - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function initialDraft(event = {}) {
  const currency = event.currency ?? "INR";
  return {
    title: event.title ?? "",
    category: event.category ?? "",
    tags: (event.tags ?? []).join(", "),
    shortDescription: event.shortDescription ?? "",
    description: event.description ?? "",
    isDemo: event.isDemo ?? false,
    venue: event.venue ?? "",
    city: event.city ?? "",
    address: event.address ?? "",
    timeZone:
      event.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    startsAt: localDate(event.startsAt),
    saleStartsAt: localDate(event.saleStartsAt),
    type: event.type ?? "cinema",
    currency,
    ...Object.fromEntries(
      Object.entries(event.tierPrices ?? {}).map(([key, value]) => [
        "tierPrices." + key,
        String(value / 10 ** currencyDigits(currency)),
      ]),
    ),
    ...Object.fromEntries(
      settings.map(([name, , initial]) => [name, event[name] ?? initial]),
    ),
  };
}
const supported = new Set(Intl.supportedValuesOf("currency"));
export function minorPrices(draft) {
  return Object.fromEntries(
    templates[draft.type].tiers.map((tier) => [
      tier,
      supported.has(draft.currency)
        ? toMinor(draft["tierPrices." + tier] ?? "", draft.currency)
        : null,
    ]),
  );
}
function tags(draft) {
  return draft.tags
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}
export function fieldStep(name) {
  if (
    [
      "venue",
      "city",
      "address",
      "timeZone",
      "startsAt",
      "saleStartsAt",
    ].includes(name)
  )
    return 1;
  if (
    name.startsWith("tierPrices") ||
    ["type", "currency", ...settings.map(([key]) => key)].includes(name)
  )
    return 2;
  return 0;
}
export function draftErrors(draft) {
  const errors = {};
  for (const [key, label] of [
    ["title", "an event title"],
    ["description", "a description"],
    ["venue", "a venue"],
  ])
    if (!draft[key].trim()) errors[key] = "Enter " + label + ".";
  if (tags(draft).length > 10 || tags(draft).some((tag) => tag.length > 30))
    errors.tags = "Use up to ten tags of 30 characters each.";
  for (const key of ["startsAt", "saleStartsAt"])
    if (!Number.isFinite(Date.parse(draft[key])))
      errors[key] = "Choose a date and time.";
  if (Date.parse(draft.startsAt) - Date.parse(draft.saleStartsAt) < 86400000)
    errors.saleStartsAt =
      "Schedule the sale at least 24 hours before the event.";
  try {
    if (!draft.timeZone.trim() || /^[+-]/.test(draft.timeZone))
      throw new RangeError();
    new Intl.DateTimeFormat("en", { timeZone: draft.timeZone });
  } catch {
    errors.timeZone = "Enter an IANA time zone, such as Asia/Kolkata.";
  }
  if (!supported.has(draft.currency))
    errors.currency = "Enter a supported three-letter currency code.";
  else
    for (const [tier, price] of Object.entries(minorPrices(draft)))
      if (price === null)
        errors["tierPrices." + tier] = "Enter a valid amount for this tier.";
  for (const [name, , , min, max] of settings)
    if (
      draft[name] === "" ||
      !Number.isInteger(Number(draft[name])) ||
      draft[name] < min ||
      draft[name] > max
    )
      errors[name] = `Enter a whole number from ${min} to ${max}.`;
  return errors;
}
export function draftPayload(draft) {
  const {
    title,
    description,
    venue,
    category,
    shortDescription,
    city,
    address,
    type,
    currency,
    timeZone,
    isDemo,
  } = draft;
  return {
    title,
    description,
    venue,
    category: category || null,
    shortDescription,
    city,
    address,
    type,
    currency,
    timeZone,
    isDemo,
    tags: tags(draft),
    tierPrices: minorPrices(draft),
    startsAt: new Date(draft.startsAt).toISOString(),
    saleStartsAt: new Date(draft.saleStartsAt).toISOString(),
    ...Object.fromEntries(
      settings.map(([name]) => [name, Number(draft[name])]),
    ),
  };
}
