import { useLayoutEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  LayoutGrid,
  MapPin,
  Search,
  X,
} from "lucide-react";
import {
  categories,
  eventCategory,
  layoutCategories,
} from "../../../../shared/event-categories.js";
import { api } from "../../lib/api.js";
import { Button, Container, Heading } from "../../design/components.jsx";
import { Empty, Failure, Pagination } from "../../ui.jsx";
import { EventPhoto } from "./EventPhoto.jsx";
import { HeroParticles } from "./HeroParticles.jsx";
import {
  DiscoverySidebar,
  MobileFilters,
  discoveryQuery,
  filterChips,
  patchFilters,
} from "./DiscoveryFilters.jsx";
import {
  EventCarousel,
  EventGrid,
  LoadingEvents,
  categoryIcons,
} from "./EventCards.jsx";
import { useDebouncedChange } from "./useDebouncedChange.js";
import { useRecentlyViewed } from "./recently-viewed.js";
import { pageNumber } from "./presentation.js";
import "./discovery.css";
import "./marketplace.css";

function SearchForm({ query = "", update, focusKey }) {
  const input = useRef(null);
  const navigate = useNavigate();
  const change = useDebouncedChange((value) => {
    const q = value.trim();
    if (update) update({ q }, { replace: true });
    else navigate(q ? "/events?" + new URLSearchParams({ q }) : "/events");
  }, query);
  useLayoutEffect(() => {
    if (input.current.value.trim() !== query) input.current.value = query;
  }, [query]);
  useLayoutEffect(() => {
    if (focusKey) input.current?.focus();
  }, [focusKey]);
  return (
    <form
      className="qt-search-form"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        change(input.current.value, true);
      }}
    >
      <label className="sr-only" htmlFor="event-search">
        Search events
      </label>
      <div className="qt-search-input">
        <Search size={19} aria-hidden="true" />
        <input
          ref={input}
          id="event-search"
          type="search"
          maxLength={100}
          defaultValue={query}
          placeholder={update ? "Name, venue or city" : "Find an event"}
          onChange={update ? (event) => change(event.target.value) : undefined}
        />
      </div>
      <Button
        type="submit"
        aria-label="Search events"
        variant={update ? "primary" : "plain"}
      >
        {update ? "Search" : <ArrowRight size={17} aria-hidden="true" />}
      </Button>
    </form>
  );
}

const shortcuts = [
  ["music", "Concerts"],
  ["movies", "Cinema"],
  ["theatre", "Theatre"],
  ["comedy", "Comedy"],
  ["sports", "Sports"],
  ["festivals", "Festivals"],
  ["travel", "Travel"],
];
function CategoryLinks() {
  return (
    <nav aria-label="Event categories" className="qt-category-grid">
      <Link to="/events" className="qt-category-all">
        <LayoutGrid size={20} />
        <strong>All events</strong>
      </Link>
      {shortcuts.map(([category, label]) => {
        const Icon = categoryIcons[category];
        return (
          <Link key={category} to={"/events?category=" + category}>
            <span className="qt-category-icon">
              <Icon size={22} strokeWidth={1.6} aria-hidden="true" />
            </span>
            <strong>{label}</strong>
          </Link>
        );
      })}
    </nav>
  );
}

const browse = (label, to = "/events") => (
  <Button to={to} variant="plain" className="qt-section-link">
    {label}
    <ArrowRight size={17} aria-hidden="true" />
  </Button>
);

async function previewEvents(signal) {
  const [upcoming, featured] = await Promise.all([
    api("/events?upcoming=true&limit=5", { signal }),
    api("/events?upcoming=true&featured=true&limit=4", { signal }),
  ]);
  return {
    upcoming: upcoming.events,
    featured: featured.events.filter((event) => event.featured === true),
  };
}

function HeroPhoto({ event }) {
  const scene = (
    <img
      src="/images/concert-hero.webp"
      srcSet="/images/concert-hero-600.webp 600w, /images/concert-hero.webp 1260w"
      sizes="(min-width: 48rem) 44vw, 94vw"
      alt=""
      width="1260"
      height="840"
      fetchPriority="high"
    />
  );
  const date =
    event &&
    new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: event.timeZone,
      timeZoneName: "short",
    }).format(new Date(event.startsAt));
  const featured = event && (
    <>
      <span>{categories[eventCategory(event)]} · Featured</span>
      <strong>{event.title}</strong>
      <small>
        {date}
        {event.city && " · " + event.city}
      </small>
      <ArrowRight size={19} aria-hidden="true" />
    </>
  );
  return (
    <div className="qt-hero-art">
      {event ? (
        <div className="qt-hero-feature">
          <EventPhoto
            photo={event.cover}
            sizes="(min-width: 48rem) 44vw, 94vw"
            priority
            fallback={scene}
          >
            <Link to={"/events/" + event.id} className="qt-feature-caption">
              {featured}
            </Link>
          </EventPhoto>
        </div>
      ) : (
        scene
      )}
    </div>
  );
}

