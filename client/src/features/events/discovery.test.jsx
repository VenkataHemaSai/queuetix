// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { App } from "../../App.jsx";
import "./Discovery.jsx";
import { api } from "../../lib/api.js";
import { SessionProvider } from "../auth/session.jsx";
vi.mock("../../lib/api.js", async (original) => ({
  ...(await original()),
  api: vi.fn(),
}));
const cinema = {
  id: "cinema",
  title: "Open Air Film",
  type: "cinema",
  venue: "River Cinema",
  startsAt: "2099-11-24T18:00:00.000Z",
  timeZone: "UTC",
  tierPrices: { standard: 19999 },
  currency: "INR",
  status: "on_sale",
};
const concert = {
  ...cinema,
  id: "concert",
  title: "City Strings",
  type: "concert",
  venue: "Music Hall",
  status: "scheduled",
  isDemo: true,
};
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.resetAllMocks();
});
function show(
  path = "/",
  role,
  events = { events: [cinema, concert], hasNext: false },
) {
  if (role)
    sessionStorage.setItem(
      "queuetix.session",
      JSON.stringify({
        token: "fixture",
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      }),
    );
  const queries = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  api.mockImplementation(async (route, options) =>
    route === "/me"
      ? { user: { id: role, name: "Fixture Person", role, isGuest: false } }
      : typeof events === "function"
        ? events(route, options)
        : events,
  );
  render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={queries}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}
