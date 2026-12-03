import {
  Armchair,
  Clock3,
  CalendarDays,
  MapPin,
  UsersRound,
  Ticket,
  ShieldCheck,
  ArrowLeftRight,
  RotateCw,
} from "lucide-react";
import { CategoryArtwork, EventPhoto } from "../events/EventPhoto.jsx";
import { categories } from "../../../../shared/event-categories.js";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Badge, Button } from "../../design/components.jsx";
import { Failure, Loading } from "../../ui.jsx";
import { useSession } from "../auth/session.jsx";
import { formatDate, statusNames } from "../events/presentation.js";
import { OperationsAccess } from "./access.jsx";
import { useEventMetrics } from "./EventMetrics.jsx";
import { FeaturedToggle } from "./FeaturedToggle.jsx";
import { EventCatalogue, useOperationsEvents } from "./EventCatalogue.jsx";
import { ManagementPage, MetricStrip } from "./ManagementViews.jsx";
import { OperationalMetrics } from "./OperationalMetrics.jsx";
import { StaffAssignments } from "./StaffAssignments.jsx";

const roles = ["organizer", "admin"];

function EventList() {
  const { user } = useSession();
  const { page, query } = useOperationsEvents();
  return (
    <ManagementPage
      title="Event operations"
      description="Select an event to monitor its inventory, queue and booking activity."
      action={
        user.role === "admin" && (
          <Button to="/operations/simulation" variant="secondary">
            Open simulator
          </Button>
        )
      }
    >
      <EventCatalogue page={page} query={query} />
    </ManagementPage>
  );
}

function Integrity({ id, zone, request }) {
  const [lastCompleted, setLastCompleted] = useState(null);
  const [busy, setBusy] = useState(false);
  const [fault, setFault] = useState(null);
  async function run() {
    if (busy) return;
    setBusy(true);
    setFault(null);
    try {
      setLastCompleted(
        await request("/operations/events/" + id + "/integrity", {
          method: "POST",
        }),
      );
    } catch (error) {
      setFault(error);
    } finally {
      setBusy(false);
    }
  }
  const checkTime = lastCompleted && (
    <time dateTime={lastCompleted.checkedAt}>
      {formatDate(lastCompleted.checkedAt, zone)}
    </time>
  );
  return (
    <section
      className="ops-panel ops-integrity"
      aria-labelledby="integrity-heading"
    >
      <h2 id="integrity-heading">
        <ShieldCheck size={20} aria-hidden="true" /> Inventory integrity
      </h2>
      {!busy && !fault && !lastCompleted && <Badge>Not yet checked</Badge>}
      <p className="support">
        Check seat ownership, tickets and booking counts for this event.
      </p>
      <Button variant="secondary" disabled={busy} onClick={run}>
        Run integrity check
      </Button>
      {busy && <Loading>Checking event integrity…</Loading>}
      {fault && (
        <>
          <p>
            <strong>Latest check could not complete.</strong>
          </p>
          <Failure error={fault} />
        </>
      )}
      {lastCompleted && (busy || fault) && (
        <p className="support">
          Last completed check · {lastCompleted.status} · {checkTime}
        </p>
      )}
      {lastCompleted && !busy && !fault && (
        <div
          className={
            "notice" + (lastCompleted.status === "FAIL" ? " notice-error" : "")
          }
        >
          <p role="status">
            <strong>{lastCompleted.status}</strong> · {checkTime}
          </p>
          {lastCompleted.issues.length > 0 && (
            <>
              <ul>
                {lastCompleted.issues.map((issue, index) => (
                  <li key={index}>{issue}</li>
                ))}
              </ul>
              {lastCompleted.issueCount > lastCompleted.issues.length && (
                <p>
                  {lastCompleted.issueCount - lastCompleted.issues.length} more
                  issues.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

function EventDashboard() {
  const { id } = useParams();
  const { request, user } = useSession();
  const query = useEventMetrics(id);
  const data = query.data;
  return (
    <ManagementPage
      className="ops-dashboard"
      title="Operations dashboard"
      action={
        <div className="actions">
          <Link className="ops-switch" to="/operations/events">
            <ArrowLeftRight size={15} /> All operations events
          </Link>
          {data && user.role === "organizer" && (
            <Button variant="secondary" to={"/organizer/events/" + id}>
              Manage Event
            </Button>
          )}
          {data && user.role === "admin" && (
            <Button variant="secondary" to={"/events/" + id}>
              Preview event
            </Button>
          )}
        </div>
      }
    >
      {query.isPending && <Loading>Loading event metrics…</Loading>}
      {query.isError && <Failure error={query.error} retry={query.refetch} />}
      {data && (
        <>
          <section className="ops-event-banner" aria-label="Selected event">
            <div className="ops-banner-art">
              <EventPhoto
                photo={data.event.cover}
                sizes="(min-width: 900px) 270px, 95vw"
                fallback={<CategoryArtwork category={data.event.category} />}
              />
            </div>
            <div className="ops-banner-body">
              <div className="ops-tags">
                <Badge
                  tone={data.event.status === "on_sale" ? "success" : "neutral"}
                >
                  {statusNames[data.event.status]}
                </Badge>
                {data.event.category && (
                  <Badge>{categories[data.event.category]}</Badge>
                )}
              </div>
              <h2>{data.event.title}</h2>
              <div className="ops-event-facts">
                {data.event.startsAt && (
                  <span>
                    <CalendarDays size={15} />
                    {formatDate(data.event.startsAt, data.event.timeZone)}
                  </span>
                )}
                {data.event.venue && (
                  <span>
                    <MapPin size={15} />
                    {[data.event.venue, data.event.city]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                )}
                {data.event.totalSeats != null && (
                  <span>
                    <Armchair size={15} />
                    Capacity {data.event.totalSeats}
                  </span>
                )}
              </div>
            </div>
            <div className="ops-snapshot">
              <p className="support">
                {query.isError ? "Last successful snapshot" : "Last updated"}{" "}
                <time dateTime={data.asOf}>
                  {formatDate(data.asOf, data.event.timeZone)}
                </time>
              </p>
              <Button
                variant="secondary"
                disabled={query.isFetching}
                onClick={() => query.refetch()}
              >
                <RotateCw size={15} /> Refresh metrics
              </Button>
            </div>
          </section>
          <MetricStrip
            items={[
              ["Total seats", data.event.totalSeats, Armchair],
              ["Available seats", data.metrics.availableSeats, Armchair],
              ["Held seats", data.metrics.heldSeats, Clock3],
              ["Sold seats", data.metrics.soldSeats, Ticket],
              ["Active passes", data.metrics.activeAdmissions, UsersRound],
            ]}
          />
          <div className="ops-report-grid">
            <OperationalMetrics data={data} />
            <Integrity
              key={id}
              id={id}
              zone={data.event.timeZone}
              request={request}
            />
          </div>
          {user.role === "admin" && (
            <div className="ops-grid">
              <FeaturedToggle key={id} id={id} />
              <StaffAssignments key={id} id={id} />
            </div>
          )}
        </>
      )}
    </ManagementPage>
  );
}

export function Dashboard({ detail }) {
  return (
    <OperationsAccess roles={roles} title="Operations">
      {detail ? <EventDashboard /> : <EventList />}
    </OperationsAccess>
  );
}
