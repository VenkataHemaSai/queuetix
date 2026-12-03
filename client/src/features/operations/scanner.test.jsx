// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { SessionProvider } from "../auth/session.jsx";
import { ApiError, api } from "../../lib/api.js";
import { StaffScanner } from "./Scanner.jsx";

vi.mock("../../lib/api.js", async (original) => ({
  ...(await original()),
  api: vi.fn(),
}));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.resetAllMocks();
});

test("manual entry retains the code after a service failure and recovers through each definitive response", async () => {
  const event = {
    id: "event",
    title: "Fixture screening",
    venue: "Hall",
    timeZone: "UTC",
  };
  sessionStorage.setItem(
    "queuetix.session",
    JSON.stringify({
      token: "fixture",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    }),
  );
  const validate = vi
    .fn()
    .mockRejectedValueOnce(new ApiError("Service unavailable", 503))
    .mockResolvedValueOnce({ status: "valid", event, seat: { label: "A1" } })
    .mockRejectedValueOnce(
      new ApiError("Ticket used", 409, "ALREADY_USED", {
        event,
        seat: { label: "A1" },
      }),
    )
    .mockRejectedValueOnce(
      new ApiError("Invalid for event", 422, "INVALID_TICKET"),
    )
    .mockRejectedValueOnce(
      new ApiError("Access required", 403, "EVENT_ACCESS_REQUIRED"),
    );
  api.mockImplementation((path) => {
    if (path === "/me")
      return Promise.resolve({ user: { id: "staff", role: "staff" } });
    if (path === "/staff/events") return Promise.resolve({ events: [event] });
    if (path.endsWith("/scans")) return Promise.resolve({ scans: [] });
    return validate();
  });
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={cache}>
      <MemoryRouter>
        <SessionProvider>
          <StaffScanner />
        </SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const input = await screen.findByRole("textbox", { name: "Ticket code" });
  const submit = screen.getByRole("button", { name: "Validate code" });
  fireEvent.change(input, { target: { value: "signed-code" } });
  fireEvent.click(submit);
  await screen.findByText("Service unavailable");
  expect(input.value).toBe("signed-code");
  fireEvent.click(submit);
  await screen.findByText("Ticket redeemed.");
  expect(input.value).toBe("");
  for (const message of ["Already used", "Invalid", "Event access required"]) {
    fireEvent.change(input, { target: { value: "signed-code" } });
    fireEvent.click(submit);
    await screen.findByText(message, { exact: true });
  }
  expect(
    screen.getByRole("button", { name: "Refresh event assignments" }),
  ).toBeTruthy();
  expect(api).toHaveBeenCalledWith(
    "/tickets/validate",
    expect.objectContaining({
      method: "POST",
      body: { eventId: "event", payload: "signed-code" },
    }),
  );
});