test("homepage links API events to their existing detail routes and displays real price and status", async () => {
  show();
  await screen.findByRole("heading", { name: /Experiences worth/ });
  expect(
    (await screen.findByRole("link", { name: "Open Air Film" })).getAttribute(
      "href",
    ),
  ).toBe("/events/cinema");
  expect(screen.getByRole("heading", { name: "Upcoming events" })).toBeTruthy();
  expect(screen.getByText("Demo event")).toBeTruthy();
  expect(screen.getByText("On sale")).toBeTruthy();
});
test("homepage loading gives way to a true empty state", async () => {
  let complete;
  const request = new Promise((resolve) => {
    complete = resolve;
  });
  show("/", undefined, request);
  await screen.findByRole("heading", { name: /Experiences worth/ });
  expect(screen.getByRole("status").textContent).toMatch(/loading/i);
  complete({ events: [], hasNext: false });
  await screen.findByRole("heading", { name: "No upcoming events" });
});
test("homepage requests upcoming listings without scanning archived pages", async () => {
  show("/", undefined, (route) => {
    const query = new URL(route, "https://example.test").searchParams;
    expect(query.get("upcoming")).toBe("true");
    return { events: query.get("featured") ? [] : [concert], hasNext: false };
  });
  await screen.findByRole("heading", { name: "City Strings" });
  expect(screen.queryByRole("heading", { name: "Open Air Film" })).toBeNull();
  expect(screen.queryByLabelText("Featured event")).toBeNull();
});
test("search submits a URL-backed query and categories filter the published API records", async () => {
  show("/", undefined, (route) => {
    const query = new URL(route, "https://example.test").searchParams;
    const events = query.has("featured")
      ? []
      : [cinema, concert].filter(
          (event) =>
            (!query.get("q") || event.venue === query.get("q")) &&
            (!query.get("category") ||
              query.get("category") ===
                (event.type === "cinema" ? "movies" : "music")),
        );
    return { events, hasNext: false };
  });
  await screen.findByRole("heading", { name: /Experiences worth/ });
  fireEvent.change(screen.getByRole("searchbox", { name: "Search events" }), {
    target: { value: "Music Hall" },
  });
  fireEvent.submit(screen.getByRole("search"));
  await screen.findByRole("heading", { name: "Search results" });
  await screen.findByRole("link", { name: "City Strings" });
  expect(api).toHaveBeenCalledWith(
    "/events?page=1&q=Music+Hall",
    expect.anything(),
  );
  expect(screen.queryByRole("link", { name: "Open Air Film" })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "Movies", exact: true }));
  await screen.findByRole("heading", { name: "No matching events" });
  expect(api).toHaveBeenCalledWith(
    "/events?page=1&q=Music+Hall&category=movies",
    expect.anything(),
  );
  fireEvent.click(screen.getByRole("link", { name: "Clear filters" }));
  fireEvent.click(screen.getByRole("radio", { name: "Movies", exact: true }));
  await screen.findByRole("link", { name: "Open Air Film" });
  expect(screen.queryByRole("link", { name: "City Strings" })).toBeNull();
});
test("only an explicitly featured event receives the homepage label", async () => {
  show("/", undefined, (route) => ({
    events: route.includes("featured=true")
      ? [{ ...concert, featured: true }]
      : [cinema, concert],
    hasNext: false,
  }));
  await within(
    await screen.findByRole("region", { name: "Featured event" }),
  ).findByRole("heading", { name: "City Strings" });
  expect(screen.getAllByRole("heading", { name: "City Strings" })).toHaveLength(
    1,
  );
});
test("filter submission preserves the URL and sends date boundaries and minor-unit prices on the next page", async () => {
  show("/events?q=Strings", undefined, { events: [concert], hasNext: true });
  await screen.findByRole("heading", { name: "Search results" });
  fireEvent.change(screen.getByLabelText("City"), {
    target: { value: "Mumbai" },
  });
  fireEvent.click(screen.getByRole("radio", { name: "Custom range" }));
  fireEvent.change(screen.getByLabelText("Through date"), {
    target: { value: "2026-11-24" },
  });
  fireEvent.click(screen.getByText("Price range", { selector: "summary" }));
  fireEvent.click(screen.getByRole("button", { name: "Set exact amounts" }));
  fireEvent.change(screen.getByLabelText("Maximum price"), {
    target: { value: "199.99" },
  });
  await waitFor(() =>
    expect(
      screen.getByRole("link", { name: "Next" }).getAttribute("href"),
    ).toContain("max=199.99"),
  );
  const next = await screen.findByRole("link", { name: "Next" });
  const href = new URL(next.getAttribute("href"), "https://example.test");
  expect(Object.fromEntries(href.searchParams)).toEqual({
    q: "Strings",
    city: "Mumbai",
    date: "custom",
    toDate: "2026-11-24",
    max: "199.99",
    page: "2",
  });
  fireEvent.click(next);
  await screen.findByText("Page 2");
  expect(api).toHaveBeenCalledWith(
    "/events?" +
      new URLSearchParams({
        page: "2",
        q: "Strings",
        city: "Mumbai",
        until: new Date(2026, 10, 25).toISOString(),
        maxPrice: "19999",
      }),
    expect.anything(),
  );
});
test("mobile menu toggles, closes with Escape and restores focus", async () => {
  show();
  const button = screen.getByRole("button", { name: "Open menu" });
  fireEvent.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  fireEvent.keyDown(
    within(
      screen.getByRole("navigation", { name: "Main navigation" }),
    ).getByRole("link", { name: "Discover events" }),
    { key: "Escape" },
  );
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(button);
});
test.each([
  ["attendee", "My tickets"],
  ["organizer", "Manage events"],
  ["admin", "Operations"],
  ["staff", "Staff scanner"],
])("%s role receives the appropriate navigation", async (role, name) => {
  show("/", role);
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  await within(nav).findByRole("link", { name });
  expect(
    within(nav).queryByRole("link", {
      name: role === "staff" ? "Operations" : "Staff scanner",
    }),
  ).toBeNull();
  const account = await within(nav).findByRole("button", {
    name: "Account menu",
  });
  fireEvent.keyDown(account, { key: "ArrowDown" });
  expect(
    await screen.findByRole("menuitem", { name: "Account settings" }),
  ).toBeTruthy();
});
test("search entry focuses the listing search and leaves the login destination available", async () => {
  show();
  fireEvent.click(
    screen.getByRole("link", { name: "Search events", exact: true }),
  );
  const search = await screen.findByRole("searchbox", {
    name: "Search events",
  });
  expect(document.activeElement).toBe(search);
  expect(
    screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
  ).toBe("/login");
});
test("saved buttons update across reloads and favouriting does not navigate away from discovery", async () => {
  let saved = false;
  show("/events", "attendee", (route, options) => {
    if (route === "/me/favourites/cinema") {
      saved = options.method === "PUT";
      return { saved };
    }
    if (route.startsWith("/me/favourites/status"))
      return { savedIds: saved ? ["cinema"] : [] };
    if (route.startsWith("/me/favourites?"))
      return { events: saved ? [cinema] : [], hasNext: false };
    return { events: [cinema], hasNext: false };
  });
  const button = await screen.findByRole("button", {
    name: "Save Open Air Film",
  });
  await waitFor(() => expect(button.disabled).toBe(false));
  fireEvent.click(button);
  await waitFor(() => expect(button.getAttribute("aria-pressed")).toBe("true"));
  fireEvent.keyDown(screen.getByRole("button", { name: "Account menu" }), {
    key: "ArrowDown",
  });
  fireEvent.click(
    await screen.findByRole("menuitem", { name: "Saved events" }),
  );
  await screen.findByRole("heading", { name: "Saved events" });
  const remove = await screen.findByRole("button", {
    name: "Save Open Air Film",
  });
  expect(remove.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(remove);
  await screen.findByRole("heading", { name: "No saved events yet" });
});

test("event cover load errors show the category fallback", async () => {
  const cover = {
    url: "https://res.cloudinary.com/test/image/upload/v1/queuetix/events/id/mock.jpg",
    width: 1200,
    height: 600,
    alt: "A front row",
  };
  show("/events", undefined, {
    events: [{ ...cinema, cover }],
    hasNext: false,
  });
  const photo = await screen.findByRole("img", { name: cover.alt });
  expect(photo.srcset).toContain("f_auto,q_auto,c_limit,w_320");
  fireEvent.error(photo);
  expect(screen.queryByRole("img", { name: cover.alt })).toBeNull();
  expect(
    screen.getByText("Movies", { selector: ".qt-art-caption" }),
  ).toBeTruthy();
});

test("a slow superseded search is cancelled and cannot replace newer results", async () => {
  let reply, aborted;
  show("/events", undefined, (route, options) => {
    if (route.includes("q=slow")) {
      aborted = options.signal;
      return new Promise((resolve) => {
        reply = resolve;
      });
    }
    return {
      events: route.includes("q=quick") ? [concert] : [],
      hasNext: false,
    };
  });
  const search = await screen.findByRole("searchbox", {
    name: "Search events",
  });
  fireEvent.change(search, { target: { value: "slow" } });
  await waitFor(() => expect(reply).toBeTypeOf("function"));
  fireEvent.change(search, { target: { value: "quick" } });
  await screen.findByRole("heading", { name: "City Strings" });
  expect(aborted.aborted).toBe(true);
  await act(async () => reply({ events: [cinema], hasNext: false }));
  expect(screen.queryByRole("heading", { name: "Open Air Film" })).toBeNull();
  expect(search.value).toBe("quick");
});

test("sorting and removal chips reset the page and preserve other filters", async () => {
  show("/events?page=3&category=sports&city=Pune&featured=true", undefined, {
    events: [],
    hasNext: false,
  });
  await screen.findByRole("heading", { name: "No matching events" });
  fireEvent.change(screen.getByLabelText("Sort by"), {
    target: { value: "price" },
  });
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      "/events?page=1&category=sports&city=Pune&sort=price&featured=true",
      expect.anything(),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Remove Pune" }));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      "/events?page=1&category=sports&sort=price&featured=true",
      expect.anything(),
    ),
  );
});

