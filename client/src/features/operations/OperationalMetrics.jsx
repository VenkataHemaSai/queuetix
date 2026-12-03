import { Measurements, SeatDistribution } from "./ManagementViews.jsx";

function Admissions({ data }) {
  const peak = Math.max(0, ...data.admissions.map((row) => row.count));
  const time = new Intl.DateTimeFormat(undefined, {
    timeZone: data.event.timeZone,
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <section className="ops-panel" aria-labelledby="admissions-heading">
      <h2 id="admissions-heading">Admissions per minute</h2>
      <p className="support">
        Recorded passes over the last ten minutes. The current minute is
        partial.
      </p>
      {peak > 0 ? (
        <>
          <div className="ops-chart" aria-hidden="true">
            {data.admissions.map(({ start, count }) => (
              <div key={start}>
                <span style={{ height: (count / peak) * 100 + "%" }}>
                  {count > 0 && <b>{count}</b>}
                </span>
              </div>
            ))}
          </div>
          <div className="ops-chart-axis" aria-hidden="true">
            <span>{time.format(new Date(data.admissions[0].start))}</span>
            <span>{time.format(new Date(data.admissions.at(-1).start))}</span>
          </div>
          <details>
            <summary>View admission figures</summary>
            <table className="ops-table">
              <caption className="sr-only">
                Recorded admissions per minute
              </caption>
              <thead>
                <tr>
                  <th scope="col">Minute</th>
                  <th scope="col">Admissions</th>
                </tr>
              </thead>
              <tbody>
                {data.admissions.map(({ start, count }) => (
                  <tr key={start}>
                    <th scope="row">
                      <time dateTime={start}>
                        {time.format(new Date(start))}
                      </time>
                    </th>
                    <td>{count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      ) : (
        <p className="ops-empty-note">
          {data.admissions.length
            ? "No admissions were recorded in this window."
            : "Admission history is unavailable."}
        </p>
      )}
    </section>
  );
}

export function OperationalMetrics({ data }) {
  const { metrics, bookingOutcomes } = data;
  return (
    <>
      <section className="ops-panel" aria-labelledby="activity-heading">
        <h2 id="activity-heading">Queue and checkout activity</h2>
        <Measurements
          items={[
            ["People in queue", metrics.queueLength],
            ["Active admissions", metrics.activeAdmissions],
            ["Active holds", metrics.activeHolds],
          ]}
        />
      </section>
      <Admissions data={data} />
      <section className="ops-panel" aria-labelledby="inventory-heading">
        <h2 id="inventory-heading">Seat inventory</h2>
        <SeatDistribution
          items={[
            ["Available", metrics.availableSeats, "available"],
            ["Held", metrics.heldSeats, "held"],
            ["Sold", metrics.soldSeats, "sold"],
          ]}
        />
        {metrics.availableSeats === null && (
          <p className="ops-empty-note">
            Seat inventory could not be verified.
          </p>
        )}
        <p className="support">
          Held includes seats eligible for reclaim.{" "}
          <strong>{metrics.reclaimableSeats ?? "Unavailable"}</strong> eligible
          for reclaim.
        </p>
      </section>
      <section className="ops-panel" aria-labelledby="orders-heading">
        <h2 id="orders-heading">Booking outcomes</h2>
        <p className="support">
          Orders for this event by their current status.
        </p>
        <SeatDistribution
          items={[
            ["Paid", bookingOutcomes?.paid, "paid"],
            ["Pending", bookingOutcomes?.pending, "pending"],
            ["Failed", bookingOutcomes?.failed, "failed"],
          ]}
        />
      </section>
    </>
  );
}
