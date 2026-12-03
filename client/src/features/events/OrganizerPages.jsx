import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Failure, Loading } from "../../ui.jsx";
import {
  categories,
  eventCategory,
} from "../../../../shared/event-categories.js";
import { OrganizerOnly } from "../auth/AuthPages.jsx";
import { useSession } from "../auth/session.jsx";
import { useDraftGuard } from "../../design/UnsavedChanges.jsx";
import { ImageManager } from "./ImageManager.jsx";
import { EventBuilder } from "./EventBuilder.jsx";
import { OrganizerOverview } from "./OrganizerOverview.jsx";
import { stepKeys } from "./draft-fields.js";
function Field({ label, name, fields, children }) {
  const error =
    fields?.[name] ??
    Object.entries(fields ?? {}).find(([key]) =>
      key.startsWith(name + "."),
    )?.[1];
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      {children({
        id: name,
        name,
        "aria-describedby": error ? `${name}-error` : undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {error && (
        <small className="field-error" id={`${name}-error`}>
          {error}
        </small>
      )}
    </div>
  );
}

function metadata(form) {
  return {
    venue: form.get("venue"),
    description: form.get("description"),
    category: form.get("category") || null,
    shortDescription: form.get("shortDescription"),
    tags: form
      .get("tags")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
    city: form.get("city"),
    address: form.get("address"),
  };
}

function MetadataFields({ event, fields, disabled, children }) {
  return (
    <fieldset disabled={disabled}>
      <legend>Event details</legend>
      {children}
      <div className="form-pair">
        <Field label="Category" name="category" fields={fields}>
          {(props) => (
            <select {...props} defaultValue={event ? eventCategory(event) : ""}>
              <option value="">Use layout category</option>
              {Object.entries(categories).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Tags (comma-separated)" name="tags" fields={fields}>
          {(props) => (
            <input
              {...props}
              maxLength={320}
              defaultValue={event?.tags?.join(", ")}
            />
          )}
        </Field>
        <Field label="Venue" name="venue" fields={fields}>
          {(props) => (
            <input
              {...props}
              defaultValue={event?.venue}
              required
              maxLength={160}
            />
          )}
        </Field>
        <Field label="City" name="city" fields={fields}>
          {(props) => (
            <input {...props} defaultValue={event?.city} maxLength={100} />
          )}
        </Field>
      </div>
      <Field label="Address" name="address" fields={fields}>
        {(props) => (
          <input {...props} defaultValue={event?.address} maxLength={240} />
        )}
      </Field>
      <Field label="Short description" name="shortDescription" fields={fields}>
        {(props) => (
          <textarea
            {...props}
            rows={2}
            defaultValue={event?.shortDescription}
            maxLength={240}
          />
        )}
      </Field>
      <Field label="Description" name="description" fields={fields}>
        {(props) => (
          <textarea
            {...props}
            defaultValue={event?.description}
            required
            rows={4}
            maxLength={3000}
          />
        )}
      </Field>
    </fieldset>
  );
}

function PublishedMetadata({ event, update }) {
  const { request, user } = useSession();
  const cache = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  async function save(submit) {
    submit.preventDefault();
    const body = metadata(new FormData(submit.currentTarget));
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      const { event: updated } = await request(
        "/organizer/events/" + event.id + "/metadata",
        { method: "PATCH", body },
      );
      update(updated);
      for (const queryKey of [
        ["events"],
        ["event", event.id],
        ["favourites", user.id],
        ["profile"],
      ]) {
        cache.invalidateQueries({ queryKey });
      }
      setSaved(true);
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }
  return (
    <details className="qt-event-management">
      <summary>Edit public details</summary>
      <form
        className="event-form"
        onSubmit={save}
        onChange={() => setSaved(false)}
      >
        {error && <Failure error={error} />}
        <MetadataFields
          event={event}
          fields={error?.fields}
          disabled={pending}
        />
        <button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save public details"}
        </button>
        {saved && <p role="status">Public details saved.</p>}
      </form>
    </details>
  );
}

function EditOrCreate() {
  const { id } = useParams();
  const { request, user } = useSession();
  const cache = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [dirty, setDirty] = useState(false);
  const guard = useDraftGuard();
  const [params, setParams] = useSearchParams();
  const requestedStep = stepKeys.indexOf(params.get("step"));
  const step = requestedStep >= 0 ? requestedStep : id ? 4 : 0;
  function setStep(index) {
    const next = new URLSearchParams(params);
    next.set("step", stepKeys[index]);
    setParams(next, { replace: true, preventScrollReset: true });
  }
  function markDirty(value) {
    guard.current = value;
    setDirty(value);
    if (value) setConfirmationRevision(null);
  }
  const [imageBusy, setImageBusy] = useState(false);
  const [confirmationRevision, setConfirmationRevision] = useState(null);
  const queryKey = ["organizer", user.id, "event", id];
  const record = useQuery({
    queryKey,
    enabled: Boolean(id),
    refetchOnWindowFocus: false,
    queryFn: ({ signal }) => request(`/organizer/events/${id}`, { signal }),
  });
  const event = record.data?.event;
  const needsReview = error?.code === "PUBLICATION_REVISION_CHANGED";
  const update = (saved) => cache.setQueryData(queryKey, { event: saved });

  async function reloadDraft() {
    const result = await record.refetch();
    if (!result.isSuccess) return;
    if (result.data.event.revision !== event.revision) markDirty(false);
    setError(null);
  }

  async function publish() {
    if (
      pending ||
      imageBusy ||
      dirty ||
      confirmationRevision === null ||
      needsReview
    )
      return;
    setPending(true);
    setError(null);
    try {
      const published = await request(`/organizer/events/${id}/publish`, {
        method: "POST",
        body: { revision: confirmationRevision },
      });
      cache.setQueryData(queryKey, published);
      cache.invalidateQueries({ queryKey: ["organizer", user.id, "events"] });
      cache.invalidateQueries({ queryKey: ["events"] });
      cache.invalidateQueries({ queryKey: ["event", id] });
    } catch (failure) {
      setError(failure);
      if (failure.code === "PUBLICATION_REVISION_CHANGED")
        setConfirmationRevision(null);
      if (failure.code === "TXN_COMMIT_UNCONFIRMED") record.refetch();
    } finally {
      setPending(false);
    }
  }
  return (
    <main id="main-content" className="shell product-page">
      <Link className="back-link" to="/organizer/events">
        Back to your events
      </Link>
      <h1>{event?.title ?? (id ? "Manage event" : "Create event")}</h1>
      {id && record.isPending && <Loading>Loading event…</Loading>}
      {id && record.isError && (
        <Failure
          error={record.error}
          retry={
            record.error.status === 404 ? undefined : () => record.refetch()
          }
        />
      )}
      {(!id || event?.status === "draft") && (
        <>
          <p className="support">
            {event
              ? "This draft is saved and visible only to you."
              : "Save your work as a draft before publishing it."}
          </p>
          <EventBuilder
            key={event?.id ?? "new"}
            event={event}
            step={step}
            setStep={setStep}
            dirty={dirty}
            setDirty={markDirty}
            locked={pending || imageBusy || confirmationRevision !== null}
            reload={reloadDraft}
            update={update}
            onImageBusy={setImageBusy}
            publication={
              event && (
                <section
                  className="publish-panel"
                  aria-labelledby="publish-heading"
                >
                  <h2 id="publish-heading">Publish saved draft</h2>
                  <p>
                    {dirty
                      ? "Save your changes before publishing."
                      : "Publishing makes the event public and creates its seat layout. The published layout is fixed."}
                  </p>
                  {error && <Failure error={error} />}
                  {needsReview && (
                    <button
                      type="button"
                      className="secondary-action"
                      onClick={reloadDraft}
                      disabled={record.isFetching}
                    >
                      {record.isFetching
                        ? "Loading draft…"
                        : "Load updated draft"}
                    </button>
                  )}
                  {confirmationRevision !== null ? (
                    <div className="actions">
                      <button
                        type="button"
                        onClick={publish}
                        disabled={pending || imageBusy}
                      >
                        {pending ? "Publishing…" : "Confirm publication"}
                      </button>
                      <button
                        type="button"
                        className="secondary-action"
                        onClick={() => setConfirmationRevision(null)}
                        disabled={pending}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmationRevision(event.revision)}
                      disabled={dirty || needsReview || imageBusy}
                    >
                      Publish event
                    </button>
                  )}
                </section>
              )
            }
          />
        </>
      )}
      {record.isSuccess && event.status !== "draft" && (
        <div className="publish-panel">
          <p role="status">Published · {event.totalSeats} seats</p>
          <div className="actions">
            <Link
              className="secondary-action"
              to={`/operations/events/${event.id}`}
            >
              View Operations
            </Link>
            <Link to={`/events/${event.id}`}>View public event</Link>
          </div>
        </div>
      )}
      {event && event.status !== "draft" && (
        <PublishedMetadata event={event} update={update} />
      )}
      {event && event.status !== "draft" && (
        <ImageManager
          eventId={event.id}
          locked={dirty || pending || confirmationRevision !== null}
          onBusy={setImageBusy}
          onSaved={update}
        />
      )}
    </main>
  );
}

export function OrganizerList() {
  return (
    <OrganizerOnly>
      <OrganizerOverview />
    </OrganizerOnly>
  );
}

export function OrganizerEvent() {
  const { id } = useParams();
  return (
    <OrganizerOnly>
      <EditOrCreate key={id ?? "new"} />
    </OrganizerOnly>
  );
}
