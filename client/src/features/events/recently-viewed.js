import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api.js";

const storageKey = "queuetix.recent-events";
const validId = (id) => typeof id === "string" && /^[a-f\d]{24}$/i.test(id);

function visited() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(data)
      ? [...new Set(data.filter(validId))].slice(0, 4)
      : [];
  } catch {
    return [];
  }
}

export function rememberEvent(id) {
  if (!validId(id)) return;
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify(
        [id, ...visited().filter((event) => event !== id)].slice(0, 4),
      ),
    );
  } catch {
    // Browsing still works when storage is unavailable.
  }
}

export function useRecentlyViewed() {
  const ids = visited();
  return useQuery({
    queryKey: ["events", "recently-viewed", ids],
    enabled: Boolean(ids.length),
    retry: false,
    queryFn: async ({ signal }) => {
      const results = await Promise.allSettled(
        ids.map((id) => api("/events/" + id, { signal })),
      );
      return results.flatMap((item) =>
        item.status === "fulfilled" && item.value.event
          ? [item.value.event]
          : [],
      );
    },
  });
}
