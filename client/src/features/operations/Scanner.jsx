import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Camera,
  CircleCheck,
  CircleX,
  ScanLine,
  ShieldAlert,
  TicketCheck,
} from "lucide-react";
import { Button, Field } from "../../design/components.jsx";
import { Empty, Failure, Loading } from "../../ui.jsx";
import { useSession } from "../auth/session.jsx";
import { formatDate } from "../events/presentation.js";
import { OperationsAccess } from "./access.jsx";
import { ManagementPage } from "./ManagementViews.jsx";
import "./operations.css";

function stopTracks(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}
function cameraMessage(error) {
  if (error.name === "NotAllowedError" || error.name === "SecurityError")
    return "Camera access was denied. Allow it in your browser settings or enter the ticket code below.";
  if (["NotFoundError", "NotReadableError"].includes(error.name))
    return "The camera is unavailable. Check the device or enter the ticket code below.";
  return "The camera could not start. Try again or enter the ticket code below.";
}

function EventScanner({ event, refreshAssignments }) {
  const { user, request } = useSession();
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState("off");
  const [cameraError, setCameraError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [fault, setFault] = useState(null);
  const capture = useRef(null);
  const pending = useRef(null);
  const preview = useRef(null);
  const history = useQuery({
    queryKey: ["staff", user.id, event.id, "scans"],
    queryFn: ({ signal }) =>
      request("/staff/events/" + event.id + "/scans", { signal }),
  });

  const releaseCamera = useCallback(() => {
    const active = capture.current;
    if (!active) return;
    capture.current = null;
    active.controls?.stop();
    stopTracks(active.stream);
    if (preview.current) preview.current.srcObject = null;
  }, []);

  useEffect(
    () => () => {
      releaseCamera();
      pending.current?.abort();
    },
    [releaseCamera],
  );

  async function validate(payload) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    releaseCamera();
    setCamera("off");
    setBusy(true);
    setResult(null);
    setFault(null);
    try {
      const response = await request("/tickets/validate", {
        method: "POST",
        body: { eventId: event.id, payload },
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setCode("");
        setResult(response);
        void history.refetch();
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        if (failure.code === "ALREADY_USED") {
          setCode("");
          setResult({ ...failure.fields, status: "used" });
          void history.refetch();
        } else if (failure.code === "INVALID_TICKET") {
          setCode("");
          setResult({ status: "invalid" });
        } else if (
          failure.code === "EVENT_ACCESS_REQUIRED" ||
          failure.status === 403
        ) {
          setCode("");
          setResult({ status: "unauthorized" });
        } else {
          setFault(failure);
        }
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function start() {
    if (capture.current || pending.current) return;
    const active = {};
    capture.current = active;
    setCamera("starting");
    setCameraError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw new Error("Camera unavailable");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      });
      if (capture.current !== active) {
        stopTracks(stream);
        return;
      }
      active.stream = stream;
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      if (capture.current !== active) return;
      const reader = new BrowserQRCodeReader();
      const controls = await reader.decodeFromStream(
        stream,
        preview.current,
        (decoded) => {
          if (decoded && capture.current === active)
            void validate(decoded.getText());
        },
      );
      if (capture.current !== active) {
        controls.stop();
        return;
      }
      active.controls = controls;
      setCamera("on");
    } catch (error) {
      if (capture.current !== active) return;
      releaseCamera();
      setCamera("off");
      setCameraError({ message: cameraMessage(error) });
    }
  }

  return (
    <div className="ops-scanner-grid">
      <section className="ops-panel" aria-labelledby="scan-heading">
        <h2 id="scan-heading">Validate a ticket</h2>
        <p className="support">
          {event.title} · {event.venue}
        </p>
        <div className="ops-camera" data-camera={camera}>
          <video
            aria-label="Camera preview"
            ref={preview}
            autoPlay
            playsInline
            muted
            hidden={camera === "off"}
          />
          {camera === "off" && (
            <div className="ops-camera-placeholder">
              <ScanLine size={38} aria-hidden="true" />
              <p>Camera is off</p>
            </div>
          )}
          {camera !== "starting" && (
            <span className="ops-camera-target" aria-hidden="true" />
          )}
          {camera === "starting" && (
            <p className="ops-camera-placeholder" role="status">
              Opening camera…
            </p>
          )}
        </div>
        <p className="support">
          Center the ticket QR code in the frame. Check the selected event
          before scanning.
        </p>
        {camera === "on" && (
          <p role="status" className="ops-camera-live">
            Camera active
          </p>
        )}
        {camera === "off" ? (
          <Button disabled={busy} onClick={start}>
            <Camera size={17} aria-hidden="true" />
            Start camera
          </Button>
        ) : (
          <Button
            variant="secondary"
            onClick={() => {
              releaseCamera();
              setCamera("off");
            }}
          >
            Stop camera
          </Button>
        )}
        {cameraError && <Failure error={cameraError} />}
        {busy && <Loading>Validating ticket…</Loading>}
        {fault && <Failure error={fault} />}
        {result && <ScanResult result={result} zone={event.timeZone} />}
        {result?.status === "unauthorized" && (
          <Button variant="secondary" onClick={refreshAssignments}>
            Refresh event assignments
          </Button>
        )}
        <form
          className="ops-form ops-manual-code"
          onSubmit={(submit) => {
            submit.preventDefault();
            if (code.trim()) void validate(code.trim());
          }}
        >
          <Field
            label="Ticket code"
            hint="Paste the signed ticket code if you cannot scan the QR."
            autoComplete="off"
            spellCheck={false}
            maxLength={200}
            value={code}
            disabled={busy}
            onChange={(event) => setCode(event.target.value)}
          />
          <Button
            type="submit"
            variant="secondary"
            disabled={busy || !code.trim()}
          >
            Validate code
          </Button>
        </form>
      </section>
      <section
        className="ops-panel scanner-history"
        aria-labelledby="history-heading"
      >
        <h2 id="history-heading">Recent check-ins</h2>
        {history.isPending && <Loading>Loading check-ins…</Loading>}
        {history.isError && (
          <Failure error={history.error} retry={() => history.refetch()} />
        )}
        {history.isSuccess &&
          (history.data.scans.length ? (
            <ul className="booking-lines">
              {history.data.scans.map((scan) => (
                <li key={scan.id}>
                  <strong>
                    {scan.seat ? "Seat " + scan.seat.label : "Seat unavailable"}
                  </strong>
                  <span>
                    Used ·{" "}
                    <time dateTime={scan.scannedAt}>
                      {formatDate(scan.scannedAt, event.timeZone)}
                    </time>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>No tickets have been redeemed for this event.</p>
          ))}
      </section>
    </div>
  );
}

function ScanResult({ result, zone }) {
  const messages = {
    valid: ["Valid", "Ticket redeemed.", CircleCheck, "success"],
    used: [
      "Already used",
      "This ticket was redeemed earlier.",
      TicketCheck,
      "warning",
    ],
    invalid: [
      "Invalid",
      "Check that the code is intact and the ticket is for the selected event.",
      CircleX,
      "error",
    ],
    unauthorized: [
      "Event access required",
      "Your staff account cannot scan tickets for this event. Ask an administrator to check your assignment.",
      ShieldAlert,
      "error",
    ],
  };
  const [label, guidance, Icon, tone] = messages[result.status];
  return (
    <div
      className={"ops-scan-result qt-notice qt-notice-" + tone}
      role="status"
    >
      <p>
        <Icon size={21} aria-hidden="true" />
        <strong>{label}</strong>
      </p>
      <p>{guidance}</p>
      {result.seat && (
        <p>
          {result.event.title} · Seat {result.seat.label}
        </p>
      )}
      {result.scannedAt && (
        <p>
          Checked in{" "}
          <time dateTime={result.scannedAt}>
            {formatDate(result.scannedAt, zone)}
          </time>
        </p>
      )}
    </div>
  );
}

function ScannerPage() {
  const { user, request } = useSession();
  const [selected, setSelected] = useState("");
  const query = useQuery({
    queryKey: ["staff", user.id, "events"],
    queryFn: ({ signal }) => request("/staff/events", { signal }),
  });
  const events = query.data?.events ?? [];
  const event = events.find(({ id }) => id === selected) ?? events[0];
  return (
    <ManagementPage
      className="ops-staff"
      title="Staff scanner"
      description="Redeem tickets for your assigned events."
    >
      <details className="ops-staff-account">
        <summary>Staff account ID</summary>
        <p className="support">
          Share this ID with an administrator who manages event assignments.
        </p>
        <code>{user.id}</code>
      </details>
      {query.isPending && <Loading>Loading assigned events…</Loading>}
      {query.isError && (
        <Failure error={query.error} retry={() => query.refetch()} />
      )}
      {query.data && !events.length && (
        <Empty title="No assigned events">
          Ask an administrator to assign your staff account to an event.
        </Empty>
      )}
      {event && (
        <>
          <Field
            as="select"
            className="scanner-event"
            label="Select event"
            value={event.id}
            onChange={(event) => setSelected(event.target.value)}
          >
            {events.map(({ id, title }) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </Field>
          <EventScanner
            key={event.id}
            event={event}
            refreshAssignments={() => query.refetch()}
          />
        </>
      )}
    </ManagementPage>
  );
}

export function StaffScanner() {
  return (
    <OperationsAccess roles={["staff"]} title="Staff">
      <ScannerPage />
    </OperationsAccess>
  );
}
