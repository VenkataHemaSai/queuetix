import { categoryIcons } from "./EventCards.jsx";
import { useId, useRef, useState, useEffect } from "react";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { categories } from "../../../../shared/event-categories.js";
import { Button, Choice, Field, IconButton } from "../../design/components.jsx";
import { Dialog } from "../../design/overlays.jsx";
import {
  currencyDigits,
  formatPrice,
  localDayBoundary,
  toMinor,
} from "./presentation.js";
import { useDebouncedChange } from "./useDebouncedChange.js";

const filterKeys = [
  "category",
  "city",
  "date",
  "fromDate",
  "toDate",
  "min",
  "max",
  "currency",
  "featured",
];
const dates = {
  today: "Today",
  tomorrow: "Tomorrow",
  weekend: "This weekend",
  custom: "Custom range",
};
const supportedCurrencies = new Set(Intl.supportedValuesOf("currency"));
const valueOf = (params, key) => params.get(key) ?? "";
const price = (value, currency) =>
  supportedCurrencies.has(currency) ? toMinor(value, currency) : null;

export function discoveryQuery(params, page) {
  const result = new URLSearchParams({ page });
  for (const key of ["q", "category", "city", "sort", "featured", "currency"]) {
    if (params.get(key)) result.set(key, params.get(key));
  }
  const currency = params.get("currency") || "INR";
  for (const [key, value] of [
    [
      "from",
      params.has("fromDate")
        ? (localDayBoundary(params.get("fromDate")) ?? "invalid")
        : "",
    ],
    [
      "until",
      params.has("toDate")
        ? (localDayBoundary(params.get("toDate"), true) ?? "invalid")
        : "",
    ],
    [
      "minPrice",
      params.has("min")
        ? (price(params.get("min"), currency) ?? "invalid")
        : "",
    ],
    [
      "maxPrice",
      params.has("max")
        ? (price(params.get("max"), currency) ?? "invalid")
        : "",
    ],
  ]) {
    if (value !== "") result.set(key, value);
  }
  return result.toString();
}

function shortcut(value, clock = new Date()) {
  if (value === "custom") return { date: value };
  if (!value) return { date: "", fromDate: "", toDate: "" };
  const day = clock.getDay();
  const first =
    value === "weekend"
      ? day === 0
        ? -1
        : 6 - day
      : Number(value === "tomorrow");
  function date(offset) {
    const local = new Date(
      clock.getFullYear(),
      clock.getMonth(),
      clock.getDate() + offset,
    );
    return [
      local.getFullYear(),
      String(local.getMonth() + 1).padStart(2, "0"),
      String(local.getDate()).padStart(2, "0"),
    ].join("-");
  }
  return {
    date: value,
    fromDate: date(first),
    toDate: date(first + Number(value === "weekend")),
  };
}

function selectedDate(params) {
  const preset = params.get("date");
  const from = params.get("fromDate");
  const to = params.get("toDate");
  if (preset === "custom") return preset;
  if (Object.hasOwn(dates, preset)) {
    const range = shortcut(preset);
    if (from === range.fromDate && to === range.toDate) return preset;
  }
  return from || to ? "custom" : "";
}

export function filterChips(params) {
  const { category, city, fromDate, toDate, min, max, currency, featured } =
    Object.fromEntries(params);
  const date = selectedDate(params);
  const range = [fromDate && "From " + fromDate, toDate && "Through " + toDate]
    .filter(Boolean)
    .join(" · ");
  const currencyCode = currency || "INR";
  const money = (value) => {
    const minor = price(value, currencyCode);
    return minor === null ? value : formatPrice(minor, currencyCode);
  };
  return [
    category && {
      label: categories[category] || category,
      clear: { category: "" },
    },
    city && { label: city, clear: { city: "" } },
    (date || range) && {
      label: (date !== "custom" && dates[date]) || range || dates.custom,
      clear: { date: "", fromDate: "", toDate: "" },
    },
    (min || max) && {
      label:
        (min && max
          ? money(min) + "–" + money(max)
          : min
            ? "From " + money(min)
            : "Up to " + money(max)) +
        " " +
        currencyCode,
      clear: { min: "", max: "" },
    },
    currency && { label: currency, clear: { currency: "", min: "", max: "" } },
    featured && {
      label: featured === "true" ? "Featured only" : "Standard listings",
      clear: { featured: "" },
    },
  ].filter(Boolean);
}

const clearFilters = Object.fromEntries(filterKeys.map((key) => [key, ""]));
const categoryOptions = [["", "All categories"], ...Object.entries(categories)];
const compactCategories = categoryOptions.slice(0, 7);

function FilterSection({ label, open, children, id }) {
  return (
    <details id={id} className="qt-filter-section" open={open || undefined}>
      <summary>
        {label}
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="qt-filter-section-body">{children}</div>
    </details>
  );
}

