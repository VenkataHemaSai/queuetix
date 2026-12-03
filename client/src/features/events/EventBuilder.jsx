import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { BusFront, Clapperboard, Music2 } from "lucide-react";
import { categories } from "../../../../shared/event-categories.js";
import {
  buildLayout,
  layoutSeats,
  templates,
  tierNames,
} from "../../../../shared/seat-layout.js";
import { Button, Choice, Field } from "../../design/components.jsx";
import { Failure } from "../../ui.jsx";
import { useSession } from "../auth/session.jsx";
import { ImageManager } from "./ImageManager.jsx";
import { EventPhoto } from "./EventPhoto.jsx";
import { SeatMap } from "./SeatMap.jsx";
import { formatDate, formatPrice } from "./presentation.js";
import {
  draftErrors,
  draftPayload,
  fieldStep,
  initialDraft,
  minorPrices,
  settings,
  stepKeys,
  steps,
} from "./draft-fields.js";

const icons = { cinema: Clapperboard, bus: BusFront, concert: Music2 };
function reviewDate(value, zone) {
  if (!value) return "Date required";
  try {
    return formatDate(value, zone);
  } catch {
    return "Check the date and time zone";
  }
}
export function EventBuilder({
  event,
  step,
  setStep,
  dirty,
  setDirty,
  locked,
  reload,
  update,
  onImageBusy,
  publication,
}) {
  const { user, request } = useSession();
  const cache = useQueryClient(),
    navigate = useNavigate();
  const [edited, setDraft] = useState(() => initialDraft(event));
  const draft = dirty ? edited : initialDraft(event);
  const baseRevision = useRef(event?.revision);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [saving, setSaving] = useState(false);
  const heading = useRef(null),
    summary = useRef(null),
    inFlight = useRef(false);
  const busy = saving || locked;
  const template = templates[draft.type],
    prices = minorPrices(draft),
    layout = buildLayout(draft.type, prices),
    total = layoutSeats(layout).length;
  function change(name, value) {
    if (!dirty) baseRevision.current = event?.revision;
    setDraft({ ...draft, [name]: value });
    setDirty(true);
    setErrors((old) => {
      const next = { ...old };
      delete next[name];
      return next;
    });
  }
  function go(index) {
    setStep(index);
    requestAnimationFrame(() => heading.current?.focus());
  }
  function showErrors(fields) {
    setErrors(fields);
    setStep(fieldStep(Object.keys(fields)[0]));
    requestAnimationFrame(() => summary.current?.focus());
  }
  function valid(index) {
    const fields = Object.fromEntries(
      Object.entries(draftErrors(draft)).filter(
        ([key]) => index === undefined || fieldStep(key) === index,
      ),
    );
    if (Object.keys(fields).length) {
      showErrors(fields);
      return false;
    }
    setErrors({});
    return true;
  }
  async function save(destination) {
    if (inFlight.current || locked || !valid()) return;
    inFlight.current = true;
    setSaving(true);
    setFailure(null);
    try {
      const { event: saved } = await request(
        event ? "/organizer/events/" + event.id : "/organizer/events",
        {
          method: event ? "PATCH" : "POST",
          body: {
            ...draftPayload(draft),
            ...(event && {
              revision: dirty ? baseRevision.current : event.revision,
            }),
          },
        },
      );
      setDirty(false);
      cache.setQueryData(["organizer", user.id, "event", saved.id], {
        event: saved,
      });
      cache.invalidateQueries({ queryKey: ["organizer", user.id, "events"] });
      if (!event)
        navigate(
          "/organizer/events/" + saved.id + "?step=" + stepKeys[destination],
          {
            replace: true,
          },
        );
      else go(destination);
    } catch (error) {
      setFailure(error);
      if (error.fields && Object.keys(error.fields).length)
        showErrors(error.fields);
    } finally {
      setSaving(false);
      inFlight.current = false;
    }
  }
  function field(name, label, props = {}) {
    return (
      <Field
        key={name}
        id={"draft-" + name}
        label={label}
        name={name}
        value={draft[name] ?? ""}
        error={errors[name]}
        onChange={(e) =>
          change(
            name,
            name === "currency" ? e.target.value.toUpperCase() : e.target.value,
          )
        }
        {...props}
      />
    );
  }
  function next() {
    if (step === 2 && (dirty || !event)) return save(3);
    if (step <= 2 && !valid(step)) return;
    go(Math.min(step + 1, 4));
  }
  const edit = (index) => (
    <Button
      variant="plain"
      disabled={busy}
      onClick={() => go(index)}
      aria-label={"Edit " + steps[index]}
    >
      Edit
    </Button>
  );
  return (
    <div className="org-builder">
      <nav aria-label="Event builder steps" className="builder-steps">
        {steps.map((label, i) => (
          <button
            type="button"
            key={label}
            aria-label={i === 3 ? "Photos" : label}
            aria-current={i === step ? "step" : undefined}
            disabled={busy}
            onClick={() => go(i)}
          >
            <span aria-hidden="true">{i + 1}</span>
            {i === 3 ? "Photos" : label}
          </button>
        ))}
      </nav>
      <div className="builder-sheet">
        <div className="builder-title">
          <div>
            <p>
              Step {step + 1} of {steps.length}
            </p>
            <h2 ref={heading} tabIndex={-1}>
              {steps[step]}
            </h2>
          </div>
          <span className="org-status" data-status="draft">
            {dirty ? "Unsaved changes" : event ? "Saved draft" : "New draft"}
          </span>
        </div>
        {failure && (
          <Failure
            error={failure}
            retry={failure.code === "EVENT_CHANGED" ? reload : undefined}
          />
        )}
        {Object.keys(errors).length > 0 && (
          <div
            className="builder-errors"
            role="alert"
            tabIndex={-1}
            ref={summary}
          >
            <strong>Check the following fields</strong>
            <ul>
              {Object.entries(errors).map(([name, msg]) => (
                <li key={name}>
                  <button
                    type="button"
                    onClick={() => {
                      setStep(fieldStep(name));
                      requestAnimationFrame(() =>
                        document.getElementById("draft-" + name)?.focus(),
                      );
                    }}
                  >
                    {msg}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {step < 3 && (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            <fieldset disabled={busy} className="builder-fields">
              {step === 0 && (
                <>
                  {field("title", "Title", { required: true, maxLength: 120 })}
                  <div className="form-pair">
                    {field("category", "Category", {
                      as: "select",
                      children: (
                        <>
                          <option value="">Use layout category</option>
                          {Object.entries(categories).map(([val, label]) => (
                            <option key={val} value={val}>
                              {label}
                            </option>
                          ))}
                        </>
                      ),
                    })}
                    {field("tags", "Tags (comma-separated)", {
                      maxLength: 320,
                    })}
                  </div>
                  {field("shortDescription", "Short description", {
                    as: "textarea",
                    rows: 2,
                    maxLength: 240,
                  })}
                  {field("description", "Description", {
                    as: "textarea",
                    rows: 4,
                    required: true,
                    maxLength: 3000,
                  })}
                  <Choice
                    label="Label as a demo event"
                    checked={draft.isDemo}
                    onChange={(e) => change("isDemo", e.target.checked)}
                  />
                </>
              )}
              {step === 1 && (
                <>
                  <div className="form-pair">
                    {field("venue", "Venue", {
                      required: true,
                      maxLength: 160,
                    })}
                    {field("city", "City", { maxLength: 100 })}
                  </div>
                  {field("address", "Address", { maxLength: 240 })}
                  <p className="support">
                    Enter times in your device time zone (
                    {Intl.DateTimeFormat().resolvedOptions().timeZone}). The
                    sale must start at least 24 hours before the event.
                  </p>
                  <div className="form-pair">
                    {field("startsAt", "Event starts", {
                      type: "datetime-local",
                      required: true,
                    })}
                    {field("saleStartsAt", "Sale starts", {
                      type: "datetime-local",
                      required: true,
                    })}
                  </div>
                  {field("timeZone", "Event time zone", {
                    required: true,
                    maxLength: 100,
                    hint: "Public dates use this venue time zone.",
                  })}
                </>
              )}
              {step === 2 && (
                <>
                  <fieldset className="layout-choices">
                    <legend>Layout template</legend>
                    {Object.entries(templates).map(([key, t]) => {
                      const Icon = icons[key];
                      return (
                        <label key={key}>
                          <input
                            type="radio"
                            name="layout"
                            checked={key === draft.type}
                            onChange={() => change("type", key)}
                          />
                          <Icon aria-hidden="true" size={24} />
                          <strong>{t.name}</strong>
                        </label>
                      );
                    })}
                  </fieldset>
                  <div className="layout-info">
                    <strong>{total} seats</strong>
                    <span>
                      Rows, aisles and sections are fixed by the template.
                    </span>
                    {template.sections.map((s) => (
                      <p key={s.id}>
                        {s.name} · {s.rows.length} rows × {s.seatsPerRow} seats
                        · aisle after seat {s.aisleAfter.join(", ")}
                      </p>
                    ))}
                  </div>
                  {field("currency", "Currency code", {
                    maxLength: 3,
                    required: true,
                  })}
                  <div className="builder-prices">
                    {template.tiers.map((t) =>
                      field(
                        "tierPrices." + t,
                        tierNames[t] +
                          " price (" +
                          (draft.currency || "currency") +
                          ")",
                        { inputMode: "decimal", maxLength: 14, required: true },
                      ),
                    )}
                  </div>
                  <SeatMap layout={layout} currency={draft.currency} />
                  <details
                    className="sale-settings"
                    open={settings.some(([name]) => errors[name]) || undefined}
                  >
                    <summary>Queue and checkout settings</summary>
                    <div className="form-pair">
                      {settings.map(([name, label, , min, max]) =>
                        field(name, label, {
                          type: "number",
                          min,
                          max,
                          required: true,
                        }),
                      )}
                    </div>
                  </details>
                </>
              )}
            </fieldset>
            <div className="builder-actions">
              {step > 0 && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => go(step - 1)}
                >
                  Back
                </Button>
              )}
              {(event || step < 2) && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => save(event ? 4 : 3)}
                >
                  Save draft
                </Button>
              )}
              <Button type="submit" disabled={busy}>
                {saving
                  ? "Saving…"
                  : step === 2 && (dirty || !event)
                    ? "Save draft & continue"
                    : "Continue"}
              </Button>
            </div>
          </form>
        )}
        {step === 3 && (
          <>
            {event ? (
              <ImageManager
                eventId={event.id}
                locked={dirty}
                onSaved={update}
                onBusy={onImageBusy}
              />
            ) : (
              <p className="support">
                Save the event details, schedule and prices to attach
                photographs. Photographs are optional.
              </p>
            )}
            <div className="builder-actions">
              <Button variant="secondary" disabled={busy} onClick={() => go(2)}>
                Back
              </Button>
              {(dirty || !event) && (
                <Button disabled={busy} onClick={() => save(3)}>
                  Save draft
                </Button>
              )}
              <Button disabled={busy} onClick={() => go(4)}>
                Review event
              </Button>
            </div>
          </>
        )}
        {step === 4 && (
          <>
            <div className="builder-review">
              <section>
                {edit(0)}
                <h3>Event details</h3>
                <strong>{draft.title || "Title required"}</strong>
                <p>{draft.shortDescription}</p>
                <p>{draft.description || "Description required"}</p>
                <p>
                  {categories[draft.category] ?? "Layout category"}
                  {draft.tags && " · " + draft.tags}
                  {draft.isDemo && " · Demo event"}
                </p>
              </section>
              <section>
                {edit(1)}
                <h3>Venue & schedule</h3>
                <strong>
                  {[draft.venue, draft.city].filter(Boolean).join(" · ") ||
                    "Venue required"}
                </strong>
                <p>{draft.address}</p>
                <p>Event · {reviewDate(draft.startsAt, draft.timeZone)}</p>
                <p>Sale · {reviewDate(draft.saleStartsAt, draft.timeZone)}</p>
              </section>
              <section>
                {edit(2)}
                <h3>Seating & prices</h3>
                <strong>
                  {template.name} · {total} seats
                </strong>
                {template.tiers.map((t) => (
                  <p key={t}>
                    {tierNames[t]} ·{" "}
                    {prices[t] === null
                      ? "Price required"
                      : formatPrice(prices[t], draft.currency)}
                  </p>
                ))}
                <details>
                  <summary>Queue and checkout settings</summary>
                  {settings.map(([name, label]) => (
                    <p key={name}>
                      {label} · {draft[name]}
                    </p>
                  ))}
                </details>
              </section>
              <section>
                {edit(3)}
                <h3>Photographs</h3>
                <p>
                  {event?.cover ? "Cover attached" : "No cover"} ·{" "}
                  {event?.gallery?.length ?? 0} gallery{" "}
                  {event?.gallery?.length === 1 ? "photo" : "photos"}
                </p>
                {event?.cover && (
                  <EventPhoto
                    photo={event.cover}
                    sizes="320px"
                    className="builder-cover"
                    fallback={<p>Cover preview unavailable</p>}
                  />
                )}
              </section>
            </div>
            {(dirty || !event) && (
              <Button disabled={busy} onClick={() => save(4)}>
                Save draft
              </Button>
            )}
            {publication}
          </>
        )}
      </div>
    </div>
  );
}
