import { ArrowLeft, CalendarDays, MapPin } from "lucide-react";
import {
  categories,
  eventCategory,
} from "../../../../shared/event-categories.js";
import { Link } from "react-router-dom";
import { Container } from "../../design/components.jsx";
import { SessionGate } from "../auth/AuthPages.jsx";
import { useSession } from "../auth/session.jsx";
import { CategoryArtwork, EventPhoto } from "../events/EventPhoto.jsx";
import { formatDate } from "../events/presentation.js";
import "./booking-experience.css";

const steps = [
  ["queue", "Waiting room"],
  ["seats", "Seats"],
  ["checkout", "Checkout"],
  ["confirmed", "Tickets"],
];

export function AttendeeOnly({ children }) {
  const { user } = useSession();
  return (
    <SessionGate>
      {user?.role === "attendee" ? (
        children
      ) : (
        <BookingFrame
          title="Attendee access required"
          back="/account"
          backLabel="Go to account"
        >
          <p className="notice">
            Sign in with an attendee account to manage bookings.
          </p>
        </BookingFrame>
      )}
    </SessionGate>
  );
}

export function BookingFrame({
  title,
  stage,
  back,
  backLabel,
  banner,
  children,
  className = "",
}) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className={"qt-reserve-page " + className}
    >
      <Container>
        <div className="qt-reserve-navigation">
          {back && (
            <Link to={back} className="qt-reserve-back">
              <ArrowLeft size={16} aria-hidden="true" />
              {backLabel}
            </Link>
          )}
          {stage && (
            <ol className="qt-booking-steps" aria-label="Booking steps">
              {steps.map(([value, label], index) => {
                return (
                  <li
                    key={value}
                    aria-current={value === stage ? "step" : undefined}
                  >
                    <span className="qt-step-number" aria-hidden="true">
                      {index + 1}
                    </span>
                    <span>{label}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        {banner ? (
          <BookingEvent event={banner} variant="banner" />
        ) : (
          <h1 className="qt-reserve-title">{title}</h1>
        )}
        {children}
      </Container>
    </main>
  );
}

export function BookingEvent({ event, variant = "card" }) {
  if (!event) return null;
  const Heading = variant === "banner" ? "h1" : "h2";
  return (
    <section
      data-variant={variant}
      className="qt-booking-event"
      aria-label="Event information"
    >
      <div className="qt-booking-event-photo">
        <EventPhoto
          photo={event.cover}
          sizes={
            variant === "banner"
              ? "(min-width: 960px) 42vw, 96vw"
              : "(min-width: 960px) 32vw, 90vw"
          }
          fallback={<CategoryArtwork category={eventCategory(event)} />}
        />
      </div>
      <div className="qt-booking-event-body">
        <div className="qt-booking-tags">
          {(event.category || event.type) && (
            <span>{categories[eventCategory(event)]}</span>
          )}
          {event.isDemo && <span>Demo event</span>}
        </div>
        <Heading>{event.title}</Heading>
        {event.startsAt && (
          <p>
            <CalendarDays size={16} aria-hidden="true" />
            <time dateTime={event.startsAt}>
              {formatDate(event.startsAt, event.timeZone)}
            </time>
          </p>
        )}
        {event.venue && (
          <p>
            <MapPin size={16} aria-hidden="true" />
            <span>{[event.venue, event.city].filter(Boolean).join(", ")}</span>
          </p>
        )}
      </div>
    </section>
  );
}
