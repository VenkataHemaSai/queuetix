import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import QRCode from "qrcode";
import { ArrowRight } from "lucide-react";
import { PRODUCT_NAME } from "../../product.js";
import { Button } from "../../design/components.jsx";
import { Empty, Failure, Loading, Pagination } from "../../ui.jsx";
import { useSession } from "../auth/session.jsx";
import { formatDate, formatPrice, pageNumber } from "../events/presentation.js";
import { AttendeeOnly, BookingEvent, BookingFrame } from "./BookingFrame.jsx";
import { TicketDownload } from "./TicketDownload.jsx";

function TicketQr({ payload }) {
  const [image, setImage] = useState(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(payload, {
      width: 240,
      margin: 4,
      errorCorrectionLevel: "M",
    })
      .then((result) => {
        if (active) setImage(result);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [payload, retry]);
  if (error)
    return (
      <Failure
        error={{ message: "The QR code could not be displayed." }}
        retry={() => {
          setError(false);
          setRetry(retry + 1);
        }}
      />
    );
  return image ? (
    <img
      src={image}
      width="240"
      height="240"
      alt="Ticket QR code for entry"
      loading="lazy"
    />
  ) : (
    <p className="support">Preparing QR code…</p>
  );
}

function hasPassed(event) {
  return event.status === "ended" || Date.parse(event.startsAt) <= Date.now();
}

function ticketStatus(ticket) {
  if (ticket.status === "used") return "Redeemed";
  return ticket.status === "valid" ? "Valid ticket" : "Inactive ticket";
}

function TicketGroup({ tickets }) {
  const { event, order } = tickets[0];
  return (
    <article className="qt-wallet-booking">
      <header className="qt-wallet-event">
        <BookingEvent event={event} />
        <Link to={"/checkout/" + order.id}>View confirmed order</Link>
      </header>
      <ul className="qt-wallet-seats">
        {tickets.map((ticket) => (
          <li key={ticket.id}>
            <div className="qt-wallet-code">
              {ticket.status === "valid" && (
                <TicketQr key={ticket.qrPayload} payload={ticket.qrPayload} />
              )}
            </div>
            <div className="qt-wallet-seat">
              <span className="qt-wallet-status" data-status={ticket.status}>
                {ticketStatus(ticket)}
              </span>
              <p className="qt-ticket-seat">
                Seat{" "}
                <span>
                  {ticket.seat.label} · Section{" "}
                  {ticket.seat.section.toUpperCase()}
                </span>
              </p>
              <p>{formatPrice(ticket.seat.price, order.currency)}</p>
              {ticket.status === "used" && ticket.scannedAt && (
                <p>
                  Checked in{" "}
                  <time dateTime={ticket.scannedAt}>
                    {formatDate(ticket.scannedAt, event.timeZone)}
                  </time>
                </p>
              )}
            </div>
            <div className="qt-ticket-actions">
              <Button to={"/tickets/" + ticket.id} variant="plain">
                Ticket details <ArrowRight size={16} aria-hidden="true" />
              </Button>
              <TicketDownload id={ticket.id} />
            </div>
          </li>
        ))}
      </ul>
    </article>
  );
}

function byOrder(tickets) {
  const orders = new Map();
  for (const ticket of tickets) {
    const key = ticket.order.id;
    if (!orders.has(key)) orders.set(key, []);
    orders.get(key).push(ticket);
  }
  return [...orders.values()];
}

function TicketList() {
  const { user, request } = useSession();
  const [params] = useSearchParams();
  const page = pageNumber(params);
  const order = params.get("orderId");
  const query = useQuery({
    queryKey: ["booking", user.id, "tickets", page, order],
    queryFn: ({ signal }) =>
      request(
        "/tickets/my?" +
          new URLSearchParams({ page, ...(order && { orderId: order }) }),
        { signal },
      ),
  });
  const tickets = query.data?.tickets ?? [];
  const upcoming = tickets.filter(({ event }) => !hasPassed(event));
  const past = tickets.filter(({ event }) => hasPassed(event));
  return (
    <BookingFrame
      title="My tickets"
      back={order ? "/checkout/" + encodeURIComponent(order) : "/events"}
      backLabel={order ? "Back to order" : "Discover events"}
    >
      {order && (
        <p className="qt-order-reference">
          Order <strong>{order}</strong> ·{" "}
          <Link to="/tickets">View all tickets</Link>
        </p>
      )}
      {query.isPending && <Loading>Loading your tickets…</Loading>}
      {query.isError && (
        <Failure error={query.error} retry={() => query.refetch()} />
      )}
      {query.isSuccess && (
        <>
          {!tickets.length && (
            <Empty
              title={order ? "No tickets for this order" : "No tickets yet"}
            >
              Tickets appear here after a booking is confirmed.
            </Empty>
          )}
          {[
            ["Upcoming events", upcoming],
            ["Past events", past],
          ].map(
            ([label, group]) =>
              group.length > 0 && (
                <section
                  key={label}
                  className="qt-ticket-collection"
                  aria-label={label}
                >
                  <h2>{label}</h2>
                  <div className="qt-wallet">
                    {byOrder(group).map((tickets) => (
                      <TicketGroup
                        key={tickets[0].order.id}
                        tickets={tickets}
                      />
                    ))}
                  </div>
                </section>
              ),
          )}
          <Pagination
            page={page}
            hasNext={query.data.hasNext}
            path="/tickets"
            params={params}
          />
        </>
      )}
    </BookingFrame>
  );
}

function TicketDetails({ id }) {
  const { user, request } = useSession();
  const query = useQuery({
    queryKey: ["booking", user.id, "ticket", id],
    queryFn: ({ signal }) =>
      request("/tickets/" + encodeURIComponent(id), { signal }),
  });
  const ticket = query.data?.ticket;
  return (
    <BookingFrame
      title={ticket ? "Your ticket" : "Ticket details"}
      back="/tickets"
      backLabel="Back to my tickets"
      stage={ticket ? "confirmed" : undefined}
    >
      {query.isPending && <Loading>Loading ticket…</Loading>}
      {query.isError && (
        <Failure
          error={query.error}
          retry={
            [400, 404].includes(query.error.status)
              ? undefined
              : () => query.refetch()
          }
        />
      )}
      {ticket && (
        <div className="qt-ticket-detail">
          <div>
            <BookingEvent event={ticket.event} />
            <div className="booking-card qt-ticket-detail-info">
              <p className="qt-ticket-signature">
                <img
                  alt=""
                  src="/workspace-ticket.svg"
                  width="36"
                  height="36"
                />
                {PRODUCT_NAME}
              </p>
              <h2>Seat {ticket.seat.label}</h2>
              <p>
                Section {ticket.seat.section.toUpperCase()} ·{" "}
                {formatPrice(ticket.seat.price, ticket.order.currency)}
              </p>
              <p className="qt-order-reference">
                Ticket reference <strong>{ticket.id}</strong>
              </p>
              <div className="actions">
                <Button to={"/events/" + ticket.event.id} variant="secondary">
                  Event details
                </Button>
                <Button to={"/checkout/" + ticket.order.id} variant="plain">
                  View confirmed order
                </Button>
              </div>
            </div>
          </div>
          <section className="booking-card qt-ticket-entry">
            <h2>{ticketStatus(ticket)}</h2>
            {ticket.status === "valid" && (
              <TicketQr key={ticket.qrPayload} payload={ticket.qrPayload} />
            )}
            {ticket.status === "used" && ticket.scannedAt && (
              <p>
                Checked in{" "}
                <time dateTime={ticket.scannedAt}>
                  {formatDate(ticket.scannedAt, ticket.event.timeZone)}
                </time>
              </p>
            )}
            {hasPassed(ticket.event) && (
              <p className="support">This is a past event.</p>
            )}
            <TicketDownload id={ticket.id} />
          </section>
        </div>
      )}
    </BookingFrame>
  );
}

export function TicketsPage() {
  const { id } = useParams();
  return (
    <AttendeeOnly>
      {id ? <TicketDetails key={id} id={id} /> : <TicketList />}
    </AttendeeOnly>
  );
}
