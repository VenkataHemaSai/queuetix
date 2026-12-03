import { useId, useLayoutEffect, useRef } from "react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { Button } from "./components.jsx";

export function DropdownMenu({ trigger, children, workspace }) {
  return (
    <Dropdown.Root modal={false}>
      <Dropdown.Trigger asChild>{trigger}</Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          className="qt-flyout"
          data-workspace={workspace || undefined}
          sideOffset={8}
          collisionPadding={12}
          align="end"
        >
          {children}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
export const MenuItem = Dropdown.Item;
export const MenuLabel = Dropdown.Label;
export const MenuSeparator = Dropdown.Separator;

export function Tooltip({ message, children }) {
  return (
    <TooltipPrimitive.Provider delayDuration={350}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content sideOffset={6} className="qt-tooltip">
            {message}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}
export function Tabs({ label, items, defaultValue }) {
  return (
    <TabsPrimitive.Root defaultValue={defaultValue ?? items[0]?.value}>
      <TabsPrimitive.List aria-label={label} className="qt-tabs">
        {items.map((item) => (
          <TabsPrimitive.Trigger key={item.value} value={item.value}>
            {item.label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {items.map((item) => (
        <TabsPrimitive.Content
          key={item.value}
          value={item.value}
          className="qt-tab-panel"
        >
          {item.content}
        </TabsPrimitive.Content>
      ))}
    </TabsPrimitive.Root>
  );
}

function keepDialogFocus(event) {
  if (event.key !== "Tab" || event.defaultPrevented) return;
  const dialog = event.currentTarget;
  const controls = [
    ...dialog.querySelectorAll(
      "button, [href], input, select, textarea, summary, [tabindex]",
    ),
  ].filter((control) => {
    if (
      control.tabIndex < 0 ||
      control.matches(":disabled") ||
      control.getClientRects().length === 0
    )
      return false;
    const closed = control.closest("details:not([open])");
    return !closed || closed.querySelector("summary")?.contains(control);
  });
  const checked = new Set(
    controls
      .filter((control) => control.type === "radio" && control.checked)
      .map(({ name }) => name),
  );
  const stops = controls.filter(
    (control) =>
      control.type !== "radio" || control.checked || !checked.has(control.name),
  );
  const first = stops[0];
  const last = stops.at(-1);
  const boundary = event.shiftKey ? first : last;
  const destination = event.shiftKey ? last : first;
  if (
    boundary &&
    (document.activeElement === boundary || document.activeElement === dialog)
  ) {
    event.preventDefault();
    destination.focus();
  }
}
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  className = "",
  onKeyDown,
}) {
  const heading = useId(),
    copy = useId(),
    ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={"qt-dialog " + className}
      onKeyDown={(event) => {
        keepDialogFocus(event);
        onKeyDown?.(event);
      }}
      aria-labelledby={heading}
      aria-describedby={description ? copy : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id={heading}>{title}</h2>
      {description && <p id={copy}>{description}</p>}
      {children}
    </dialog>
  );
}
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  busy = false,
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
    >
      <div className="qt-dialog-actions">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button busy={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