function Radios({ name, label, selected, items, onChange }) {
  return (
    <fieldset className="qt-filter-options">
      <legend className="sr-only">{label}</legend>
      {items.map(([value, title]) => {
        const Icon = label === "Category" ? categoryIcons[value] : null;
        return (
          <label key={value}>
            <input
              type="radio"
              name={name}
              value={value}
              checked={selected === value}
              onChange={() => onChange(value)}
            />
            {Icon && <Icon size={15} aria-hidden="true" />}
            <span>{title}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

function CityFilter({ city, update, draft }) {
  const [input, setInput] = useState(city);
  useEffect(() => {
    setInput((value) => (value.trim() === city ? value : city));
  }, [city]);
  const commit = useDebouncedChange(
    (value) => update({ city: value.trim() }),
    city,
  );
  return (
    <Field
      label="City"
      name="city"
      placeholder="Enter a city"
      maxLength={100}
      value={input}
      onChange={(event) => {
        const value = event.target.value;
        setInput(value);
        if (draft) update({ city: value });
        else commit(value);
      }}
    />
  );
}

function PriceFilter({ params, update, draft, errors, onInvalidPrice }) {
  const currency = valueOf(params, "currency");
  const code = supportedCurrencies.has(currency) ? currency : "INR";
  const min = valueOf(params, "min");
  const max = valueOf(params, "max");
  const [bounds, setBounds] = useState({ min, max });
  const [precise, setPrecise] = useState(Boolean(min || max || currency));
  const [inputError, setInputError] = useState("");
  useEffect(() => {
    setBounds({ min, max });
  }, [min, max]);
  const commit = useDebouncedChange(
    update,
    JSON.stringify([min, max, currency]),
  );
  const label = (value) =>
    formatPrice((value && price(value, code)) || 0, code);
  const endpoint = Math.min(
    100_000_000 / 10 ** currencyDigits(code),
    Math.max(10_000, Number(min) || 0, Number(max) || 0),
  );
  function change(key, value) {
    const next = { ...bounds, [key]: value };
    setBounds(next);
    const lower = next.min === "" ? 0 : price(next.min, code);
    const upper = next.max === "" ? Infinity : price(next.max, code);
    if (lower === null || upper === null || lower > upper) {
      commit();
      onInvalidPrice?.(true);
      setInputError(
        "Enter valid amounts with a maximum at least as high as the minimum.",
      );
      return;
    }
    setInputError("");
    onInvalidPrice?.(false);
    if (draft) update(next);
    else commit(next);
  }
  return (
    <>
      <p className="qt-price-caption">
        {label(bounds.min)} – {bounds.max ? label(bounds.max) : "Any maximum"}{" "}
        <span>{code}</span>
      </p>
      <label className="qt-price-range">
        <span>Minimum</span>
        <input
          type="range"
          min="0"
          max={endpoint}
          step="1"
          value={Number(bounds.min) || 0}
          aria-label="Minimum price slider"
          aria-valuetext={label(bounds.min)}
          onChange={(event) =>
            change("min", Number(event.target.value).toFixed(0))
          }
        />
      </label>
      <label className="qt-price-range">
        <span>Maximum</span>
        <input
          type="range"
          min="0"
          max={endpoint}
          step="1"
          value={bounds.max === "" ? endpoint : Number(bounds.max) || 0}
          aria-label="Maximum price slider"
          aria-valuetext={bounds.max ? label(bounds.max) : "Any maximum"}
          onChange={(event) =>
            change("max", Number(event.target.value).toFixed(0))
          }
        />
      </label>
      {inputError && !precise && (
        <p role="alert" className="qt-field-error">
          {inputError}
        </p>
      )}
      <button
        className="qt-filter-text"
        type="button"
        aria-expanded={precise}
        onClick={() => setPrecise(!precise)}
      >
        {precise ? "Hide exact amounts" : "Set exact amounts"}
      </button>
      {precise && (
        <div className="qt-price-fields">
          <Field
            label="Minimum price"
            name="min"
            inputMode="decimal"
            maxLength={12}
            value={bounds.min}
            error={errors?.minPrice}
            onChange={(event) => change("min", event.target.value)}
          />
          <Field
            label="Maximum price"
            name="max"
            inputMode="decimal"
            maxLength={12}
            value={bounds.max}
            error={inputError || errors?.maxPrice}
            onChange={(event) => change("max", event.target.value)}
          />
          <Field
            label="Currency"
            name="currency"
            maxLength={3}
            key={currency}
            defaultValue={currency}
            placeholder="INR"
            error={errors?.currency}
            onBlur={(event) => {
              const value = event.currentTarget.value.toUpperCase().trim();
              if (value !== currency) {
                commit();
                setInputError("");
                onInvalidPrice?.(false);
                update({ currency: value, min: "", max: "" });
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
          />
        </div>
      )}
    </>
  );
}

function FilterFields({ params, update, errors, draft, onInvalidPrice }) {
  const group = useId();
  const category = valueOf(params, "category");
  const [expanded, setExpanded] = useState(false);
  const showAll = expanded;
  const selectedExtra = categoryOptions
    .slice(compactCategories.length)
    .find(([value]) => value === category);
  const date = selectedDate(params);
  return (
    <>
      <FilterSection label="Category" open>
        <Radios
          name={group + "category"}
          label="Category"
          selected={category}
          items={
            showAll
              ? categoryOptions
              : selectedExtra
                ? [...compactCategories, selectedExtra]
                : compactCategories
          }
          onChange={(category) => update({ category })}
        />
        <button
          type="button"
          className="qt-filter-text qt-categories-expand"
          aria-expanded={showAll}
          onClick={() => setExpanded(!expanded)}
        >
          {showAll ? "Show fewer categories" : "Show all categories"}
        </button>
      </FilterSection>
      <FilterSection
        label="Location"
        id={draft ? undefined : "discovery-filter-location"}
        open={!draft || Boolean(params.get("city"))}
      >
        <CityFilter
          city={valueOf(params, "city")}
          update={update}
          draft={draft}
        />
      </FilterSection>
      <FilterSection
        label="Date"
        id={draft ? undefined : "discovery-filter-date"}
        open={Boolean(date)}
      >
        <Radios
          name={group + "date"}
          label="Date"
          selected={date}
          items={[["", "Any date"], ...Object.entries(dates)]}
          onChange={(value) => update(shortcut(value))}
        />
        {date === "custom" && (
          <div className="qt-date-fields">
            <Field
              label="From date"
              type="date"
              value={valueOf(params, "fromDate")}
              error={errors?.from}
              onChange={(event) => update({ fromDate: event.target.value })}
            />
            <Field
              label="Through date"
              type="date"
              value={valueOf(params, "toDate")}
              error={errors?.until}
              onChange={(event) => update({ toDate: event.target.value })}
            />
          </div>
        )}
        <p className="qt-filter-note">Dates use your local time.</p>
      </FilterSection>
      <FilterSection
        label="Price range"
        open={
          draft ||
          params.has("min") ||
          params.has("max") ||
          params.has("currency")
        }
      >
        <PriceFilter
          params={params}
          update={update}
          draft={draft}
          errors={errors}
          onInvalidPrice={onInvalidPrice}
        />
      </FilterSection>
      <FilterSection label="Featured" open={Boolean(params.get("featured"))}>
        <Choice
          label="Featured events only"
          checked={params.get("featured") === "true"}
          onChange={(event) =>
            update({ featured: event.target.checked ? "true" : "" })
          }
        />
      </FilterSection>
    </>
  );
}

export function patchFilters(previous, changes) {
  const next = new URLSearchParams(previous);
  for (const [key, raw] of Object.entries(changes)) {
    const value = raw.trim();
    if (value) next.set(key, value);
    else next.delete(key);
  }
  next.delete("page");
  return next;
}

export function DiscoverySidebar({ params, update, errors }) {
  const [revision, setRevision] = useState(0);
  return (
    <aside className="qt-filter-sidebar" aria-label="Event filters">
      <div className="qt-filter-title">
        <h2>
          <SlidersHorizontal size={17} aria-hidden="true" /> Filters
        </h2>
        <button
          type="button"
          className="qt-filter-text"
          onClick={() => {
            update(clearFilters);
            setRevision((value) => value + 1);
          }}
        >
          Clear all
        </button>
      </div>
      <FilterFields
        key={revision}
        params={params}
        update={update}
        errors={errors}
      />
    </aside>
  );
}

export function MobileFilters({ params, apply }) {
  const [draft, setDraft] = useState(null);
  const [revision, setRevision] = useState(0);
  const [invalidPrice, setInvalidPrice] = useState(false);
  const button = useRef(null);
  const count = filterChips(params).length;
  function close() {
    setDraft(null);
    requestAnimationFrame(() => button.current?.focus());
  }
  return (
    <>
      <Button
        ref={button}
        type="button"
        className="qt-mobile-filters"
        variant="secondary"
        aria-haspopup="dialog"
        aria-label={count ? "Filters, " + count + " active" : "Filters"}
        onClick={() => {
          setInvalidPrice(false);
          setDraft(new URLSearchParams(params));
        }}
      >
        <SlidersHorizontal size={17} aria-hidden="true" /> Filters
        {count > 0 && <span className="qt-filter-counter">{count}</span>}
      </Button>
      {draft && (
        <Dialog
          open
          title="Filters"
          onClose={close}
          className="qt-filter-drawer"
        >
          <IconButton
            label="Close filters"
            className="qt-drawer-close"
            onClick={close}
            autoFocus
          >
            <X size={20} />
          </IconButton>
          <div className="qt-drawer-body">
            <FilterFields
              key={revision}
              params={draft}
              draft
              onInvalidPrice={setInvalidPrice}
              update={(changes) =>
                setDraft((previous) => patchFilters(previous, changes))
              }
            />
          </div>
          <div className="qt-drawer-actions">
            <Button
              variant="secondary"
              onClick={() => {
                setDraft(patchFilters(draft, clearFilters));
                setRevision((value) => value + 1);
                setInvalidPrice(false);
              }}
            >
              Clear all
            </Button>
            <Button
              disabled={invalidPrice}
              onClick={() => {
                apply(draft);
                close();
              }}
            >
              Show results
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
