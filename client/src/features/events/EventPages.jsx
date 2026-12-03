import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import {
  CalendarDays,
  ChevronRight,
  Clock3,
  MapPin,
  Share2,
  Ticket,
  Users,
} from "lucide-react";
import {
  categories,
  eventCategory,
} from "../../../../shared/event-categories.js";
import { tierNames } from "../../../../shared/seat-layout.js";
import { api } from "../../lib/api.js";
import { Button, Container, Field } from "../../design/components.jsx";
import { Failure, Loading } from "../../ui.jsx";
import { SeatMap } from "./SeatMap.jsx";
import { useSession } from "../auth/session.jsx";
import { saleState, useServerTime } from "../booking/time.js";
import { formatDate, formatPrice, statusNames } from "./presentation.js";
import { EventGallery } from "./EventGallery.jsx";
import { FavouriteButton, useFavouriteStatus } from "./Favourites.jsx";
import { rememberEvent } from "./recently-viewed.js";
import "./event-detail.css";

function countdown(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

function ShareEvent({ event }) {
  const [result, setResult] = useState("");
  const url =
    window.location.origin + "/events/" + encodeURIComponent(event.id);
  async function share() {
    setResult("");
    try {
      if (navigator.share) {
        await navigator.share({ title: event.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setResult("copied");
    } catch (error) {
      if (error.name !== "AbortError") setResult("manual");
    }
  }
  return (
    <div className="qt-event-share">
      <Button type="button" variant="secondary" onClick={share}>
        <Share2 size={16} aria-hidden="true" /> Share
      </Button>
      {result === "copied" && <span role="status">Link copied.</span>}
      {result === "manual" && (
        <Field
          label="Event link"
          readOnly
          value={url}
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </div>
  );
}

function BookingSummary({ event, anchor }) {
  const { user } = useSession();
  const now = useServerTime(anchor);
  const sale = saleState(event, now);
  const left = Date.parse(event.saleStartsAt) - now;
  const prices = Object.entries(
    event.tierPrices ?? event.layout?.tierPrices ?? {},
  ).filter(([, amount]) => Number.isFinite(amount));
  const starting =
    prices.length > 0 &&
    formatPrice(
      Math.min(...prices.map(([, amount]) => amount)),
      event.currency,
    );
  const canLink = sale !== "closed" || user?.role === "attendee";
  const base = "/events/" + encodeURIComponent(event.id);
  return (
    <aside className="qt-booking-summary" aria-label="Sale schedule">
      <div className="qt-booking-heading">
        <span className="qt-booking-ticket">
          <Ticket size={20} aria-hidden="true" />
        </span>
        <div>
          <h2>Tickets</h2>
          <p className="qt-detail-status">
            {statusNames[event.status] ?? "Published"}
          </p>
        </div>
      </div>
      {starting && (
        <p className="qt-booking-price">
          <span>From</span> <strong>{starting}</strong>
        </p>
      )}
      {prices.length > 0 && (
        <dl className="qt-tier-prices" aria-label="Ticket prices">
          {prices.map(([tier, amount]) => (
            <div key={tier}>
              <dt>{tierNames[tier] ?? tier}</dt>
              <dd>{formatPrice(amount, event.currency)}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="qt-sale-times">
        <h3>
          <Clock3 size={16} aria-hidden="true" /> Sale schedule
        </h3>
        {sale === "upcoming" && (
          <p className="qt-sale-countdown">
            Sale starts in <strong aria-hidden="true">{countdown(left)}</strong>
          </p>
        )}
        <dl>
          <div>
            <dt>Scheduled sale</dt>
            <dd>
              <time dateTime={event.saleStartsAt}>
                {formatDate(event.saleStartsAt, event.timeZone)}
              </time>
            </dd>
          </div>
          <div>
            <dt>Scheduled lobby</dt>
            <dd>
              <time dateTime={event.lobbyOpensAt}>
                {formatDate(event.lobbyOpensAt, event.timeZone)}
              </time>
            </dd>
          </div>
        </dl>
        {sale !== "open" && (
          <p className="support">
            {sale === "closed"
              ? "New seat holds are closed."
              : "Booking is unavailable."}
          </p>
        )}
      </div>
      {canLink && (
        <div className="qt-booking-action">
          {starting && (
            <span className="qt-mobile-price">
              From <strong>{starting}</strong>
            </span>
          )}
          <Button to={base + (sale === "closed" ? "/book" : "/queue")}>
            {sale === "closed"
              ? "View existing booking"
              : sale === "open"
                ? "Join waiting room"
                : "View waiting room"}
            <ChevronRight size={17} aria-hidden="true" />
          </Button>
        </div>
      )}
    </aside>
  );
}

function EventContent({ event, anchor }) {
  const { result, savedIds } = useFavouriteStatus([event]);
  const category = eventCategory(event);
  const venueTime = formatDate(event.startsAt, event.timeZone);
  const viewerTime = formatDate(event.startsAt);
  useEffect(() => {
    rememberEvent(event.id);
  }, [event.id]);
  return (
    <>
      <EventGallery
        cover={event.cover}
        gallery={event.gallery}
        category={category}
      />
      <div className="qt-detail-columns">
        <div className="qt-detail-primary">
          <header className="qt-detail-title">
            <div>
              <p className="qt-detail-category">
                {categories[category]} <span>{statusNames[event.status]}</span>
                {event.isDemo && <span>Demo event</span>}
              </p>
              <h1>{event.title}</h1>
              {event.shortDescription && (
                <p className="qt-detail-summary">{event.shortDescription}</p>
              )}
            </div>
            <div className="qt-detail-actions">
              <FavouriteButton
                event={event}
                saved={savedIds.has(event.id)}
                loading={result.isFetching && !result.data}
                unavailable={result.isError}
              />
              <ShareEvent event={event} />
            </div>
            {result.isError && (
              <Failure error={result.error} retry={() => result.refetch()} />
            )}
          </header>
          <dl className="qt-detail-facts">
            <div>
              <dt>
                <CalendarDays aria-hidden="true" size={21} /> Date and time
              </dt>
              <dd>
                <time dateTime={event.startsAt}>{venueTime}</time>
              </dd>
              {event.timeZone && (
                <dd className="qt-fact-secondary">{event.timeZone}</dd>
              )}
              {viewerTime !== venueTime && (
                <dd className="qt-fact-secondary">Your time · {viewerTime}</dd>
              )}
            </div>
            <div>
              <dt>
                <MapPin aria-hidden="true" size={21} /> Venue
              </dt>
              <dd>{event.venue}</dd>
              {(event.address || event.city) && (
                <dd className="qt-fact-secondary">
                  {[event.address, event.city].filter(Boolean).join(", ")}
                </dd>
              )}
            </div>
            {event.organizer && (
              <div>
                <dt>
                  <Users size={21} aria-hidden="true" /> Organizer
                </dt>
                <dd>
                  <Link to={"/organizers/" + event.organizer.id}>
                    {event.organizer.displayName}
                  </Link>
                </dd>
              </div>
            )}
          </dl>
          {event.description && (
            <section
              className="qt-detail-section"
              aria-labelledby="about-event"
            >
              <h2 id="about-event">About this event</h2>
              <p className="event-description">{event.description}</p>
              {event.tags?.length > 0 && (
                <ul className="qt-event-tags" aria-label="Event tags">
                  {event.tags.map((tag) => (
                    <li key={tag}>
                      <Link to={"/events?" + new URLSearchParams({ q: tag })}>
                        {tag}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
        <BookingSummary event={event} anchor={anchor} />
        {event.layout && (
          <section
            className="qt-detail-section qt-seating-preview"
            aria-labelledby="layout-heading"
          >
            <h2 id="layout-heading">Seating preview</h2>
            <p className="support">
              {event.totalSeats} seats in the published layout. Availability is
              shown in the booking flow.
            </p>
            <SeatMap layout={event.layout} currency={event.currency} />
          </section>
        )}
      </div>
    </>
  );
}

export function EventDetail() {
  const { id } = useParams();
  const query = useQuery({
    queryKey: ["event", id],
    queryFn: async ({ signal }) => ({
      ...(await api("/events/" + encodeURIComponent(id), { signal })),
      receivedAt: performance.now(),
    }),
  });
  return (
    <main id="main-content" className="qt-event-detail" tabIndex={-1}>
      <Container>
        <nav className="qt-detail-crumbs" aria-label="Breadcrumb">
          <Link to="/events" className="back-link">
            Back to events
          </Link>
          {query.data?.event && (
            <>
              <ChevronRight size={14} />
              <Link to={"/events?category=" + eventCategory(query.data.event)}>
                {categories[eventCategory(query.data.event)]}
              </Link>
            </>
          )}
        </nav>
        {query.isPending && <Loading>Loading event…</Loading>}
        {query.isError && (
          <>
            <h1>
              {query.error.status === 404
                ? "Event unavailable"
                : "Could not load this event"}
            </h1>
            <Failure
              error={query.error}
              retry={
                query.error.status === 404 ? undefined : () => query.refetch()
              }
            />
          </>
        )}
        {query.isSuccess && (
          <EventContent key={id} event={query.data.event} anchor={query.data} />
        )}
      </Container>
    </main>
  );
}
