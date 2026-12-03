// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Button, Choice, Field, Notification } from "./components.jsx";
import { Tabs } from "./overlays.jsx";
afterEach(cleanup);
test("controls expose errors, labels, disabled actions and announcements", () => {
  render(
    <MemoryRouter>
      <Field label="Email" type="email" error="Enter a valid address" />
      <Field label="Category" as="select">
        <option>Concerts</option>
      </Field>
      <Field label="Notes" as="textarea" />
      <Choice label="Send updates" />
      <Choice label="Assigned seating" type="radio" name="seating" />
      <Button to="/events" busy>
        Save changes
      </Button>
      <Notification tone="success">Saved</Notification>
    </MemoryRouter>,
  );
  const email = screen.getByRole("textbox", { name: "Email" });
  expect(email.getAttribute("aria-invalid")).toBe("true");
  expect(
    document.getElementById(email.getAttribute("aria-describedby")).textContent,
  ).toBe("Enter a valid address");
  expect(screen.getByRole("combobox", { name: "Category" }).value).toBe(
    "Concerts",
  );
  expect(screen.getByRole("textbox", { name: "Notes" }).tagName).toBe(
    "TEXTAREA",
  );
  expect(screen.getByRole("checkbox", { name: "Send updates" })).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Assigned seating" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save changes" }).disabled).toBe(
    true,
  );
  expect(screen.getByRole("status").textContent).toBe("Saved");
});
test("tabs associate their labels with panels and update selection", () => {
  render(
    <Tabs
      label="Information"
      items={[
        { value: "info", label: "Details", content: "Show details" },
        { value: "rules", label: "Rules", content: "Entry rules" },
      ]}
    />,
  );
  expect(screen.getByRole("tabpanel", { name: "Details" }).textContent).toBe(
    "Show details",
  );
  const rules = screen.getByRole("tab", { name: "Rules" });
  fireEvent.mouseDown(rules, { button: 0 });
  expect(rules.getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("tabpanel", { name: "Rules" }).textContent).toBe(
    "Entry rules",
  );
});