test("mobile filters apply a draft once and Escape discards unsaved changes", async () => {
  const showModal = vi.fn(function () {
    this.open = true;
  });
  const close = vi.fn(function () {
    this.open = false;
  });
  const original = Object.getOwnPropertyDescriptors(
    HTMLDialogElement.prototype,
  );
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { value: showModal, configurable: true },
    close: { value: close, configurable: true },
  });
  try {
    show("/events", undefined, { events: [cinema], hasNext: false });
    const trigger = await screen.findByRole("button", { name: "Filters" });
    fireEvent.click(trigger);
    const sheet = within(screen.getByRole("dialog", { name: "Filters" }));
    fireEvent.click(sheet.getByRole("radio", { name: "Theatre" }));
    expect(
      api.mock.calls.some(([path]) => path.includes("category=theatre")),
    ).toBe(false);
    fireEvent.click(sheet.getByRole("button", { name: "Show results" }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        "/events?page=1&category=theatre",
        expect.anything(),
      ),
    );
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Filters" });
    fireEvent.click(within(dialog).getByRole("radio", { name: "Sports" }));
    fireEvent(dialog, new Event("cancel", { bubbles: true, cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      api.mock.calls.some(([path]) => path.includes("category=sports")),
    ).toBe(false);
  } finally {
    for (const name of ["showModal", "close"]) {
      if (original[name])
        Object.defineProperty(
          HTMLDialogElement.prototype,
          name,
          original[name],
        );
      else delete HTMLDialogElement.prototype[name];
    }
  }
});

const cover = {
  id: "cover",
  url: "https://res.cloudinary.com/test/image/upload/v1/queuetix/events/id/cover.webp",
  width: 1200,
  height: 750,
  alt: "The stage at dusk",
};
const gallery = {
  ...cover,
  id: "gallery",
  alt: "The audience",
  url: cover.url.replace("cover", "gallery"),
};
const showEvent = (status, role, serverTime = "2099-11-23T18:00:00Z") => {
  show("/events/cinema", role, {
    serverTime,
    event: {
      ...cinema,
      cover,
      gallery: [gallery],
      status,
      saleStartsAt: "2099-11-22T18:00:00Z",
      lobbyOpensAt: "2099-11-22T17:50:00Z",
      description: "An evening of outdoor cinema.",
    },
  });
};

