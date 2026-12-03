// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { InventoryRing } from "./OrganizerSnapshot.jsx";

afterEach(cleanup);

test("inventory proportions use all three measured seat counts", () => {
  const { container } = render(
    <InventoryRing
      metrics={{ soldSeats: 2, heldSeats: 1, availableSeats: 5 }}
    />,
  );
  expect(screen.getByText("8 seats total")).toBeTruthy();
  expect(screen.getByText("62.5%")).toBeTruthy();
  expect(container.querySelectorAll("circle[data-stock]")).toHaveLength(3);
});

test("a missing count suppresses the chart while a verified zero is retained", () => {
  const { container } = render(
    <InventoryRing
      metrics={{ soldSeats: 0, heldSeats: null, availableSeats: 5 }}
    />,
  );
  expect(container.querySelector("svg")).toBeNull();
  expect(screen.getByText("Unavailable")).toBeTruthy();
  expect(screen.getByText("0")).toBeTruthy();
});
