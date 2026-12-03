import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Armchair,
  CircleGauge,
  Hand,
  List,
  Maximize,
  Minus,
  Plus,
} from "lucide-react";
import { Button, IconButton } from "../../design/components.jsx";
import { layoutSeats, tierNames } from "../../../../shared/seat-layout.js";
import { formatPrice } from "./presentation.js";

const cell = 36;

const stateText = {
  selected: "Selected",
  mine: "Held for you",
  held: "Held by another attendee",
  sold: "Sold",
  available: "Available",
  unavailable: "Unavailable",
};
const directions = {
  ArrowLeft: ["col", -1],
  ArrowRight: ["col", 1],
  ArrowUp: ["row", -1],
  ArrowDown: ["row", 1],
};

function focusNextSeat(event) {
  const direction = directions[event.key];
  if (!direction) return;
  event.preventDefault();
  const [axis, sign] = direction;
  const cross = axis === "row" ? "col" : "row";
  const seat = event.currentTarget;
  const axisDistance = (candidate) =>
    sign * (candidate.dataset[axis] - seat.dataset[axis]);
  const crossDistance = (candidate) =>
    Math.abs(candidate.dataset[cross] - seat.dataset[cross]);
  const options = [
    ...seat.ownerSVGElement.querySelectorAll("[data-seat-index][role=button]"),
  ]
    .filter((candidate) => axisDistance(candidate) > 0)
    .sort(
      (a, b) =>
        crossDistance(a) - crossDistance(b) ||
        axisDistance(a) - axisDistance(b),
    );
  options[0]?.focus();
}

function SeatViewport({
  name,
  fit,
  pan,
  booking,
  width,
  height,
  zoom,
  children,
}) {
  const ref = useRef(null);
  const drag = useRef(null);
  const [space, setSpace] = useState(width);
  useLayoutEffect(() => {
    if (!booking || typeof ResizeObserver === "undefined") return;
    const element = ref.current;
    const resize = () => setSpace(element.clientWidth || width);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [booking, width]);
  const scale = fit ? Math.min(space / width, 1) : zoom;
  function start(event) {
    if (!pan || event.button !== 0) return;
    const element = event.currentTarget;
    element.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: element.scrollLeft,
      top: element.scrollTop,
    };
  }
  function move(event) {
    const point = drag.current;
    if (point?.id !== event.pointerId) return;
    event.currentTarget.scrollTo(
      point.left + point.x - event.clientX,
      point.top + point.y - event.clientY,
    );
  }
  return (
    <div
      ref={ref}
      className={
        "map-scroll" +
        (fit && !booking ? " map-fit" : "") +
        (pan ? " qt-pan-mode" : "")
      }
      tabIndex={0}
      role="region"
      aria-label={name + " map"}
      onPointerDown={start}
      onPointerMove={move}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onClickCapture={(event) => {
        if (pan && event.detail > 0) event.stopPropagation();
      }}
    >
      {children(
        booking ? { width: width * scale, height: height * scale } : undefined,
      )}
    </div>
  );
}

