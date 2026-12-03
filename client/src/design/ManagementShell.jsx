import { lazy, Suspense, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  House,
  Plus,
  ChartNoAxesColumn,
  Compass,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ScanLine,
  ShieldCheck,
  FlaskConical,
  UserRound,
  X,
} from "lucide-react";
import { useSession } from "../features/auth/session.jsx";
import { PRODUCT_NAME } from "../product.js";
import { Breadcrumbs, IconButton } from "./components.jsx";
import { Dialog } from "./overlays.jsx";
import "./management.css";

const AccountMenu = lazy(() => import("./AccountMenu.jsx"));

const destinations = [
  {
    to: "/admin",
    label: "Administration",
    icon: ShieldCheck,
    roles: ["admin"],
  },
  {
    to: "/organizer/events",
    label: "Manage events",
    icon: House,
    roles: ["organizer"],
  },
  {
    to: "/organizer/events/new",
    label: "Create event",
    icon: Plus,
    roles: ["organizer"],
  },
  {
    to: "/operations/events",
    label: "Operations",
    icon: ChartNoAxesColumn,
    roles: ["organizer", "admin"],
  },
  {
    to: "/operations/simulation",
    label: "Demo simulation",
    icon: FlaskConical,
    roles: ["admin"],
  },
  {
    to: "/staff/scanner",
    label: "Staff scanner",
    icon: ScanLine,
    roles: ["staff"],
  },
  {
    to: "/organizer/profile",
    label: "Public profile",
    icon: UserRound,
    roles: ["organizer"],
  },
];

function Brand({ compact = false }) {
  return (
    <Link
      className="workspace-brand"
      to="/"
      aria-label={PRODUCT_NAME + " home"}
    >
      <img src="/workspace-ticket.svg" alt="" width="40" height="32" />
      {!compact && <span>{PRODUCT_NAME}</span>}
    </Link>
  );
}

function WorkspaceNav({ items, close }) {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Workspace navigation" className="workspace-nav">
      {items.map((item) => {
        const { to, label, icon: Icon } = item;
        return (
          <NavLink
            end={pathname === "/organizer/events/new"}
            key={to}
            to={to}
            onClick={close}
            title={label}
            aria-label={label}
          >
            <Icon size={19} aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        );
      })}
      <Link
        to="/events"
        onClick={close}
        className="workspace-discover"
        aria-label="Discover events"
        title="Discover events"
      >
        <Compass size={19} aria-hidden="true" />
        <span>Discover events</span>
      </Link>
    </nav>
  );
}

export default function ManagementShell({ children, pathname }) {
  const { user, signOut } = useSession();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const items = destinations.filter(
    (item) => !user?.isGuest && item.roles.includes(user?.role),
  );
  const section =
    items.find((item) => pathname === item.to) ??
    items.find(
      (item) => pathname === item.to || pathname.startsWith(item.to + "/"),
    );
  const home = items[0];
  const crumbs = [];
  if (home && home !== section) crumbs.push({ label: home.label, to: home.to });
  crumbs.push(
    section ? { label: section.label, to: section.to } : { label: "Workspace" },
  );
  if (section && pathname !== section.to)
    crumbs.push({
      label: pathname.endsWith("/new")
        ? "Create event"
        : pathname.endsWith("/images")
          ? "Event photographs"
          : "Event details",
    });
  const Toggle = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <div
      className="workspace"
      data-collapsed={collapsed}
      data-overview={pathname === "/organizer/events"}
    >
      <header className="workspace-bar">
        <IconButton
          className="workspace-mobile"
          label="Open workspace navigation"
          aria-expanded={drawer}
          onClick={() => setDrawer(true)}
        >
          <Menu size={20} />
        </IconButton>
        <div className="workspace-mobile-brand">
          <Brand />
        </div>
        {pathname !== "/organizer/events" && <Breadcrumbs items={crumbs} />}
        <div className="workspace-account">
          {user ? (
            <Suspense fallback={<Link to="/account">Account</Link>}>
              <AccountMenu
                management
                user={user}
                signOut={signOut}
                close={() => setDrawer(false)}
              />
            </Suspense>
          ) : (
            <Link to="/account">Account</Link>
          )}
        </div>
      </header>
      <aside className="workspace-side">
        <div className="workspace-rail-head">
          <Brand compact={collapsed} />
          <p>{items.length ? user.role : "Management"} workspace</p>
        </div>
        <WorkspaceNav items={items} />
        <IconButton
          className="workspace-resize"
          label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
        >
          <Toggle size={19} />
        </IconButton>
      </aside>
      <Dialog
        open={drawer}
        onClose={() => setDrawer(false)}
        title="Workspace navigation"
        className="workspace-drawer"
      >
        <IconButton
          label="Close workspace navigation"
          onClick={() => setDrawer(false)}
        >
          <X size={20} />
        </IconButton>
        <Brand />
        <WorkspaceNav items={items} close={() => setDrawer(false)} />
      </Dialog>
      <div className="workspace-content">{children}</div>
    </div>
  );
}
