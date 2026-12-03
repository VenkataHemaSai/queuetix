import {
  Activity,
  Hourglass,
  TicketCheck,
  UsersRound,
  Play,
} from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Badge,
  Button,
  Field,
  Notification,
} from "../../design/components.jsx";
import { Failure, Loading } from "../../ui.jsx";
import { useSession } from "../auth/session.jsx";
import { OperationsAccess } from "./access.jsx";
import {
  ManagementPage,
  Measurements,
  MetricStrip,
  SeatDistribution,
} from "./ManagementViews.jsx";

const base = "/operations/simulation";
const active = (state) =>
  ["running", "cancelling", "recovering"].includes(state);
const seconds = (ms) =>
  Number.isFinite(ms) && ms >= 0 ? (ms / 1000).toFixed(1) + " s" : null;

function Timeline({ timeline }) {
  const peak = Math.max(
    1,
    ...(timeline ?? []).map((r) => Math.max(r.waiting, r.admitted)),
  );
  return (
    <section className="ops-panel" aria-labelledby="sim-timeline-heading">
      <h2 id="sim-timeline-heading">Queue and admission timeline</h2>
      {timeline?.length ? (
        <>
          <div className="ops-rounds" aria-hidden="true">
            {timeline.map((round) => (
              <div key={round.virtualSeconds}>
                <small>{round.virtualSeconds}s</small>
                <i style={{ height: (round.waiting / peak) * 100 + "%" }} />
                <b style={{ height: (round.admitted / peak) * 100 + "%" }} />
              </div>
            ))}
          </div>
          <p className="ops-round-key">
            Waiting <span /> Admitted
          </p>
          <table className="ops-table">
            <caption>Recorded simulation rounds</caption>
            <thead>
              <tr>
                <th scope="col">Virtual seconds</th>
                <th scope="col">Waiting</th>
                <th scope="col">Admitted</th>
              </tr>
            </thead>
            <tbody>
              {timeline.map((round) => (
                <tr key={round.virtualSeconds}>
                  <th scope="row">{round.virtualSeconds}</th>
                  <td>{round.waiting}</td>
                  <td>{round.admitted}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <p className="ops-empty-note">
          No rounds have been recorded for this run.
        </p>
      )}
    </section>
  );
}

function RunSummary({ run, cancel, busy }) {
  const { result, progress, config } = run;
  const timeline = result?.timeline ?? progress?.timeline;
  const last = timeline?.at(-1);
  const sold = result?.soldSeats;
  const verified = Array.isArray(result?.integrity);
  return (
    <div className="ops-run">
      <section className="ops-panel" aria-labelledby="sim-run-heading">
        <div className="ops-panel-heading">
          <div>
            <h2 id="sim-run-heading">Latest run</h2>
            <p className="support">
              {config.users} bots · {config.seats} seats
              {run.startedAt && (
                <>
                  {" "}
                  · Started{" "}
                  <time dateTime={run.startedAt}>
                    {new Date(run.startedAt).toLocaleString()}
                  </time>
                </>
              )}
            </p>
          </div>
          {run.state === "running" && (
            <Button variant="secondary" disabled={busy} onClick={cancel}>
              Cancel simulation
            </Button>
          )}
        </div>
        <p role="status" className="ops-run-state">
          Run {run.state}. Cleanup {run.cleanup}.
        </p>
        {run.message && <p>{run.message}</p>}
        {active(run.state) && progress && (
          <p role="status">
            {progress.phase} · {progress.joined} of {config.users} joined
          </p>
        )}
        <MetricStrip
          items={[
            [
              "Duration",
              seconds(Date.parse(run.finishedAt) - Date.parse(run.startedAt)),
              Hourglass,
            ],
            ["Waiting in last round", last?.waiting, UsersRound],
            ["Admitted in last round", last?.admitted, TicketCheck],
            ["Peak active passes", result?.peakActivePasses, Activity],
          ]}
        />
      </section>
      <div className="ops-grid">
        <section className="ops-panel" aria-labelledby="sim-stock-heading">
          <h2 id="sim-stock-heading">Simulated seat inventory</h2>
          <SeatDistribution
            items={[
              ["Sold", sold, "sold"],
              [
                "Unsold",
                Number.isFinite(sold) ? config.seats - sold : null,
                "available",
              ],
            ]}
          />
          <Measurements
            items={[
              ["Buyers", result?.buyers],
              ["Tickets", result?.tickets],
            ]}
          />
        </section>
        <section className="ops-panel" aria-labelledby="sim-contention-heading">
          <h2 id="sim-contention-heading">Contention</h2>
          <p className="support">
            Conflicts occur when buyers compete for the same seats. A queue
            admission permits a booking attempt.
          </p>
          <Measurements
            items={[
              ["Hold attempts", result?.holdAttempts ?? progress?.holdAttempts],
              ["Seat conflicts", result?.conflicts ?? progress?.conflicts],
              ["Conflict retries", result?.conflictRetries],
              ["Peak DB commands/s", run.traffic?.peakPerSecond],
            ]}
          />
        </section>
      </div>
      <Timeline timeline={timeline} />
      <section className="ops-panel" aria-labelledby="sim-integrity-heading">
        <h2 id="sim-integrity-heading">Run verification</h2>
        {verified ? (
          <Badge tone={result.integrity.length ? "error" : "success"}>
            {result.integrity.length ? "Integrity failed" : "Integrity passed"}
          </Badge>
        ) : (
          <p>No integrity result was recorded.</p>
        )}
        {Number.isFinite(result?.completedUsers) && (
          <p className="support">{result.completedUsers} terminal attendees</p>
        )}
        {[...(result?.failures ?? []), ...(result?.integrity ?? [])].map(
          (issue, index) => (
            <p className="ops-run-issue" key={index}>
              {issue}
            </p>
          ),
        )}
      </section>
    </div>
  );
}

export function Simulation({ userId, request }) {
  const [users, setUsers] = useState("20");
  const [seats, setSeats] = useState("40");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const query = useQuery({
    queryKey: ["operations", userId, "simulation"],
    queryFn: ({ signal }) => request(base, { signal }),
    refetchInterval: (q) => (active(q.state.data?.run?.state) ? 2000 : 15000),
  });
  const run = query.data?.run;
  const disabled = active(run?.state) || busy || !query.isSuccess;
  async function act(cancel) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (cancel) await request(base + "/" + run.runId, { method: "DELETE" });
      else
        await request(base, {
          method: "POST",
          body: { users: Number(users), seats: Number(seats) },
        });
    } catch (failure) {
      setError(failure);
    } finally {
      await query.refetch();
      setBusy(false);
    }
  }
  return (
    <>
      <section className="ops-panel ops-sim-config" aria-labelledby="sim-title">
        <div className="ops-panel-heading">
          <h2 id="sim-title">Simulation settings</h2>
          <Badge tone="warning">Simulation</Badge>
        </div>
        <p className="support">
          One run at a time. Bot activity and mock payments stay separate from
          live events. Up to 300 bots and 2,000 seats per run.
        </p>
        <form
          className="ops-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!disabled) void act(false);
          }}
        >
          <fieldset className="ops-sim-inputs" disabled={disabled}>
            <legend className="sr-only">Simulation settings</legend>
            <Field
              label="Bot count"
              type="number"
              min="1"
              max="300"
              required
              value={users}
              onChange={(e) => setUsers(e.target.value)}
            />
            <Field
              label="Seat count"
              type="number"
              min="1"
              max="2000"
              required
              value={seats}
              onChange={(e) => setSeats(e.target.value)}
            />
          </fieldset>
          <Button type="submit" disabled={disabled}>
            <Play size={16} aria-hidden="true" /> Run demo simulation
          </Button>
        </form>
        {query.isPending && <Loading>Checking simulation status…</Loading>}
        {query.isError && <Failure error={query.error} retry={query.refetch} />}
        {error && <Notification tone="error">{error.message}</Notification>}
        {query.isSuccess && !run && (
          <p className="ops-empty-note">No simulation has run yet.</p>
        )}
      </section>
      {run && (
        <RunSummary
          run={run}
          busy={busy || query.isError}
          cancel={() => act(true)}
        />
      )}
    </>
  );
}

function Simulator() {
  const { user, request } = useSession();
  return (
    <ManagementPage
      className="ops-simulator"
      title="Demo simulation"
      description="Follow bot attendees from the queue through booking and fixture cleanup."
      action={
        <Button to="/admin" variant="secondary">
          Back to administration
        </Button>
      }
    >
      <Simulation userId={user.id} request={request} />
    </ManagementPage>
  );
}

export function SimulationPage() {
  return (
    <OperationsAccess roles={["admin"]} title="Simulation">
      <Simulator />
    </OperationsAccess>
  );
}
