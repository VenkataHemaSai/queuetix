import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { Badge, Button } from "../../design/components.jsx";
import { Loading, Failure, Empty, Pagination } from "../../ui.jsx";
import { useSession } from "../auth/session.jsx";
import { CategoryArtwork, EventPhoto } from "../events/EventPhoto.jsx";
import { formatDate, pageNumber, statusNames } from "../events/presentation.js";

export function useOperationsEvents() {
  const { user, request } = useSession();
  const [params] = useSearchParams();
  const page = pageNumber(params);
  const query = useQuery({
    queryKey: ["operations", "list", user.id, page],
    queryFn: ({ signal }) =>
      request("/operations/events?page=" + page, { signal }),
  });
  return { page, query };
}

export function EventCatalogue({ admin, page, query }) {
  const path = admin ? "/admin" : "/operations/events";
  const events = query.data?.events ?? [];
  return (
    <section className="ops-panel" aria-labelledby="manage-events-heading">
      <h2 id="manage-events-heading">Published events</h2>
      {query.isPending && <Loading>Loading events…</Loading>}
      {query.isError && <Failure error={query.error} retry={query.refetch} />}
      {query.isSuccess &&
        (!events.length ? (
          <Empty
            title={
              page === 1 ? "No published events" : "No events on this page"
            }
          >
            {page === 1
              ? "Published events you can manage appear here."
              : "Go back to the previous page to view events."}
          </Empty>
        ) : (
          <ul className="ops-catalogue">
            {events.map((event) => (
              <li key={event.id}>
                <div className="ops-event-main">
                  <div className="ops-thumb">
                    <EventPhoto
                      photo={event.cover}
                      sizes={admin ? "(min-width: 850px) 280px, 80vw" : "88px"}
                      fallback={<CategoryArtwork category={event.category} />}
                    />
                  </div>
                  <div>
                    <h3>{event.title}</h3>
                    {event.venue && (
                      <p>
                        {[event.venue, event.city].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    <time dateTime={event.startsAt}>
                      {formatDate(event.startsAt, event.timeZone)}
                    </time>
                  </div>
                </div>
                <div>
                  <div className="ops-tags">
                    <Badge
                      tone={event.status === "on_sale" ? "success" : "neutral"}
                    >
                      {statusNames[event.status]}
                    </Badge>
                    {event.isDemo && <Badge tone="warning">Demo event</Badge>}
                    {admin && event.featured && <Badge>Featured</Badge>}
                  </div>
                  {event.saleStartsAt && (
                    <p className="support">
                      Sale start{" "}
                      <time dateTime={event.saleStartsAt}>
                        {formatDate(event.saleStartsAt, event.timeZone)}
                      </time>
                    </p>
                  )}
                </div>
                <div className="ops-event-actions">
                  <Button
                    to={"/events/" + event.id}
                    variant="plain"
                    aria-label={"Preview " + event.title}
                  >
                    Preview
                  </Button>
                  <Button
                    to={"/operations/events/" + event.id}
                    variant="secondary"
                    aria-label={
                      (admin ? "Manage " : "Operations for ") + event.title
                    }
                  >
                    {admin ? "Manage" : "Operations"}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ))}
      {query.data && (
        <Pagination page={page} hasNext={query.data.hasNext} path={path} />
      )}
    </section>
  );
}
