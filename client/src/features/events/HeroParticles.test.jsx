// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { HeroParticles } from "./HeroParticles.jsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("leaves the decorative still mesh visible when canvas setup is unavailable", () => {
  vi.stubGlobal("ResizeObserver", undefined);
  const { container } = render(
    <section>
      <HeroParticles />
    </section>,
  );
  expect(
    container.querySelector(".qt-hero-network").getAttribute("aria-hidden"),
  ).toBe("true");
  expect(container.querySelector("canvas").hasAttribute("data-ready")).toBe(
    false,
  );
  expect(container.querySelector("svg")).toBeTruthy();
});

test("paints a still frame in reduced-motion mode and schedules frames only while visible", () => {
  const frame = vi.fn(() => 12),
    cancel = vi.fn(),
    disconnect = vi.fn(),
    unlisten = vi.fn();
  const preference = {
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: unlisten,
  };
  vi.stubGlobal("matchMedia", () => preference);
  vi.stubGlobal("requestAnimationFrame", frame);
  vi.stubGlobal("cancelAnimationFrame", cancel);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {
        disconnect();
      }
    },
  );
  vi.stubGlobal("IntersectionObserver", undefined);
  const ctx = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
  vi.spyOn(HTMLCanvasElement.prototype, "clientWidth", "get").mockReturnValue(
    480,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "clientHeight", "get").mockReturnValue(
    300,
  );
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  const view = render(
    <section>
      <HeroParticles />
    </section>,
  );
  expect(ctx.clearRect).toHaveBeenCalled();
  expect(frame).not.toHaveBeenCalled();
  preference.matches = false;
  preference.addEventListener.mock.calls[0][1]();
  expect(frame).toHaveBeenCalledTimes(1);
  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event("visibilitychange"));
  expect(cancel).toHaveBeenCalledWith(12);
  view.unmount();
  expect(disconnect).toHaveBeenCalledTimes(1);
  expect(unlisten).toHaveBeenCalledWith(
    "change",
    preference.addEventListener.mock.calls[0][1],
  );
});
