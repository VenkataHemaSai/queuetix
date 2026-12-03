import { useEffect, useId, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Field } from "../../design/components.jsx";
import { Failure, Loading } from "../../ui.jsx";
import { useSession } from "../auth/session.jsx";
import { EventPhoto } from "./EventPhoto.jsx";
import "./event-management.css";

const allowed = ["image/jpeg", "image/png", "image/webp"];
const maxBytes = 5 * 1024 * 1024;

function UploadForm({ slot, cover, disabled, upload, replaceId }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState(null);
  const [progress, setProgress] = useState(null);
  const [success, setSuccess] = useState(false);
  const input = useRef(null);
  const controller = useRef(null);
  const progressId = useId();
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!file || typeof URL.createObjectURL !== "function") return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function select(selected) {
    setSuccess(false);
    setError(null);
    setPreview("");
    if (
      selected &&
      (!allowed.includes(selected.type) ||
        selected.size > maxBytes ||
        !selected.size)
    ) {
      setError(new Error("Choose a JPEG, PNG or WebP image up to 5 MB."));
      setFile(null);
      input.current.value = "";
    } else {
      setFile(selected ?? null);
    }
  }

  async function save(event) {
    event.preventDefault();
    if (!file || controller.current) return;
    const form = event.currentTarget;
    const alt = new FormData(form).get("alt").trim();
    if (!alt) {
      setError(new Error("Enter a short description of the image."));
      return;
    }
    const active = new AbortController();
    controller.current = active;
    setProgress(0);
    setError(null);
    setSuccess(false);
    try {
      await upload(slot, {
        file,
        alt,
        replaceId,
        signal: active.signal,
        onProgress: setProgress,
      });
      if (!active.signal.aborted) {
        setFile(null);
        setPreview("");
        form.reset();
        setSuccess(true);
      }
    } catch (failure) {
      if (!active.signal.aborted) setError(failure);
    } finally {
      controller.current = null;
      if (!active.signal.aborted) setProgress(null);
    }
  }

  const label = replaceId
    ? "Replace gallery photo"
    : slot === "gallery"
      ? "Add gallery image"
      : cover
        ? "Replace cover"
        : "Upload cover";
  return (
    <form onSubmit={save} className="qt-image-upload">
      <fieldset disabled={disabled || progress !== null}>
        <legend>{label}</legend>
        <label
          className="photo-drop"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            if (!disabled && progress === null) {
              input.current.value = "";
              select(event.dataTransfer.files[0]);
            }
          }}
        >
          <ImagePlus size={26} aria-hidden="true" />
          <strong>Drop a photograph or choose a file</strong>
          <span>JPEG, PNG or WebP · up to 5 MB</span>
          <input
            type="file"
            aria-label={
              replaceId
                ? "Replacement gallery image"
                : slot === "cover"
                  ? "Cover image"
                  : "Gallery image"
            }
            accept={allowed.join(",")}
            ref={input}
            onChange={(event) => select(event.target.files[0])}
          />
        </label>
        {file && preview && (
          <img
            className="qt-image-preview"
            src={preview}
            alt="Selected image preview"
          />
        )}
        {file && <p className="support">{file.name}</p>}
        <Field label="Image description" name="alt" maxLength={160} required />
        <Button type="submit" disabled={!file}>
          {label}
        </Button>
      </fieldset>
      {progress !== null && (
        <div>
          <label htmlFor={progressId}>
            {progress === 100
              ? "Validating and saving image…"
              : "Uploading image…"}
          </label>
          <progress id={progressId} max="100" value={progress} />
        </div>
      )}
      {success && <p role="status">Image saved.</p>}
      {error && <Failure error={error} />}
    </form>
  );
}

function PhotoCaption({ photo, disabled, edit, label }) {
  const [value, setValue] = useState(photo.alt);
  return (
    <form
      className="photo-caption"
      onSubmit={(e) => {
        e.preventDefault();
        edit({ caption: { id: photo.id, alt: value.trim() } });
      }}
    >
      <Field
        label={label + " alternative text"}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        required
        maxLength={160}
        disabled={disabled}
      />
      <Button
        type="submit"
        variant="secondary"
        disabled={disabled || !value.trim() || value.trim() === photo.alt}
      >
        Save description
      </Button>
    </form>
  );
}

