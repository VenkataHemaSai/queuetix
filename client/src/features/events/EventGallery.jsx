import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Expand, Images, X } from "lucide-react";
import { IconButton } from "../../design/components.jsx";
import { Dialog } from "../../design/overlays.jsx";
import { EventArtwork } from "./EventCards.jsx";
import { EventPhoto } from "./EventPhoto.jsx";

export function EventGallery({ cover, gallery = [], category }) {
  const [active, setActive] = useState(null);
  const opener = useRef(null);
  const photos = [cover, ...gallery].filter(Boolean);
  const first = photos[0];
  const preview = photos.slice(1, 3);

  function open(event, index) {
    opener.current = event.currentTarget;
    setActive(index);
  }
  function close() {
    setActive(null);
    requestAnimationFrame(() => opener.current?.focus());
  }
  function move(offset) {
    setActive((index) => (index + offset + photos.length) % photos.length);
  }
  return (
    <>
      <div
        className={
          "qt-detail-gallery" +
          (preview.length ? " qt-detail-gallery-many" : "")
        }
      >
        {first ? (
          <button
            className="qt-gallery-cover"
            type="button"
            aria-label={"Open photo: " + first.alt}
            onClick={(event) => open(event, 0)}
          >
            <EventArtwork
              cover={first}
              category={category}
              caption={false}
              priority
            />
            <span className="qt-gallery-open">
              {preview.length > 0 ? (
                <Images size={16} aria-hidden="true" />
              ) : (
                <Expand size={16} aria-hidden="true" />
              )}
              {preview.length > 0
                ? "View " + photos.length + " photos"
                : "Enlarge photo"}
            </span>
          </button>
        ) : (
          <div className="qt-gallery-cover">
            <EventArtwork category={category} caption={false} />
          </div>
        )}
        {preview.length > 0 && (
          <div className="qt-gallery-thumbs">
            {preview.map((photo, index) => (
              <button
                key={photo.id}
                type="button"
                aria-label={"Open photo: " + photo.alt}
                onClick={(event) => open(event, index + 1)}
              >
                <EventPhoto
                  photo={photo}
                  sizes="(min-width: 60rem) 260px, 50vw"
                  fallback={<span>Photo unavailable</span>}
                />
              </button>
            ))}
          </div>
        )}
      </div>
      {active !== null && photos[active] && (
        <Dialog
          open
          title="Event photos"
          onClose={close}
          className="qt-lightbox"
          onKeyDown={(event) => {
            if (
              !["ArrowLeft", "ArrowRight"].includes(event.key) ||
              photos.length < 2
            )
              return;
            event.preventDefault();
            move(event.key === "ArrowRight" ? 1 : -1);
          }}
        >
          <IconButton
            label="Close photos"
            className="qt-lightbox-close"
            autoFocus
            onClick={close}
          >
            <X size={22} />
          </IconButton>
          <figure>
            <EventPhoto
              photo={photos[active]}
              sizes="(min-width: 70rem) 65rem, 92vw"
              fallback={<p>Photo unavailable</p>}
            />
            <figcaption aria-live="polite">
              {active + 1} of {photos.length} · {photos[active].alt}
            </figcaption>
          </figure>
          {photos.length > 1 && (
            <div className="qt-lightbox-controls">
              <IconButton
                label="Previous photo"
                variant="secondary"
                onClick={() => move(-1)}
              >
                <ArrowLeft size={20} />
              </IconButton>
              <IconButton
                label="Next photo"
                variant="secondary"
                onClick={() => move(1)}
              >
                <ArrowRight size={20} />
              </IconButton>
            </div>
          )}
        </Dialog>
      )}
    </>
  );
}
