// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { SessionProvider, useSession } from "../auth/session.jsx";
import { api, uploadImage } from "../../lib/api.js";
import { ImageManager } from "./ImageManager.jsx";

vi.mock("../../lib/api.js", async (original) => ({
  ...(await original()),
  api: vi.fn(),
  uploadImage: vi.fn(),
}));
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

const existing = {
  id: "old",
  alt: "Existing cover",
  width: 900,
  height: 600,
  url: "https://res.cloudinary.com/test/image/upload/v1/queuetix/events/fixture/old.png",
};

function show(enabled = true) {
  sessionStorage.setItem(
    "queuetix.session",
    JSON.stringify({
      token: "fixture",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }),
  );
  api.mockImplementation(async (path) =>
    path === "/me"
      ? { user: { id: "owner", role: "organizer" } }
      : { enabled, event: { imageRevision: 1, cover: existing, gallery: [] } },
  );
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <MemoryRouter>
      <QueryClientProvider client={cache}>
        <SessionProvider>
          <ImageManagerGate />
        </SessionProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function ImageManagerGate() {
  const { user } = useSession();
  return user && <ImageManager eventId="fixture" />;
}

test("cover upload validates selection, previews, reports progress, preserves the old image on failure and can retry", async () => {
  const createObjectURL = vi.fn(() => "blob:fixture");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal(
    "URL",
    Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL }),
  );
  let finish;
  uploadImage
    .mockImplementationOnce(async (_path, options) => {
      options.onProgress(58);
      return new Promise((_, reject) => {
        finish = reject;
      });
    })
    .mockResolvedValueOnce({
      event: {
        imageRevision: 2,
        cover: {
          ...existing,
          id: "new",
          alt: "Replacement",
          url: existing.url.replace("old.", "new."),
        },
        gallery: [],
      },
    });
  show();
  const fileInput = await screen.findByLabelText("Cover image");
  fireEvent.change(fileInput, {
    target: {
      files: [new File(["bad"], "bad.svg", { type: "image/svg+xml" })],
    },
  });
  expect(screen.getByRole("alert").textContent).toContain("JPEG, PNG or WebP");
  fireEvent.change(fileInput, {
    target: { files: [new File(["image"], "new.png", { type: "image/png" })] },
  });
  await screen.findByRole("img", { name: "Selected image preview" });
  const coverForm = within(
    screen.getByRole("group", { name: "Replace cover" }),
  );
  fireEvent.change(coverForm.getByLabelText("Image description"), {
    target: { value: "Replacement" },
  });
  fireEvent.click(coverForm.getByRole("button", { name: "Replace cover" }));
  const progress = await screen.findByRole("progressbar");
  expect(progress.value).toBe(58);
  finish(new Error("Storage temporarily unavailable"));
  await screen.findByText("Storage temporarily unavailable");
  expect(screen.getByRole("img", { name: "Existing cover" })).toBeTruthy();
  fireEvent.click(coverForm.getByRole("button", { name: "Replace cover" }));
  await screen.findByRole("img", { name: "Replacement" });
  expect(screen.queryByRole("img", { name: "Existing cover" })).toBeNull();
  expect(uploadImage).toHaveBeenLastCalledWith(
    "/manage/events/fixture/images/cover?alt=Replacement&revision=1",
    expect.objectContaining({ token: "fixture" }),
  );
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:fixture");
});

test("images remain visible when uploads are disabled", async () => {
  show(false);
  await screen.findByText(
    "Image uploads are unavailable until storage is configured.",
  );
  expect(screen.getByRole("img", { name: "Existing cover" })).toBeTruthy();
  expect(screen.queryByLabelText("Cover image")).toBeNull();
});
