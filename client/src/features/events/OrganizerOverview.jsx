import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarDays,
  ChartNoAxesColumn,
  Eye,
  FilePenLine,
  LayoutGrid,
  List,
  MapPin,
  Pencil,
  Plus,
  Radio,
  Search,
  Ticket,
} from "lucide-react";
import { useSession } from "../auth/session.jsx";
import { Empty, Failure, Loading, Pagination } from "../../ui.jsx";
import { Button } from "../../design/components.jsx";
import { EventArtwork, categoryIcons } from "./EventCards.jsx";
import {
  categories,
  eventCategory,
} from "../../../../shared/event-categories.js";
import { formatDate, pageNumber, statusNames } from "./presentation.js";
import { OrganizerSnapshot } from "./OrganizerSnapshot.jsx";
import "./organizer.css";
import "./organizer-dashboard.css";

function CatalogueCard({ event }) {
  const { id, title, status } = event;
  const manage = "/organizer/events/" + id;
  const draft = status === "draft";
  const category = eventCategory(event);
  const Icon = categoryIcons[category] ?? Ticket;
  return (
    <li className="org-card">
      <div className="org-cover">
        <EventArtwork category={category} cover={event.cover} caption={false} />
        <div className="org-badges">
          <span>
            <Icon aria-hidden="true" size={13} />
            {categories[category]}
          </span>
          <span data-status={status}>{statusNames[status]}</span>
        </div>
      </div>
      <div className="org-card-copy">
        <h3>
          <Link to={manage}>{title}</Link>
        </h3>
        <p>
          <MapPin size={15} />
          {[event.venue, event.city].filter(Boolean).join(", ") ||
            "Venue pending"}
        </p>
        <p>
          <CalendarDays size={15} />
          <time dateTime={event.startsAt}>
            {formatDate(event.startsAt, event.timeZone)}
          </time>
        </p>
        {event.isDemo && <span className="org-demo">Demo event</span>}
        {event.saleStartsAt && (
          <details className="org-sale-time">
            <summary>Sale schedule</summary>
            <p>Sale starts {formatDate(event.saleStartsAt, event.timeZone)}</p>
          </details>
        )}
      </div>
      <div className="org-card-actions">
        <Link to={manage} className="org-manage" aria-label={"Manage " + title}>
          Manage <ArrowRight size={16} />
        </Link>
        <Link
          to={manage + (draft ? "?step=details" : "")}
          aria-label={"Edit " + title}
          title={"Edit " + title}
        >
          <Pencil size={16} />
        </Link>
        <Link
          to={draft ? manage + "?step=review" : "/events/" + id}
          aria-label={"Preview " + title}
          title={"Preview " + title}
        >
          <Eye size={16} />
        </Link>
        {!draft && (
          <Link
            to={"/operations/events/" + id}
            aria-label={"View Operations for " + title}
            title={"View Operations for " + title}
          >
            <ChartNoAxesColumn size={16} />
          </Link>
        )}
      </div>
    </li>
  );
}

export function OrganizerOverview() {
  const { user, request } = useSession();
  const [params] = useSearchParams();
  const page = pageNumber(params);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [view, setView] = useState("grid");
  const list = useQuery({
    queryKey: ["organizer", user.id, "events", page],
    queryFn: ({ signal }) =>
      request("/organizer/events?page=" + page, { signal }),
  });
  const events = list.data?.events ?? [];
  const published = events.filter((e) => e.status !== "draft");
  const filtered = events.filter(
    (e) =>
      (!status ||
        (status === "published"
          ? e.status !== "draft"
          : e.status === status)) &&
      [e.title, e.venue, e.city].some((v) =>
        v?.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  const paginated = page > 1 || list.data?.hasNext;
  const create = (
    <Button className="org-create" to="/organizer/events/new">
      <Plus size={18} />
      Create event
    </Button>
  );
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="shell product-page organizer-home"
    >
      <div className="org-heading">
        <h1>Organizer dashboard</h1>
        <p>Manage your events, ticket sales and live operations.</p>
      </div>
      {list.isPending && (
        <div className="org-pending">
          <Loading>Loading your events…</Loading>
          <div aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <i key={i} />
            ))}
          </div>
        </div>
      )}
      {list.isError && <Failure error={list.error} retry={list.refetch} />}
      {list.isSuccess && (
        <>
          <div className="org-kpis">
            <dl
              aria-label={
                paginated ? "Event counts on this page" : "Event counts"
              }
            >
              {[
                [CalendarDays, "Events", events.length],
                [Ticket, "Published", published.length],
                [FilePenLine, "Drafts", events.length - published.length],
                [
                  Radio,
                  "On sale",
                  events.filter((e) => e.status === "on_sale").length,
                ],
              ].map((metric) => {
                const [Icon, label, value] = metric;
                return (
                  <div key={label}>
                    <dt>
                      <span>
                        <Icon aria-hidden="true" size={23} />
                      </span>
                      {label}
                      {paginated ? " on this page" : ""}
                    </dt>
                    <dd>{value}</dd>
                  </div>
                );
              })}
            </dl>
            {create}
          </div>
          {published.length > 0 && <OrganizerSnapshot events={published} />}
          <section className="org-catalog" aria-labelledby="org-catalog-title">
            <div className="org-catalog-head">
              <h2 id="org-catalog-title">Your events</h2>
              {events.length > 0 && (
                <>
                  <div
                    className="org-scopes"
                    aria-label="Event groups"
                    role="group"
                  >
                    {[
                      ["", "All events"],
                      ["published", "Published"],
                      ["draft", "Drafts"],
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={status === key}
                        onClick={() => setStatus(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="org-filters">
                    <label>
                      <Search size={15} aria-hidden="true" />
                      <input
                        type="search"
                        aria-label={
                          paginated ? "Search this page" : "Search events"
                        }
                        placeholder="Search events"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </label>
                    <select
                      aria-label={paginated ? "Status on this page" : "Status"}
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      <option value="">All statuses</option>
                      <option value="published">Published</option>
                      {Object.entries(statusNames).map(([key, name]) => (
                        <option key={key} value={key}>
                          {name}
                        </option>
                      ))}
                    </select>
                    <div
                      className="org-view"
                      role="group"
                      aria-label="Catalogue layout"
                    >
                      {[
                        [LayoutGrid, "grid"],
                        [List, "list"],
                      ].map((layout) => {
                        const [Icon, mode] = layout;
                        return (
                          <button
                            key={mode}
                            aria-label={mode + " view"}
                            title={mode + " view"}
                            aria-pressed={view === mode}
                            onClick={() => setView(mode)}
                          >
                            <Icon size={16} />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
            {!events.length ? (
              <Empty
                title={page > 1 ? "No events on this page" : "No events yet"}
              >
                {page > 1
                  ? "Go to a previous page to view your events."
                  : "Create a draft to set your event details and seating."}
              </Empty>
            ) : !filtered.length ? (
              <div>
                <Empty title="No matching events">
                  Try another title or status{paginated ? " on this page" : ""}.
                </Empty>
                <Button
                  variant="plain"
                  onClick={() => {
                    setSearch("");
                    setStatus("");
                  }}
                >
                  Clear filters
                </Button>
              </div>
            ) : (
              <ul className="org-events" data-view={view}>
                {filtered.map((event) => (
                  <CatalogueCard event={event} key={event.id} />
                ))}
              </ul>
            )}
            <Pagination
              page={page}
              hasNext={list.data.hasNext}
              path="/organizer/events"
            />
          </section>
        </>
      )}
    </main>
  );
}