export function Home() {
  const query = useQuery({
    queryKey: ["events", "upcoming"],
    queryFn: ({ signal }) => previewEvents(signal),
  });
  const featured = query.data?.featured ?? [];
  const upcoming = (query.data?.upcoming ?? [])
    .filter(({ id }) => !featured.some((event) => event.id === id))
    .slice(0, 4);
  const collection = useQuery({
    queryKey: ["events", "home-music"],
    enabled: query.isSuccess && Boolean(query.data?.upcoming.length),
    retry: false,
    queryFn: ({ signal }) =>
      api("/events?upcoming=true&category=music&limit=6", { signal }),
  });
  const music = (collection.data?.events ?? [])
    .filter(
      ({ id }) => ![...featured, ...upcoming].some((event) => event.id === id),
    )
    .slice(0, 4);
  const recent = useRecentlyViewed().data ?? [];
  return (
    <main id="main-content" className="qt-home" tabIndex={-1}>
      <Container>
        <section className="qt-hero" aria-labelledby="home-heading">
          <HeroParticles />
          <div className="qt-hero-copy">
            <h1 id="home-heading">
              Experiences worth <em>showing up for.</em>
            </h1>
            <p className="qt-hero-description">
              Discover. Reserve. Experience.
            </p>
            <div className="qt-hero-actions">
              <Button to="/events">
                Explore events <ArrowRight size={18} />
              </Button>
              <SearchForm />
            </div>
          </div>
          <HeroPhoto event={featured.find((event) => event.cover?.url)} />
          <div className="qt-home-categories">
            <h2>Discover events</h2>
            <CategoryLinks />
          </div>
        </section>
        {featured.length > 0 && (
          <section
            className="qt-home-section qt-featured-section"
            aria-label={
              featured.length === 1 ? "Featured event" : "Featured events"
            }
          >
            <Heading
              level={2}
              action={browse("View featured", "/events?featured=true")}
            >
              Featured experiences
            </Heading>
            <EventCarousel events={featured} label="Featured experiences" />
          </section>
        )}
        {(query.isPending ||
          query.isError ||
          upcoming.length > 0 ||
          featured.length === 0) && (
          <section
            className="qt-home-section"
            aria-labelledby="upcoming-heading"
          >
            <Heading
              level={2}
              id="upcoming-heading"
              action={browse("View all events")}
            >
              Upcoming events
            </Heading>
            {query.isPending && <LoadingEvents />}
            {query.isError && (
              <Failure error={query.error} retry={() => query.refetch()} />
            )}
            {query.isSuccess &&
              (upcoming.length ? (
                <EventCarousel events={upcoming} label="Upcoming events" />
              ) : (
                <Empty title="No upcoming events">
                  Check back as organizers publish their schedules.
                </Empty>
              ))}
          </section>
        )}
        {music.length > 0 && (
          <section className="qt-home-section" aria-labelledby="music-heading">
            <Heading
              level={2}
              id="music-heading"
              action={browse("Explore music", "/events?category=music")}
            >
              Live music
            </Heading>
            <EventCarousel events={music} label="Live music" />
          </section>
        )}
        {recent.length > 0 && (
          <section className="qt-home-section" aria-labelledby="recent-heading">
            <Heading level={2} id="recent-heading">
              Recently viewed
            </Heading>
            <EventCarousel events={recent} label="Recently viewed events" />
          </section>
        )}
      </Container>
    </main>
  );
}

function FilterShortcuts({ params, update }) {
  return (
    <div
      className="qt-quick-categories"
      role="group"
      aria-label="Quick categories"
    >
      {[["", "All"], ...shortcuts].map(([value, label]) => {
        const Icon = categoryIcons[value] ?? LayoutGrid;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={(params.get("category") ?? "") === value}
            onClick={() => update({ category: value })}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
          </button>
        );
      })}
    </div>
  );
}

function jumpToFilter(label) {
  const section = document.getElementById("discovery-filter-" + label);
  if (section) {
    section.open = true;
    section.querySelector("summary")?.focus();
  }
}