export const SeatMap = memo(function SeatMap({
  layout,
  currency,
  seatState,
  onPick,
}) {
  const id = useId();
  const [fit, setFit] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [listView, setListView] = useState(false);
  const [pan, setPan] = useState(false);
  const seats = useMemo(() => layoutSeats(layout), [layout]);
  const booking = Boolean(seatState);
  function step(delta) {
    setFit(false);
    setZoom((value) => Math.min(2, Math.max(0.5, (fit ? 1 : value) + delta)));
  }

  return (
    <div
      className={`seat-map${booking ? " qt-booking-map qt-map-" + layout.type : ""}`}
    >
      {booking && (
        <div className="qt-map-mode" role="group" aria-label="Seating view">
          <Button
            variant="secondary"
            aria-pressed={!listView}
            onClick={() => setListView(false)}
          >
            <Armchair size={16} />
            Map view
          </Button>
          <Button
            variant="secondary"
            aria-pressed={listView}
            onClick={() => setListView(true)}
          >
            <List size={16} />
            List view
          </Button>
        </div>
      )}
      <div className={booking ? "qt-map-room" : undefined}>
        <div className="qt-map-keys">
          {!listView && (
            <div className="map-controls">
              {!booking && (
                <p className="support">
                  Scroll sideways for the full layout or fit it to the panel.
                </p>
              )}
              {booking && (
                <div className="qt-map-zoom" role="group" aria-label="Map zoom">
                  <IconButton
                    label="Zoom out"
                    variant="secondary"
                    disabled={!fit && zoom <= 0.5}
                    onClick={() => step(-0.25)}
                  >
                    <Minus size={18} />
                  </IconButton>
                  <output aria-label="Zoom level">
                    {fit ? "Fit" : Math.round(zoom * 100) + "%"}
                  </output>
                  <IconButton
                    label="Zoom in"
                    variant="secondary"
                    disabled={!fit && zoom >= 2}
                    onClick={() => step(0.25)}
                  >
                    <Plus size={18} />
                  </IconButton>
                </div>
              )}
              <Button
                variant="secondary"
                type="button"
                aria-pressed={fit}
                onClick={() => setFit(!fit)}
              >
                {booking && <Maximize size={16} aria-hidden="true" />}
                Fit to width
              </Button>
              {booking && (
                <Button
                  variant="secondary"
                  aria-pressed={pan}
                  onClick={() => setPan(!pan)}
                >
                  <Hand size={16} aria-hidden="true" /> Pan map
                </Button>
              )}
            </div>
          )}
          {booking && !listView && (
            <p className="support qt-map-hint">
              {pan
                ? "Drag to pan. Turn off pan to select by touch or mouse."
                : "Scroll to explore or select seats from the list below."}
            </p>
          )}
          <div className="qt-map-legends">
            {booking && <h3>Seat guide</h3>}
            <ul className="tier-legend" aria-label="Price tiers">
              {Object.entries(layout.tierPrices).map(([tier, price]) => (
                <li key={tier}>
                  <span
                    className={`tier-key tier-${tier}`}
                    aria-hidden="true"
                  />
                  {tierNames[tier]}{" "}
                  <strong>
                    {price == null
                      ? "Price required"
                      : formatPrice(price, currency)}
                  </strong>
                </li>
              ))}
            </ul>
            {seatState && (
              <ul
                className="tier-legend booking-legend"
                aria-label="Seat status"
              >
                {Object.entries(stateText).map(([state, label]) => (
                  <li key={state}>
                    <span
                      className="tier-key"
                      data-booking-state={state}
                      aria-hidden="true"
                    />
                    {label}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="qt-map-plan">
          <div className="map-stage">
            {booking && layout.type === "bus" && (
              <CircleGauge size={20} aria-hidden="true" />
            )}
            {layout.stage}
          </div>
          {layout.sections.map((section) => {
            const sectionSeats = seats.filter(
              (seat) => seat.section === section.id,
            );
            const width =
              cell * (section.seatsPerRow + section.aisleAfter.length) + 36;
            const svgId = `${id}-${section.id}`;
            return (
              <section
                className="map-section"
                key={section.id}
                aria-labelledby={`${svgId}-name`}
              >
                <h3 id={`${svgId}-name`}>{section.name}</h3>
                {!listView && (
                  <SeatViewport
                    name={section.name}
                    booking={booking}
                    fit={fit}
                    pan={pan}
                    zoom={zoom}
                    width={width}
                    height={section.rows.length * cell + 8}
                  >
                    {(style) => (
                      <svg
                        role={onPick ? "group" : "img"}
                        aria-labelledby={`${svgId}-title`}
                        width={width}
                        height={section.rows.length * cell + 8}
                        style={style}
                        viewBox={`0 0 ${width} ${section.rows.length * cell + 8}`}
                      >
                        <title id={`${svgId}-title`}>
                          {section.name} seat layout
                        </title>
                        {section.rows.map((letter, row) => (
                          <text
                            key={letter}
                            x="4"
                            y={row * cell + 24}
                            className="row-letter"
                          >
                            {letter}
                          </text>
                        ))}
                        {sectionSeats.map(
                          ({ label, row, col, tier, seatIndex, price }) => {
                            const seat = seatState?.[seatIndex];
                            const state = booking
                              ? (seat?.state ?? "unavailable")
                              : undefined;
                            const pickable = onPick && seat?.pickable;
                            const activate = () => onPick(seat.id);
                            return (
                              <g
                                key={seatIndex}
                                data-seat-index={seatIndex}
                                data-row={row}
                                data-col={col}
                                data-booking-state={state}
                                className={
                                  pickable ? "pickable-seat" : undefined
                                }
                                role={pickable ? "button" : undefined}
                                tabIndex={pickable ? 0 : undefined}
                                aria-pressed={
                                  pickable ? state === "selected" : undefined
                                }
                                aria-label={
                                  pickable
                                    ? `Seat ${label}, ${tierNames[tier]}, ${formatPrice(seat.price ?? price, currency)}, ${stateText[state]}`
                                    : undefined
                                }
                                onClick={pickable ? activate : undefined}
                                onKeyDown={
                                  pickable
                                    ? (event) => {
                                        if (
                                          event.key === "Enter" ||
                                          event.key === " "
                                        ) {
                                          event.preventDefault();
                                          activate();
                                        } else {
                                          focusNextSeat(event);
                                        }
                                      }
                                    : undefined
                                }
                                transform={`translate(${28 + col * cell}, ${7 + row * cell})`}
                              >
                                {booking && !pickable && (
                                  <title>
                                    {label} · {stateText[state]}
                                  </title>
                                )}
                                <rect
                                  width="31"
                                  height="26"
                                  rx="4"
                                  className={`seat-cell tier-${tier}`}
                                />
                                {booking && layout.type !== "bus" && (
                                  <path
                                    d="M5 22H26"
                                    className="qt-seat-back"
                                    aria-hidden="true"
                                  />
                                )}
                                <text
                                  x="15.5"
                                  y="13"
                                  dy=".36em"
                                  textAnchor="middle"
                                >
                                  {section.prefix
                                    ? label.slice(section.prefix.length)
                                    : label}
                                </text>
                                {state === "sold" && (
                                  <path
                                    d="M5 22 L26 4"
                                    className="seat-mark"
                                    aria-hidden="true"
                                  />
                                )}
                                {state === "selected" && (
                                  <path
                                    d="m22 20 2 2 4-5"
                                    className="seat-mark"
                                    aria-hidden="true"
                                  />
                                )}
                                {(state === "held" ||
                                  state === "mine" ||
                                  state === "unavailable") && (
                                  <path
                                    d={
                                      state === "held"
                                        ? "M23 21h5"
                                        : state === "mine"
                                          ? "M23 24v-4h4v4z"
                                          : "M4 22h4"
                                    }
                                    className="seat-mark"
                                    aria-hidden="true"
                                  />
                                )}
                              </g>
                            );
                          },
                        )}
                      </svg>
                    )}
                  </SeatViewport>
                )}
                <details
                  className="seat-text"
                  key={String(listView)}
                  open={listView || undefined}
                >
                  <summary>Seat labels and prices by row</summary>
                  <ul>
                    {section.rows.map((letter, row) => {
                      const rowSeats = sectionSeats.filter(
                        (seat) => seat.row === row,
                      );
                      return (
                        <li key={letter}>
                          <strong>
                            Row {letter} · {tierNames[rowSeats[0].tier]} ·{" "}
                            {rowSeats[0].price == null
                              ? "Price required"
                              : formatPrice(rowSeats[0].price, currency)}
                          </strong>
                          <br />
                          {seatState ? (
                            <div className="seat-list-controls">
                              {rowSeats.map(({ label, seatIndex }) => {
                                const seat = seatState[seatIndex];
                                const description = `${label} · ${stateText[seat?.state ?? "unavailable"]}`;
                                return onPick && seat?.pickable ? (
                                  <button
                                    key={label}
                                    type="button"
                                    className="secondary-action"
                                    aria-pressed={seat.state === "selected"}
                                    onClick={() => onPick(seat.id)}
                                  >
                                    {description}
                                  </button>
                                ) : (
                                  <span key={label}>{description}</span>
                                );
                              })}
                            </div>
                          ) : (
                            rowSeats.map(({ label }) => label).join(", ")
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </details>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
});