test.each([
  ["on_sale", undefined, "Join waiting room", "/events/cinema/queue"],
  ["lobby_open", undefined, "View waiting room", "/events/cinema/queue"],
  ["sold_out", "attendee", "View existing booking", "/events/cinema/book"],
])(
  "event detail preserves the %s booking destination",
  async (status, role, label, path) => {
    showEvent(status, role);
    const booking = await screen.findByRole("link", { name: label });
    expect(booking.getAttribute("href")).toBe(path);
    expect(screen.getAllByRole("link", { name: label })).toHaveLength(1);
  },
);

test("an ended sale hides the queue and existing-booking links from a visitor", async () => {
  showEvent("on_sale", undefined, "2099-11-25T18:00:00Z");
  await screen.findByText("New seat holds are closed.");
  expect(
    screen.queryByRole("link", { name: /waiting room|existing booking/i }),
  ).toBeNull();
});

test("gallery supports keyboard browsing and restores the opening button on close", async () => {
  const props = Object.getOwnPropertyDescriptors(HTMLDialogElement.prototype);
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      value() {
        this.open = true;
      },
      configurable: true,
    },
    close: {
      value() {
        this.open = false;
      },
      configurable: true,
    },
  });
  try {
    showEvent("on_sale");
    const opener = await screen.findByRole("button", {
      name: "Open photo: The stage at dusk",
    });
    fireEvent.click(opener);
    const dialog = await screen.findByRole("dialog", { name: "Event photos" });
    expect(within(dialog).getByRole("img", { name: cover.alt })).toBeTruthy();
    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    expect(within(dialog).getByRole("img", { name: gallery.alt })).toBeTruthy();
    expect(within(dialog).getByText("2 of 2 · The audience")).toBeTruthy();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Close photos" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
  } finally {
    for (const name of ["showModal", "close"]) {
      if (props[name])
        Object.defineProperty(HTMLDialogElement.prototype, name, props[name]);
      else delete HTMLDialogElement.prototype[name];
    }
  }
});

test("a shared date shortcut preserves its original dates after the named day passes", async () => {
  show(
    "/events?date=tomorrow&fromDate=2020-01-02&toDate=2020-01-02",
    undefined,
    {
      events: [],
      hasNext: false,
    },
  );
  await screen.findByRole("heading", { name: "No matching events" });
  expect(
    screen.getByRole("button", {
      name: "Remove From 2020-01-02 · Through 2020-01-02",
    }),
  ).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Custom range" }).checked).toBe(
    true,
  );
  expect(api).toHaveBeenCalledWith(
    "/events?" +
      new URLSearchParams({
        page: "1",
        from: new Date(2020, 0, 2).toISOString(),
        until: new Date(2020, 0, 3).toISOString(),
      }),
    expect.anything(),
  );
});

test("a failed featured cover removes its caption from the decorative hero fallback", async () => {
  const featured = {
    ...concert,
    featured: true,
    cover: {
      url: "https://res.cloudinary.com/fixture/image/upload/v1/queuetix/events/concert/cover.webp",
      alt: "Stage lights",
      width: 750,
      height: 315,
    },
  };
  show("/", undefined, (route) => ({
    events: route.includes("featured=true") ? [featured] : [cinema],
    hasNext: false,
  }));
  const hero = within(
    await screen.findByRole("region", { name: /Experiences worth/ }),
  );
  expect(
    (
      await hero.findByRole("link", { name: /Featured.*City Strings/ })
    ).getAttribute("href"),
  ).toBe("/events/concert");
  fireEvent.error(hero.getByRole("img", { name: "Stage lights" }));
  expect(hero.queryByRole("link", { name: /City Strings/ })).toBeNull();
  expect(screen.getByRole("heading", { name: "City Strings" })).toBeTruthy();
});

test("quick categories retain search and city and reset pagination", async () => {
  show("/events?page=2&q=Music&city=Pune");
  const group = within(
    await screen.findByRole("group", { name: "Quick categories" }),
  );
  fireEvent.click(group.getByRole("button", { name: "Concerts" }));
  await waitFor(() =>
    expect(
      api.mock.calls.some(([path]) => {
        const url = new URL(path, "https://example.test");
        return (
          url.pathname === "/events" &&
          ["1", "Music", "Pune", "music"].every(
            (v, i) =>
              url.searchParams.get(["page", "q", "city", "category"][i]) === v,
          )
        );
      }),
    ).toBe(true),
  );
  expect(
    group
      .getByRole("button", { name: "Concerts" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
});
