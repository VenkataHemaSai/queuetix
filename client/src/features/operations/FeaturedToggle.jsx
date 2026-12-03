import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "../../design/components.jsx";
import { api } from "../../lib/api.js";
import { Failure, Loading } from "../../ui.jsx";
import { useSession } from "../auth/session.jsx";
import { OperationsAccess } from "./access.jsx";
import { ImageManager } from "../events/ImageManager.jsx";

export function FeaturedToggle({ id }) {
  const { request } = useSession();
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const query = useQuery({
    queryKey: ["featured", id],
    queryFn: ({ signal }) => api("/events/" + id, { signal }),
  });
  const featured = query.data?.event?.featured === true;
  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      const { event } = await request("/admin/events/" + id + "/featured", {
        method: "PUT",
        body: { featured: !featured },
      });
      cache.setQueryData(["featured", id], (data) => ({
        event: { ...data?.event, ...event },
      }));
      for (const queryKey of [
        ["events"],
        ["event", id],
        ["profile"],
        ["favourites"],
        ["operations", "list"],
      ]) {
        cache.invalidateQueries({ queryKey });
      }
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="qt-event-management" aria-label="Public discovery">
      <h2>Public discovery</h2>
      {query.isPending && <Loading>Loading featured status…</Loading>}
      {query.isError && (
        <Failure error={query.error} retry={() => query.refetch()} />
      )}
      {error && <Failure error={error} />}
      {query.isSuccess && (
        <>
          <p role="status">
            {featured ? "Featured in discovery" : "Standard listing"}
          </p>
          <div className="actions">
            <Button
              type="button"
              variant="secondary"
              onClick={toggle}
              disabled={busy}
            >
              {featured ? "Unfeature event" : "Feature event"}
            </Button>
            <Link to={"/operations/events/" + id + "/images"}>
              Manage images
            </Link>
            {query.data.event.organizer && (
              <Link to={"/organizers/" + query.data.event.organizer.id}>
                Edit organizer profile
              </Link>
            )}
          </div>
        </>
      )}
    </section>
  );
}

export function AdminImages() {
  const { id } = useParams();
  return (
    <OperationsAccess roles={["admin"]} title="Manage event images">
      <main id="main-content" className="shell product-page">
        <Link className="back-link" to={"/operations/events/" + id}>
          Back to operations
        </Link>
        <h1>Manage event images</h1>
        <ImageManager eventId={id} />
      </main>
    </OperationsAccess>
  );
}
