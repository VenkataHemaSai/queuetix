import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { PRODUCT_NAME } from "../../product.js";
import { formatDate } from "../events/presentation.js";

const pageWidth = 420;
const inset = 32;
const contentWidth = pageWidth - inset * 2;
const ink = rgb(0.13, 0.11, 0.09);
const brand = rgb(0.73, 0.21, 0.09);
const muted = rgb(0.41, 0.36, 0.33);

function splitLines(text, measure) {
  const lines = [];
  let line = "";
  for (const word of text.split(" ")) {
    const candidate = line ? line + " " + word : word;
    if (measure(candidate) <= contentWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const glyph of word) {
      if (line && measure(line + glyph) > contentWidth) {
        lines.push(line);
        line = "";
      }
      line += glyph;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function ticketText(text, font, size, bold = false) {
  const value = Array.from(String(text), (letter) =>
    letter.codePointAt(0) < 32 ? " " : letter,
  )
    .join("")
    .replace(/\s+/gu, " ")
    .trim();
  const step = size * 1.3;
  try {
    const lines = splitLines(value, (line) =>
      font.widthOfTextAtSize(line, size),
    );
    return {
      height: lines.length * step,
      draw(_pdf, page, y, color) {
        lines.forEach((text, index) =>
          page.drawText(text, {
            x: inset,
            y: y - index * step,
            size,
            font,
            color,
          }),
        );
      },
    };
  } catch {
    // Preserve names outside the standard PDF font's character set.
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    canvas.width = Math.ceil(contentWidth * 3);
    const lettering = (bold ? "bold " : "") + size * 3 + "px sans-serif";
    context.font = lettering;
    const lines = splitLines(
      value,
      (line) => context.measureText(line).width / 3,
    );
    const height = lines.length * step;
    canvas.height = Math.ceil((height + size * 0.35) * 3);
    context.font = lettering;
    context.fillStyle = "#0f172a";
    lines.forEach((line, index) =>
      context.fillText(line, 0, (size + index * step) * 3),
    );
    return {
      height,
      async draw(pdf, page, y) {
        const image = await pdf.embedPng(canvas.toDataURL("image/png"));
        page.drawImage(image, {
          x: inset,
          y: y + size - canvas.height / 3,
          width: canvas.width / 3,
          height: canvas.height / 3,
        });
      },
    };
  }
}

function drawQr(page, payload, x, y, side) {
  const { modules } = QRCode.create(payload, { errorCorrectionLevel: "M" });
  const quiet = 4;
  const cells = modules.size + quiet * 2;
  const cell = Math.floor(side / cells);
  const offset = (side - cells * cell) / 2;
  const left = Math.round(x + offset);
  const bottom = Math.round(y + offset);
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col))
        page.drawRectangle({
          x: left + (quiet + col) * cell,
          y: bottom + (modules.size - row - 1 + quiet) * cell,
          width: cell,
          height: cell,
          color: rgb(0, 0, 0),
        });
    }
  }
}

export async function createTicketPdf(ticket) {
  if (
    !/^[a-f\d]{24}\.[a-f\d]{64}$/i.test(ticket.qrPayload) ||
    ticket.qrPayload.split(".")[0] !== ticket.id
  )
    throw new Error("The ticket reference did not match its entry code.");

  const pdf = await PDFDocument.create();
  pdf.setTitle(PRODUCT_NAME + " ticket - " + ticket.event.title);
  pdf.setAuthor(PRODUCT_NAME);
  const [normal, bold] = await Promise.all([
    pdf.embedFont(StandardFonts.Helvetica),
    pdf.embedFont(StandardFonts.HelveticaBold),
  ]);
  const display = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const title = ticketText(ticket.event.title, display, 25, true);
  const venue = ticketText(ticket.event.venue, normal, 12);
  const date = ticketText(
    formatDate(ticket.event.startsAt, ticket.event.timeZone),
    normal,
    12,
  );
  const seat = ticketText(
    "Seat " +
      ticket.seat.label +
      "  |  Section " +
      ticket.seat.section.toUpperCase(),
    bold,
    15,
    true,
  );
  const status =
    ticket.status === "used"
      ? "Redeemed ticket"
      : ticket.status === "valid"
        ? "Valid ticket"
        : "Inactive ticket";
  const line = ticketText(
    status + (ticket.event.isDemo ? "  |  Demo event" : ""),
    normal,
    11,
  );
  const height =
    520 + title.height + venue.height + date.height + seat.height + line.height;
  const page = pdf.addPage([pageWidth, height]);
  page.drawRectangle({
    x: 0,
    y: height - 6,
    width: pageWidth,
    height: 6,
    color: brand,
  });
  const markY = height - 50;
  page.drawRectangle({
    x: inset,
    y: markY,
    width: 27,
    height: 17,
    color: brand,
  });
  for (const x of [inset, inset + 27])
    page.drawCircle({ x, y: markY + 8.5, size: 3, color: rgb(1, 1, 1) });
  page.drawLine({
    start: { x: inset + 18, y: markY + 3 },
    end: { x: inset + 18, y: markY + 14 },
    dashArray: [2, 2],
    color: rgb(1, 1, 1),
    thickness: 1,
  });
  page.drawText(PRODUCT_NAME, {
    x: inset + 34,
    y: height - 49,
    size: 23,
    font: display,
    color: brand,
  });
  page.drawText("ENTRY TICKET", {
    x: inset,
    y: height - 76,
    size: 10,
    font: bold,
    color: muted,
  });
  let y = height - 113;
  for (const [block, color, gap] of [
    [title, ink, 8],
    [venue, ink, 3],
    [date, muted, 14],
    [seat, ink, 3],
    [line, muted, 12],
  ]) {
    await block.draw(pdf, page, y, color);
    y -= block.height + gap;
  }
  page.drawLine({
    start: { x: inset, y: y + 2 },
    end: { x: pageWidth - inset, y: y + 2 },
    dashArray: [4, 4],
    color: muted,
    thickness: 0.5,
  });
  const side = 224;
  drawQr(page, ticket.qrPayload, (pageWidth - side) / 2, y - side - 17, side);
  page.drawLine({
    start: { x: inset, y: 91 },
    end: { x: pageWidth - inset, y: 91 },
    thickness: 0.5,
    color: muted,
    dashArray: [3, 4],
  });
  page.drawText("Ticket reference", {
    x: inset,
    y: 70,
    size: 10,
    font: bold,
    color: muted,
  });
  page.drawText(ticket.id, {
    x: inset,
    y: 53,
    size: 10,
    font: normal,
    color: ink,
  });
  page.drawText("Order " + ticket.order.id, {
    x: inset,
    y: 35,
    size: 10,
    font: normal,
    color: muted,
  });
  return pdf.save();
}

export function ticketFilename(id) {
  return /^[a-f\d]{24}$/i.test(id)
    ? "queuetix-ticket-" + id.toLowerCase() + ".pdf"
    : "queuetix-ticket.pdf";
}
