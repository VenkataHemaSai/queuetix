import { useRef, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "../../design/components.jsx";
import { Failure } from "../../ui.jsx";
import { useSession } from "../auth/session.jsx";

export function TicketDownload({ id, label = "Download PDF" }) {
  const { request } = useSession();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function download() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const { ticket } = await request("/tickets/" + encodeURIComponent(id));
      const { createTicketPdf, ticketFilename } =
        await import("./ticket-pdf.js");
      const url = URL.createObjectURL(
        new Blob([await createTicketPdf(ticket)], { type: "application/pdf" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = ticketFilename(ticket.id);
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch (failure) {
      setError(
        failure.status
          ? failure
          : new Error("The PDF could not be prepared. Try downloading again."),
      );
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="qt-ticket-download">
      <Button variant="secondary" busy={busy} onClick={download}>
        <Download size={16} aria-hidden="true" />{" "}
        {busy ? "Preparing PDF…" : label}
      </Button>
      {error && <Failure error={error} />}
    </div>
  );
}
