import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  BusFront,
  CalendarDays,
  Clapperboard,
  Drama,
  Dumbbell,
  GraduationCap,
  MapPin,
  Mic2,
  Music2,
  Palette,
  PartyPopper,
  Presentation,
  Ticket,
} from "lucide-react";
import {
  categories,
  eventCategory,
} from "../../../../shared/event-categories.js";
import { Card, IconButton, Skeleton } from "../../design/components.jsx";
import { Failure, Loading } from "../../ui.jsx";
import { CategoryArtwork, EventPhoto } from "./EventPhoto.jsx";
import { FavouriteButton, useFavouriteStatus } from "./Favourites.jsx";
import { formatPrice, statusNames } from "./presentation.js";
import "./event-cards.css";

export const categoryIcons = {
  movies: Clapperboard,
  music: Music2,
  sports: Dumbbell,
  comedy: Mic2,
  theatre: Drama,
  festivals: PartyPopper,
  conferences: Presentation,
  workshops: Palette,
  college: GraduationCap,
  travel: BusFront,
  other: Ticket,
};

export function EventArtwork({ category, cover, priority, caption = true }) {
  const Icon = categoryIcons[category] ?? Ticket;
  return (
    <div className="qt-event-art">
      <EventPhoto
        photo={cover}
        priority={priority}
        sizes={
          priority
            ? "(min-width: 1280px) 850px, (min-width: 900px) 65vw, 100vw"
            : "(min-width: 1200px) 330px, (min-width: 600px) 42vw, 90vw"
        }
        fallback={<CategoryArtwork category={category} />}
      />
      {caption && (
        <span className="qt-art-caption">
          <Icon size={14} aria-hidden="true" />
          {categories[category] ?? "Event"}
        </span>
      )}
    </div>
  );
}

export function EventCard({ event, saved, loading, unavailable }) {
  const prices = Object.values(event.tierPrices ?? {}).filter(Number.isFinite);
  const date = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: event.timeZone,
  });
  const destination = "/events/" + encodeURIComponent(event.id);
  return (
    <Card className="qt-discovery-card">
      <div className="qt-card-visual">
        <EventArtwork category={eventCategory(event)} cover={event.cover} />
        <div className="qt-card-labels">
          <span data-status={event.status}>
            {statusNames[event.status] ?? "Published"}
          </span>
          {event.isDemo && <span>Demo event</span>}
        </div>
        <FavouriteButton
          event={event}
          saved={saved}
          loading={loading}
          unavailable={unavailable}
          compact
        />
      </div>
      <div className="qt-card-body">
        <h3>
          <Link to={destination}>{event.title}</Link>
        </h3>
        <div className="qt-card-facts">
          <p>
            <CalendarDays size={16} aria-hidden="true" />
            <time dateTime={event.startsAt}>
              {date.format(new Date(event.startsAt))}
            </time>
          </p>
          <p>
            <MapPin size={16} aria-hidden="true" />
            <span>{[event.venue, event.city].filter(Boolean).join(", ")}</span>
          </p>
        </div>
        <div className="qt-card-bottom">
          {prices.length > 0 && event.currency && (
            <p>
              From{" "}
              <strong>
                {formatPrice(Math.min(...prices), event.currency)}
              </strong>
            </p>
          )}
          <Link to={destination} aria-label={"View details for " + event.title}>
            Details <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </Card>
  );
}

function useCards(events, saved) {
  const { result, savedIds } = useFavouriteStatus(events, saved);
  return {
    error: result.isError && (
      <Failure error={result.error} retry={() => result.refetch()} />
    ),
    cards: events.map((event) => (
      <EventCard
        key={event.id}
        event={event}
        saved={savedIds.has(event.id)}
        loading={result.isFetching && !result.data && !saved}
        unavailable={result.isError}
      />
    )),
  };
}

export function EventGrid({ events, saved = false }) {
  const { cards, error } = useCards(events, saved);
  return (
    <>
      {error}
      <div className="qt-events-grid">{cards}</div>
    </>
  );
}

export function EventCarousel({ events, label }) {
  const rail = useRef(null);
  const [edges, setEdges] = useState({ first: true, last: false });
  const { cards, error } = useCards(events, false);
  useEffect(() => {
    const track = rail.current;
    const sync = () =>
      setEdges({
        first: track.scrollLeft < 2,
        last: track.scrollLeft + track.clientWidth >= track.scrollWidth - 2,
      });
    sync();
    track.addEventListener("scroll", sync, { passive: true });
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : null;
    observer?.observe(track);
    return () => {
      observer?.disconnect();
      track.removeEventListener("scroll", sync);
    };
  }, [events.length]);
  function move(direction) {
    rail.current.scrollBy({
      left: direction * rail.current.clientWidth * 0.88,
    });
  }
  return (
    <div className="qt-carousel">
      {error}
      <div
        className="qt-carousel-track"
        style={{ "--visible-cards": Math.min(4, Math.max(1, events.length)) }}
        ref={rail}
        role="region"
        aria-label={label}
        tabIndex={0}
        onKeyDown={(event) => {
          if (
            event.target !== event.currentTarget ||
            !["ArrowLeft", "ArrowRight"].includes(event.key)
          )
            return;
          event.preventDefault();
          move(event.key === "ArrowRight" ? 1 : -1);
        }}
      >
        {cards}
      </div>
      {!(edges.first && edges.last) && (
        <div className="qt-carousel-controls">
          <IconButton
            label={"Previous " + label.toLowerCase()}
            variant="secondary"
            disabled={edges.first}
            onClick={() => move(-1)}
          >
            <ArrowLeft size={18} />
          </IconButton>
          <IconButton
            label={"Next " + label.toLowerCase()}
            variant="secondary"
            disabled={edges.last}
            onClick={() => move(1)}
          >
            <ArrowRight size={18} />
          </IconButton>
        </div>
      )}
    </div>
  );
}

export function LoadingEvents({ label = "Loading events…" }) {
  return (
    <>
      <Loading>{label}</Loading>
      <div aria-hidden="true" className="qt-events-grid">
        {[1, 2, 3].map((index) => (
          <Skeleton key={index} className="qt-event-skeleton" />
        ))}
      </div>
    </>
  );
}
