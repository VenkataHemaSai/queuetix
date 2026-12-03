import { useState } from "react";
import {
  Armchair,
  ArrowUpRight,
  LockKeyhole,
  TicketCheck,
  UsersRound,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Failure, Loading } from "../../ui.jsx";
import { useEventMetrics } from "../operations/EventMetrics.jsx";
import { formatDate } from "./presentation.js";

const stock = [
  ["soldSeats", "Sold seats"],
  ["heldSeats", "Held seats"],
  ["availableSeats", "Available"],
];
const activity = [
  ["queueLength", "People in queue", UsersRound],
  ["activeAdmissions", "Active admissions", TicketCheck],
  ["activeHolds", "Active holds", LockKeyhole],
  ["availableSeats", "Available seats", Armchair],
];
const percent = new Intl.NumberFormat(undefined, {
  style: "percent",
  maximumFractionDigits: 1,
});

export function InventoryRing({ metrics }) {
  const complete = stock.every(
    ([key]) => Number.isInteger(metrics[key]) && metrics[key] >= 0,
  );
  const total = complete
    ? stock.reduce((sum, [key]) => sum + metrics[key], 0)
    : null;
  let offset = 0;
  return (
    <div className="org-stock">
      <div className="org-ring">
        {total > 0 && (
          <svg viewBox="0 0 100 100" aria-hidden="true">
            {stock.map(([key]) => {
              const share = (metrics[key] / total) * 100;
              const start = offset;
              offset += share;
              const arc =
                share === 100 ? 100 : share - Math.min(0.8, share / 4);
              return (
                share > 0 && (
                  <circle
                    key={key}
                    data-stock={key}
                    cx="50"
                    cy="50"
                    r="43"
                    pathLength="100"
                    fill="none"
                    strokeWidth="13"
                    strokeDasharray={arc + " " + (100 - arc)}
                    strokeDashoffset={-start}
                    transform="rotate(-90 50 50)"
                  />
                )
              );
            })}
          </svg>
        )}
        <div>
          {complete ? (
            <>
              <span>Available</span>
              <strong>{metrics.availableSeats.toLocaleString()}</strong>
              <small>{total.toLocaleString()} seats total</small>
            </>
          ) : (
            <span>Inventory incomplete</span>
          )}
        </div>
      </div>
      <dl className="org-legend">
        {stock.map(([key, label]) => (
          <div key={key}>
            <dt>
              <i data-stock={key} />
              {label}
            </dt>
            <dd>
              {metrics[key]?.toLocaleString() ?? "Unavailable"}
              {total > 0 && (
                <small>{percent.format(metrics[key] / total)}</small>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function OrganizerSnapshot({ events }) {
  const [selectedId, setSelectedId] = useState("");
  const selected = events.find((e) => e.id === selectedId) ?? events[0];
  const query = useEventMetrics(selected.id);
  const values = query.data?.metrics;
  return (
    <div className="org-snapshot">
      <section className="org-panel" aria-labelledby="org-inventory-heading">
        <header>
          <div>
            <h2 id="org-inventory-heading">Seat inventory</h2>
            <p>{selected.title}</p>
          </div>
        </header>
        {values && !query.isError ? (
          <InventoryRing metrics={values} />
        ) : (
          <p className="support">
            {query.isError ? "Inventory unavailable." : "Loading inventory…"}
          </p>
        )}
      </section>
      <section className="org-panel" aria-labelledby="org-ops-heading">
        <header>
          <h2 id="org-ops-heading">Operations summary</h2>
          {events.length > 1 ? (
            <select
              aria-label="Published event"
              value={selected.id}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title}
                </option>
              ))}
            </select>
          ) : (
            <p>{selected.title}</p>
          )}
        </header>
        {query.isPending && <Loading>Loading event metrics…</Loading>}
        {query.isError && <Failure error={query.error} retry={query.refetch} />}
        {values && !query.isError && (
          <>
            <dl className="org-activity">
              {activity.map((metric) => {
                const [key, label, Icon] = metric;
                return (
                  <div key={key}>
                    <dt>
                      <Icon aria-hidden="true" size={23} />
                      {label}
                    </dt>
                    <dd data-unknown={values[key] == null}>
                      {values[key]?.toLocaleString() ?? "Unavailable"}
                    </dd>
                  </div>
                );
              })}
            </dl>
            <div className="org-ops-foot">
              <span>
                Sold seats <b>{values.soldSeats ?? "Unavailable"}</b> · Eligible
                for reclaim <b>{values.reclaimableSeats ?? "Unavailable"}</b>
              </span>
              <time
                dateTime={query.data.asOf}
                title={formatDate(query.data.asOf, selected.timeZone)}
              >
                Updated{" "}
                {new Intl.DateTimeFormat(undefined, {
                  hour: "numeric",
                  minute: "2-digit",
                  timeZone: selected.timeZone,
                  timeZoneName: "short",
                }).format(new Date(query.data.asOf))}
              </time>
            </div>
          </>
        )}
        <Link
          className="org-report-link"
          to={"/operations/events/" + selected.id}
        >
          Open event report <ArrowUpRight size={15} />
        </Link>
      </section>
    </div>
  );
}
