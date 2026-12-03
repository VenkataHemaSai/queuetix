import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { ArrowUpRight, Bookmark, Menu, Search, X } from "lucide-react";
import { PRODUCT_NAME } from "../product.js";
import { useSession } from "../features/auth/session.jsx";
import { Button, Container, IconButton } from "./components.jsx";
import ManagementShell from "./ManagementShell.jsx";
const AccountMenu = lazy(() => import("./AccountMenu.jsx"));

function Brand() {
  return (
    <Link className="qt-brand" to="/">
      <img src="/workspace-ticket.svg" alt="" width="36" height="36" />
      <span>{PRODUCT_NAME}</span>
    </Link>
  );
}
function Header({ pathname }) {
  const { status, user, signOut } = useSession();
  const [open, setOpen] = useState(false);
  const header = useRef(null),
    toggle = useRef(null);
  const close = () => setOpen(false);
  useEffect(() => {
    if (!open) return;
    function outside(event) {
      if (
        !header.current?.contains(event.target) &&
        !(event.target instanceof Element && event.target.closest(".qt-flyout"))
      )
        setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const signedIn = status === "signed-in";
  return (
    <header
      className="qt-header"
      ref={header}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open && !event.defaultPrevented) {
          close();
          toggle.current?.focus();
        }
      }}
    >
      <Container className="qt-header-inner">
        <Brand />
        <IconButton
          ref={toggle}
          label={open ? "Close menu" : "Open menu"}
          className="qt-mobile-toggle"
          aria-expanded={open}
          aria-controls="primary-nav"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </IconButton>
        <nav
          className={"qt-nav " + (open ? "qt-nav-open" : "")}
          id="primary-nav"
          aria-label="Main navigation"
        >
          <div className="qt-nav-links">
            <NavLink to="/events" onClick={close}>
              Discover events
            </NavLink>
            <NavLink to="/saved" onClick={close}>
              <Bookmark size={16} aria-hidden="true" /> Favourites
            </NavLink>
            {signedIn && user.role === "attendee" && (
              <NavLink to="/tickets" onClick={close}>
                My tickets
              </NavLink>
            )}
            {signedIn && !user.isGuest && user.role === "organizer" && (
              <NavLink to="/organizer/events" onClick={close}>
                Manage events
              </NavLink>
            )}
            {signedIn && !user.isGuest && user.role === "admin" && (
              <NavLink to="/admin" onClick={close}>
                Administration
              </NavLink>
            )}
            {signedIn &&
              !user.isGuest &&
              ["organizer", "admin"].includes(user.role) && (
                <NavLink to="/operations/events" onClick={close}>
                  Operations
                </NavLink>
              )}
            {signedIn && !user.isGuest && user.role === "staff" && (
              <NavLink to="/staff/scanner" onClick={close}>
                Staff scanner
              </NavLink>
            )}
          </div>
          <div className="qt-nav-actions">
            {pathname !== "/events" && (
              <Link
                className="qt-nav-search"
                to="/events#event-search"
                aria-label="Search events"
                onClick={close}
              >
                <Search size={19} aria-hidden="true" />
                <span>Search events, venues or cities</span>
              </Link>
            )}
            {signedIn ? (
              <Suspense
                fallback={
                  <Button to="/account" variant="secondary" onClick={close}>
                    Account
                  </Button>
                }
              >
                <AccountMenu user={user} signOut={signOut} close={close} />
              </Suspense>
            ) : (
              status !== "loading" && (
                <Button
                  to={status === "error" ? "/account" : "/login"}
                  onClick={close}
                >
                  {status === "error" ? "Account" : "Sign in"}
                </Button>
              )
            )}
          </div>
        </nav>
      </Container>
    </header>
  );
}
function Footer() {
  const { user, status } = useSession();
  const attendee = status === "signed-in" && user.role === "attendee";
  return (
    <footer className="qt-footer">
      <Container>
        <div className="qt-footer-main">
          <div>
            <Brand />
            <p>Find your next event and book your seat.</p>
          </div>
          <nav aria-label="Footer navigation">
            <div>
              <p className="qt-footer-label">Explore</p>
              <Link to="/events">Discover events</Link>
              <Link to="/saved">Favourites</Link>
              {attendee && <Link to="/tickets">My tickets</Link>}
            </div>
            <div>
              <p className="qt-footer-label">Project</p>
              <Link to="/smoke">Service status</Link>
              <a href="https://github.com/VenkataHemaSai/queuetix">
                GitHub <ArrowUpRight size={15} aria-hidden="true" />
              </a>
            </div>
          </nav>
        </div>
      </Container>
    </footer>
  );
}
function BookingHeader() {
  const { user } = useSession();
  return (
    <header className="qt-header">
      <Container className="qt-header-inner qt-booking-header">
        <Brand />
        <nav className="qt-nav-links" aria-label="Booking navigation">
          {user?.role === "attendee" && (
            <NavLink to="/tickets">My tickets</NavLink>
          )}
          <NavLink to="/account">Account</NavLink>
        </nav>
      </Container>
    </header>
  );
}
export function AppLayout({ pathname, kind, children }) {
  return (
    <div className="qt-layout" data-layout={kind}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      {kind === "management" ? (
        <ManagementShell pathname={pathname}>{children}</ManagementShell>
      ) : (
        <>
          {kind === "booking" ? (
            <BookingHeader />
          ) : (
            <Header key={pathname} pathname={pathname} />
          )}
          <div className="qt-layout-content">{children}</div>
          {kind !== "booking" && <Footer />}
        </>
      )}
    </div>
  );
}