export function ImageManager({ eventId, locked, onBusy, onSaved }) {
  const { request, user } = useSession();
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [retryAt, setRetryAt] = useState(0);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const changing = useRef(false);
  const path = "/manage/events/" + eventId + "/images";
  const key = ["event-images", user.id, eventId];
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => request(path, { signal }),
  });
  const event = query.data?.event;
  const disabled = busy || locked || retryAt > 0;

  useEffect(() => {
    if (!retryAt) return;
    const timer = setTimeout(
      () => setRetryAt(0),
      Math.max(0, retryAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [retryAt]);

  async function change(target, options) {
    if (changing.current)
      throw new Error("An image change is already in progress.");
    changing.current = true;
    setBusy(true);
    onBusy?.(true);
    setError(null);
    setNotice("");
    try {
      const { event: saved } = await request(target, options);
      cache.setQueryData(key, { enabled: true, event: saved });
      onSaved?.(saved);
      for (const queryKey of [
        ["organizer", user.id, "events"],
        ["events"],
        ["event", eventId],
        ["favourites", user.id],
        ["profile"],
      ]) {
        cache.invalidateQueries({ queryKey });
      }
    } catch (failure) {
      if (failure.status === 429 && failure.retryAfter > 0)
        setRetryAt(Date.now() + failure.retryAfter * 1000);
      if (
        failure.status === 409 ||
        failure.code === "TXN_COMMIT_UNCONFIRMED" ||
        failure.status === 503
      )
        await query.refetch();
      throw failure;
    } finally {
      changing.current = false;
      setBusy(false);
      onBusy?.(false);
    }
  }

  function upload(slot, { alt, replaceId, ...options }) {
    const params = new URLSearchParams({ alt, revision: event.imageRevision });
    if (replaceId) params.set("replaceId", replaceId);
    return change(path + "/" + slot + "?" + params, options);
  }

  function edit(body) {
    change(path, {
      method: "PATCH",
      body: { ...body, revision: event.imageRevision },
    })
      .then(() => setNotice("Photographs updated."))
      .catch(setError);
  }

  function galleryChange(index, offset) {
    const gallery = event.gallery.map(({ id }) => id);
    if (offset === 0) gallery.splice(index, 1);
    else
      [gallery[index], gallery[index + offset]] = [
        gallery[index + offset],
        gallery[index],
      ];
    edit({ gallery });
  }

  return (
    <section className="qt-event-management" aria-label="Event photographs">
      <h2>Event photographs</h2>
      {locked && (
        <p className="support">
          Save your draft changes before editing images.
        </p>
      )}
      {query.isPending && <Loading>Loading images…</Loading>}
      {query.isError && (
        <Failure error={query.error} retry={() => query.refetch()} />
      )}
      {error && <Failure error={error} />}
      {retryAt > 0 && (
        <p role="status">
          Image changes will be available shortly. Try again when the controls
          are enabled.
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {event && (
        <>
          {event.cover && (
            <div className="qt-managed-image">
              <EventPhoto
                photo={event.cover}
                sizes="240px"
                fallback={<p>Cover preview unavailable</p>}
              />
              {query.data.enabled && (
                <>
                  <PhotoCaption
                    key={event.cover.id + event.cover.alt}
                    photo={event.cover}
                    label="Cover"
                    edit={edit}
                    disabled={disabled}
                  />
                  <Button
                    variant="secondary"
                    type="button"
                    disabled={disabled}
                    onClick={() => edit({ removeCover: true })}
                  >
                    Remove cover
                  </Button>
                </>
              )}
            </div>
          )}
          {query.data.enabled ? (
            <>
              <p className="support">
                JPEG, PNG or WebP. Up to 5 MB, 4096 pixels per side and 12
                megapixels.
              </p>
              <UploadForm
                slot="cover"
                cover={event.cover}
                disabled={disabled}
                upload={upload}
              />
            </>
          ) : null}
          <h3>Gallery</h3>
          {event.gallery.length > 0 && (
            <ol className="qt-gallery-manager">
              {event.gallery.map((photo, index) => (
                <li key={photo.id}>
                  <EventPhoto
                    photo={photo}
                    sizes="160px"
                    fallback={<p>Image preview unavailable</p>}
                  />
                  <p>{photo.alt}</p>
                  {query.data.enabled && (
                    <>
                      <details>
                        <summary>Edit photo {index + 1}</summary>
                        <PhotoCaption
                          key={photo.alt}
                          photo={photo}
                          label={"Photo " + (index + 1)}
                          edit={edit}
                          disabled={disabled}
                        />
                        <UploadForm
                          slot="gallery"
                          replaceId={photo.id}
                          disabled={disabled}
                          upload={upload}
                        />
                      </details>
                      <div className="actions">
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={disabled || index === 0}
                          aria-label={"Move photo " + (index + 1) + " earlier"}
                          onClick={() => galleryChange(index, -1)}
                        >
                          Earlier
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={
                            disabled || index === event.gallery.length - 1
                          }
                          aria-label={"Move photo " + (index + 1) + " later"}
                          onClick={() => galleryChange(index, 1)}
                        >
                          Later
                        </Button>
                        <Button
                          type="button"
                          variant="plain"
                          disabled={disabled}
                          aria-label={"Remove photo " + (index + 1)}
                          onClick={() => galleryChange(index, 0)}
                        >
                          Remove
                        </Button>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ol>
          )}
          <p className="support">{event.gallery.length} of 6 gallery photos</p>
          {query.data.enabled && event.gallery.length < 6 && (
            <UploadForm slot="gallery" disabled={disabled} upload={upload} />
          )}
          {!query.data.enabled && (
            <p className="notice">
              Image uploads are unavailable until storage is configured.
            </p>
          )}
        </>
      )}
    </section>
  );
}
