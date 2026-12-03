import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("a successful command may return 204 while an empty 200 is still unexpected", async () => {
  vi.stubEnv("VITE_API_URL", "http://127.0.0.1:1234");
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 })),
  );
  const { api } = await import("./api.js");
  await expect(
    api("/operations/events/event/staff/account", {
      method: "PUT",
      token: "fixture",
    }),
  ).resolves.toBeUndefined();
  await expect(api("/operations/events/event")).rejects.toMatchObject({
    status: 200,
  });
});
