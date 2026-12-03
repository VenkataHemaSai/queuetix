import { expect, test } from "vitest";
import { PDFDocument } from "pdf-lib";
import { createTicketPdf, ticketFilename } from "./ticket-pdf.js";

const id = "1234567890abcdef12345678";
const ticket = {
  id,
  status: "valid",
  qrPayload: id + "." + "b".repeat(64),
  event: {
    title: "Midnight Cinema",
    venue: "Orchard Courtyard",
    startsAt: "2027-01-06T18:30:00Z",
    timeZone: "Asia/Kolkata",
  },
  seat: { label: "A1", section: "main" },
  order: { id: "0123456789abcdef01234567" },
};

test("ticket PDF is a single page with a QueueTix title and a safe filename", async () => {
  const document = await PDFDocument.load(await createTicketPdf(ticket));
  expect(document.getPageCount()).toBe(1);
  expect(document.getAuthor()).toBe("QueueTix");
  expect(document.getTitle()).toContain("Midnight Cinema");
  expect(ticketFilename(id)).toBe("queuetix-ticket-" + id + ".pdf");
  expect(ticketFilename("../../index.html")).toBe("queuetix-ticket.pdf");
});

test("PDF generation rejects a malformed or mismatched signed code", async () => {
  await expect(
    createTicketPdf({ ...ticket, qrPayload: "invalid" }),
  ).rejects.toThrow("reference");
  await expect(
    createTicketPdf({ ...ticket, id: "a".repeat(24) }),
  ).rejects.toThrow("reference");
});
