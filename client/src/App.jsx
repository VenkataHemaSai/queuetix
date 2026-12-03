import { lazy, Suspense, useEffect } from "react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import { AppLayout } from "./design/AppLayout.jsx";
import { PRODUCT_NAME } from "./product.js";
import { Loading } from "./ui.jsx";

const Events = lazy(() =>
  import("./features/events/Discovery.jsx").then(({ Events }) => ({
    default: Events,
  })),
);
const Home = lazy(() =>
  import("./features/events/Discovery.jsx").then(({ Home }) => ({
    default: Home,
  })),
);
const EventDetail = lazy(() =>
  import("./features/events/EventPages.jsx").then(({ EventDetail }) => ({
    default: EventDetail,
  })),
);
const SavedEvents = lazy(() =>
  import("./features/events/ContentPages.jsx").then(({ SavedEvents }) => ({
    default: SavedEvents,
  })),
);
const OrganizerProfile = lazy(() =>
  import("./features/events/ContentPages.jsx").then(({ OrganizerProfile }) => ({
    default: OrganizerProfile,
  })),
);
const PublicOrganizer = lazy(() =>
  import("./features/events/ContentPages.jsx").then(({ PublicOrganizer }) => ({
    default: PublicOrganizer,
  })),
);
const Login = lazy(() =>
  import("./features/auth/AuthPages.jsx").then(({ Login }) => ({
    default: Login,
  })),
);
const Account = lazy(() =>
  import("./features/auth/AuthPages.jsx").then(({ Account }) => ({
    default: Account,
  })),
);
const OrganizerList = lazy(() =>
  import("./features/events/OrganizerPages.jsx").then(({ OrganizerList }) => ({
    default: OrganizerList,
  })),
);
const OrganizerEvent = lazy(() =>
  import("./features/events/OrganizerPages.jsx").then(({ OrganizerEvent }) => ({
    default: OrganizerEvent,
  })),
);
const Smoke = lazy(() =>
  import("./smoke/SmokePage.jsx").then(({ SmokePage }) => ({
    default: SmokePage,
  })),
);

const BookingPage = lazy(() =>
  import("./features/booking/BookingPage.jsx").then(({ BookingPage }) => ({
    default: BookingPage,
  })),
);
const CheckoutPage = lazy(() =>
  import("./features/booking/CheckoutPage.jsx").then(({ CheckoutPage }) => ({
    default: CheckoutPage,
  })),
);
const WaitingRoom = lazy(() =>
  import("./features/queue/WaitingRoom.jsx").then(({ WaitingRoom }) => ({
    default: WaitingRoom,
  })),
);
const TicketsPage = lazy(() =>
  import("./features/booking/TicketsPage.jsx").then(({ TicketsPage }) => ({
    default: TicketsPage,
  })),
);
const Dashboard = lazy(() =>
  import("./features/operations/Dashboard.jsx").then(({ Dashboard }) => ({
    default: Dashboard,
  })),
);
const Admin = lazy(() =>
  import("./features/operations/Admin.jsx").then(({ Admin }) => ({
    default: Admin,
  })),
);
const SimulationPage = lazy(() =>
  import("./features/operations/Simulation.jsx").then(({ SimulationPage }) => ({
    default: SimulationPage,
  })),
);
const StaffScanner = lazy(() =>
  import("./features/operations/Scanner.jsx").then(({ StaffScanner }) => ({
    default: StaffScanner,
  })),
);
const AdminImages = lazy(() =>
  import("./features/operations/FeaturedToggle.jsx").then(
    ({ AdminImages }) => ({ default: AdminImages }),
  ),
);

export function App() {
  const { pathname } = useLocation();
  const smoke = /^\/smoke\/?$/.test(pathname);
  const kind = /^\/(login|account)(\/|$)/.test(pathname)
    ? "auth"
    : /^\/(admin|organizer|operations|staff)(\/|$)/.test(pathname)
      ? "management"
      : /^\/(checkout|tickets)(\/|$)|^\/events\/[^/]+\/(book|queue)/.test(
            pathname,
          )
        ? "booking"
        : "public";
  useEffect(() => {
    const page = smoke
      ? "Service checks"
      : pathname === "/admin"
        ? "Administration"
        : pathname === "/operations/simulation"
          ? "Demo simulation"
          : pathname.startsWith("/operations/")
            ? "Event operations"
            : pathname === "/staff/scanner"
              ? "Staff scanner"
              : pathname.startsWith("/organizer")
                ? "Manage events"
                : pathname.startsWith("/checkout/")
                  ? "Checkout"
                  : pathname === "/tickets"
                    ? "My tickets"
                    : pathname === "/login"
                      ? "Sign in"
                      : pathname === "/account"
                        ? "Account"
                        : "Events";
    document.title = `${page} | ${PRODUCT_NAME}`;
  }, [pathname, smoke]);
  return (
    <AppLayout pathname={pathname} kind={kind}>
      <Suspense
        fallback={
          <main id="main-content" className="shell product-page">
            <Loading />
          </main>
        }
      >
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/events" element={<Events />} />
          <Route path="/events/:id" element={<EventDetail />} />
          <Route path="/saved" element={<SavedEvents />} />
          <Route path="/organizers/:id" element={<PublicOrganizer />} />
          <Route path="/organizer/profile" element={<OrganizerProfile />} />
          <Route path="/events/:id/book" element={<BookingPage />} />
          <Route path="/events/:id/queue" element={<WaitingRoom />} />
          <Route path="/checkout/:id" element={<CheckoutPage />} />
          <Route path="/tickets" element={<TicketsPage />} />
          <Route path="/tickets/:id" element={<TicketsPage />} />
          <Route path="/staff/scanner" element={<StaffScanner />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/operations/simulation" element={<SimulationPage />} />
          <Route path="/operations/events" element={<Dashboard />} />
          <Route path="/operations/events/:id" element={<Dashboard detail />} />
          <Route
            path="/operations/events/:id/images"
            element={<AdminImages />}
          />
          <Route path="/login" element={<Login />} />
          <Route path="/account" element={<Account />} />
          <Route path="/organizer/events" element={<OrganizerList />} />
          <Route path="/organizer/events/new" element={<OrganizerEvent />} />
          <Route path="/organizer/events/:id" element={<OrganizerEvent />} />
          <Route path="/smoke" element={<Smoke />} />
          <Route
            path="*"
            element={
              <main id="main-content" className="shell product-page">
                <h1>Page unavailable</h1>
                <Link to="/events">Browse events</Link>
              </main>
            }
          />
        </Routes>
      </Suspense>
    </AppLayout>
  );
}
