import { Link, useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Heart } from "lucide-react";
import { Button } from "../../design/components.jsx";
import { Failure } from "../../ui.jsx";
import { useSession } from "../auth/session.jsx";

export function useFavouriteStatus(events, existing = false) {
  const { user, request } = useSession();
  const ids = events.map(({ id }) => id);
  const result = useQuery({
    queryKey: ["favourites", user?.id, "status", ids],
    enabled: Boolean(user && ids.length && !existing),
    queryFn: ({ signal }) =>
      request("/me/favourites/status?ids=" + ids.join(","), { signal }),
  });
  return {
    result,
    savedIds: new Set(existing ? ids : (result.data?.savedIds ?? [])),
  };
}

export function FavouriteButton({
  event,
  saved,
  loading,
  unavailable,
  compact = false,
}) {
  const { status, user, request } = useSession();
  const { pathname, search } = useLocation();
  const cache = useQueryClient();
  const classes = "qt-favourite" + (compact ? " qt-favourite-compact" : "");
  const toggle = useMutation({
    mutationFn: () =>
      request("/me/favourites/" + event.id, {
        method: saved ? "DELETE" : "PUT",
      }),
    onSuccess: () =>
      cache.invalidateQueries({ queryKey: ["favourites", user?.id] }),
  });
  if (status === "loading" || status === "error") return null;
  if (!user)
    return (
      <Link
        className={classes}
        to="/login"
        state={{ from: pathname + search }}
        aria-label={"Sign in to save " + event.title}
      >
        <Heart size={17} aria-hidden="true" /> {!compact && "Save"}
      </Link>
    );
  return (
    <>
      <Button
        type="button"
        variant="plain"
        className={classes}
        aria-label={"Save " + event.title}
        aria-pressed={saved}
        disabled={toggle.isPending || loading || unavailable}
        onClick={() => toggle.mutate()}
      >
        <Heart
          size={17}
          fill={saved ? "currentColor" : "none"}
          aria-hidden="true"
        />
        {!compact && (saved ? "Saved" : "Save")}
      </Button>
      {toggle.isError && <Failure error={toggle.error} />}
    </>
  );
}
