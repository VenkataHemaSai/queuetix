import { Link } from "react-router-dom";
import { ChevronDown, LogOut, UserRound } from "lucide-react";
import { Button } from "./components.jsx";
import {
  DropdownMenu,
  MenuItem,
  MenuLabel,
  MenuSeparator,
} from "./overlays.jsx";

export default function AccountMenu({ user, signOut, close, management }) {
  const initial = user.name?.trim().charAt(0).toUpperCase();
  return (
    <DropdownMenu
      workspace={management}
      trigger={
        <Button
          aria-label="Account menu"
          variant="secondary"
          className="qt-account-trigger"
        >
          <span className="qt-avatar" aria-hidden="true">
            {initial || <UserRound size={15} />}
          </span>
          <span className="qt-account-caption">
            {management ? user.role : "Account"}
          </span>
          <ChevronDown size={14} aria-hidden="true" />
        </Button>
      }
    >
      <MenuLabel className="qt-menu-label">
        {user.name || "Your account"}
      </MenuLabel>
      <MenuItem asChild className="qt-menu-item">
        <Link to="/account" onClick={close}>
          Account settings
        </Link>
      </MenuItem>
      {!management && (
        <MenuItem asChild className="qt-menu-item">
          <Link to="/saved" onClick={close}>
            Saved events
          </Link>
        </MenuItem>
      )}
      <MenuSeparator className="qt-menu-separator" />
      <MenuItem
        className="qt-menu-item"
        onSelect={() => {
          signOut();
          close();
        }}
      >
        <LogOut size={15} aria-hidden="true" />
        Sign out
      </MenuItem>
    </DropdownMenu>
  );
}
