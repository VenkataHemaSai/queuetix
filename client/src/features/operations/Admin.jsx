import { CalendarDays, Ticket, Star } from "lucide-react";
import { Button } from "../../design/components.jsx";
import { EventCatalogue, useOperationsEvents } from "./EventCatalogue.jsx";
import { ManagementPage, MetricStrip } from "./ManagementViews.jsx";
import { OperationsAccess } from "./access.jsx";

function AdminOverview() {
  const { page, query } = useOperationsEvents();
  const events = query.data?.events;
  return (
    <ManagementPage
      className="ops-admin"
      title="Administration"
      description="Manage published events, staff access and discovery placement."
      action={<Button to="/operations/simulation">Open simulator</Button>}
    >
      {query.isSuccess && (
        <section className="ops-panel" aria-labelledby="admin-counts">
          <h2 id="admin-counts">Published events on this page</h2>
          <MetricStrip
            items={[
              ["Events", events.length, CalendarDays],
              [
                "On sale",
                events.filter((event) => event.status === "on_sale").length,
                Ticket,
              ],
              [
                "Featured",
                events.every((event) => typeof event.featured === "boolean")
                  ? events.filter((event) => event.featured).length
                  : null,
                Star,
              ],
            ]}
          />
        </section>
      )}
      <EventCatalogue admin page={page} query={query} />
    </ManagementPage>
  );
}

export function Admin() {
  return (
    <OperationsAccess roles={["admin"]} title="Administration">
      <AdminOverview />
    </OperationsAccess>
  );
}