const sorts = {
  date: "Event date",
  recent: "Recently added",
  price: "Lowest price",
};
function Sort({ params, update }) {
  return (
    <label className="qt-list-sort">
      <span>Sort by</span>
      <select
        value={params.get("sort") ?? "date"}
        onChange={(event) =>
          update({
            sort: event.target.value === "date" ? "" : event.target.value,
          })
        }
      >
        {Object.entries(sorts).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Events() {
  const [current, setParams] = useSearchParams();
  const { hash, key } = useLocation();
  const params = new URLSearchParams(current);
  const page = pageNumber(params);
  const q = (params.get("q") ?? "").trim().slice(0, 100);
  const legacy = params.get("type");
  if (!params.has("category") && Object.hasOwn(layoutCategories, legacy))
    params.set("category", layoutCategories[legacy]);
  params.delete("type");
  if (q) params.set("q", q);
  else params.delete("q");

  const latest = useRef(params);
  useLayoutEffect(() => {
    latest.current = params;
  });
  function apply(next, options) {
    if (next.toString() === latest.current.toString()) return;
    latest.current = next;
    setParams(next, options);
  }
  function update(changes, options) {
    const next = patchFilters(latest.current, changes);
    apply(next, options);
  }

  const chips = filterChips(params);
  const filtered = Boolean(q || chips.length);
  const request = discoveryQuery(params, page);
  const query = useQuery({
    queryKey: ["events", request],
    queryFn: ({ signal }) => api("/events?" + request, { signal }),
  });
  const events = query.data?.events ?? [];
  const hasNext = Boolean(query.data?.hasNext);
  const count =
    page === 1 && !hasNext
      ? events.length + (events.length === 1 ? " event" : " events")
      : events.length +
        (events.length === 1 ? " event" : " events") +
        " on this page";

  return (
    <main
      id="main-content"
      className="qt-discovery qt-marketplace"
      tabIndex={-1}
    >
      <Container>
        <header className="qt-market-heading">
          <div>
            <Heading>
              {q ? "Search results" : "Find experiences around you"}
            </Heading>
            {!q && <p>Concerts, cinema, theatre and more.</p>}
          </div>
          <div className="qt-market-scene" aria-hidden="true" />
        </header>
        <div className="qt-market-layout">
          <DiscoverySidebar
            params={params}
            update={update}
            errors={query.error?.fields}
          />
          <section
            className="qt-discovery-results"
            aria-label="Published events"
          >
            <div className="qt-result-tools">
              <SearchForm
                query={q}
                update={update}
                focusKey={hash === "#event-search" ? key : undefined}
              />
              <div className="qt-result-controls">
                <button
                  type="button"
                  className="qt-filter-jump"
                  onClick={() => jumpToFilter("location")}
                >
                  <MapPin size={16} />
                  {params.get("city") || "Location"}
                </button>
                <button
                  type="button"
                  className="qt-filter-jump"
                  onClick={() => jumpToFilter("date")}
                >
                  <CalendarDays size={16} />
                  Date
                </button>
                <MobileFilters params={params} apply={apply} />
                <Sort params={params} update={update} />
              </div>
            </div>
            <FilterShortcuts params={params} update={update} />
            {chips.length > 0 && (
              <ul className="qt-active-filters" aria-label="Active filters">
                {chips.map(({ label, clear }) => (
                  <li key={Object.keys(clear)[0]}>
                    <button
                      type="button"
                      aria-label={"Remove " + label}
                      onClick={() => update(clear)}
                    >
                      {label}
                      <X size={14} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {query.isPending && <LoadingEvents />}
            {query.isError && (
              <Failure error={query.error} retry={() => query.refetch()} />
            )}
            {query.isSuccess && (
              <>
                <p className="qt-results-count" role="status">
                  {count}
                  {q && (
                    <>
                      {" "}
                      for <strong>“{q}”</strong>
                    </>
                  )}
                </p>
                {params.get("sort") === "price" && (
                  <p className="qt-price-sort-note">
                    Prices shown in {params.get("currency") || "INR"}.
                  </p>
                )}
                {events.length > 0 ? (
                  <EventGrid events={events} />
                ) : (
                  <Empty
                    title={
                      filtered
                        ? "No matching events"
                        : page === 1
                          ? "No published events"
                          : "No events on this page"
                    }
                  >
                    {filtered ? (
                      <Link to="/events">Clear filters</Link>
                    ) : (
                      "Check back when organizers publish their events."
                    )}
                  </Empty>
                )}
                <Pagination
                  page={page}
                  hasNext={hasNext}
                  path="/events"
                  params={params}
                />
              </>
            )}
          </section>
        </div>
      </Container>
    </main>
  );
}
