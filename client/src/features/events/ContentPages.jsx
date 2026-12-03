import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Bookmark, CalendarDays } from "lucide-react";
import { Button, Container, Field, Heading } from "../../design/components.jsx";
import { api } from "../../lib/api.js";
import { Empty, Failure, Loading, Pagination } from "../../ui.jsx";
import { OrganizerOnly, SessionGate } from "../auth/AuthPages.jsx";
import { useSession } from "../auth/session.jsx";
import { EventPhoto } from "./EventPhoto.jsx";
import { EventGrid, LoadingEvents } from "./EventCards.jsx";
import { pageNumber } from "./presentation.js";
import "./event-management.css";
import "./collections.css";

function SavedListing() {
  const [params] = useSearchParams();
  const page = pageNumber(params);
  const { request, user } = useSession();
  const query = useQuery({
    queryKey: ["favourites", user.id, "list", page],
    queryFn: ({ signal }) => request("/me/favourites?page=" + page, { signal }),
  });
  return (
    <main id="main-content" className="qt-collection-page" tabIndex={-1}>
      <Container>
        <Heading
          action={
            <Button to="/events" variant="secondary">
              Discover events <ArrowRight size={17} aria-hidden="true" />
            </Button>
          }
        >
          Saved events
        </Heading>
        {query.isSuccess && query.data.events.length > 0 && (
          <p className="qt-saved-count">
            {query.data.events.length} saved{" "}
            {query.data.events.length === 1 ? "event" : "events"}
            {page > 1 || query.data.hasNext ? " on this page" : ""}
          </p>
        )}
        {user.isGuest && (
          <p className="support">
            These saves belong to your temporary demo account.
          </p>
        )}
        {query.isPending && <LoadingEvents label="Loading saved events…" />}
        {query.isError && (
          <Failure error={query.error} retry={() => query.refetch()} />
        )}
        {query.isSuccess && (
          <>
            {query.data.events.length ? (
              <EventGrid events={query.data.events} saved />
            ) : (
              <div className="qt-collection-empty">
                <Bookmark size={25} aria-hidden="true" />
                <Empty
                  title={
                    page === 1
                      ? "No saved events yet"
                      : "No saved events on this page"
                  }
                >
                  {page === 1
                    ? "Save events as you browse to find them here."
                    : "Try the previous page."}
                </Empty>
                <Button to="/events">
                  Browse events <ArrowRight size={17} aria-hidden="true" />
                </Button>
              </div>
            )}
            <Pagination
              page={page}
              hasNext={query.data.hasNext}
              path="/saved"
              params={params}
            />
          </>
        )}
      </Container>
    </main>
  );
}

export function SavedEvents() {
  return (
    <SessionGate>
      <SavedListing />
    </SessionGate>
  );
}

function ProfileForm({ profile, path, onSave }) {
  const { request } = useSession();
  const cache = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [updated, setUpdated] = useState(false);
  async function save(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError(null);
    setUpdated(false);
    try {
      const { profile: result } = await request(path, { method: "PUT", body });
      onSave?.(result);
      cache.invalidateQueries({ queryKey: ["profile", result.id] });
      cache.invalidateQueries({ queryKey: ["event"] });
      setUpdated(true);
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      className="event-form"
      onSubmit={save}
      onChange={() => setUpdated(false)}
    >
      <fieldset disabled={pending}>
        <legend>Public information</legend>
        <Field
          label="Display name"
          name="displayName"
          required
          maxLength={100}
          defaultValue={profile?.displayName}
          error={error?.fields?.displayName}
        />
        <Field
          as="textarea"
          label="Biography"
          name="bio"
          maxLength={500}
          rows={4}
          defaultValue={profile?.bio}
          error={error?.fields?.bio}
        />
        <Field
          label="Website (HTTPS)"
          name="website"
          type="url"
          maxLength={250}
          defaultValue={profile?.website}
          error={error?.fields?.website}
        />
        <Button type="submit">{pending ? "Saving…" : "Save profile"}</Button>
      </fieldset>
      {error && <Failure error={error} />}
      {updated && <p role="status">Profile saved.</p>}
    </form>
  );
}

function OwnProfile() {
  const { request, user } = useSession();
  const cache = useQueryClient();
  const key = ["organizer", user.id, "profile"];
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => request("/organizer/profile", { signal }),
  });
  return (
    <main id="main-content" className="shell product-page">
      <Link to="/organizer/events" className="back-link">
        Back to your events
      </Link>
      <h1>Public organizer profile</h1>
      {query.isPending && <Loading>Loading your profile…</Loading>}
      {query.isError && (
        <Failure error={query.error} retry={() => query.refetch()} />
      )}
      {query.isSuccess && (
        <ProfileForm
          profile={query.data.profile}
          path="/organizer/profile"
          onSave={(profile) => cache.setQueryData(key, { profile })}
        />
      )}
      {query.data?.profile && (
        <Link to={"/organizers/" + query.data.profile.id}>
          View public profile
        </Link>
      )}
    </main>
  );
}

export function OrganizerProfile() {
  return (
    <OrganizerOnly>
      <OwnProfile />
    </OrganizerOnly>
  );
}

export function PublicOrganizer() {
  const { id } = useParams();
  const { user } = useSession();
  const [params] = useSearchParams();
  const page = pageNumber(params);
  const path = "/organizers/" + encodeURIComponent(id);
  const query = useQuery({
    queryKey: ["profile", id, page],
    queryFn: ({ signal }) => api(path + "?page=" + page, { signal }),
  });
  const profile = query.data?.profile;
  const spotlight = query.data?.events.find((event) => event.cover);
  return (
    <main id="main-content" className="qt-collection-page" tabIndex={-1}>
      <Container>
        <Link className="back-link" to="/events">
          Browse events
        </Link>
        {!profile && <Heading>Organizer profile</Heading>}
        {query.isPending && <LoadingEvents label="Loading organizer…" />}
        {query.isError && (
          <Failure
            error={query.error}
            retry={
              query.error.status === 404 ? undefined : () => query.refetch()
            }
          />
        )}
        {profile && (
          <>
            <header className="qt-organizer-intro">
              <div className="qt-organizer-mark" aria-hidden="true">
                {Array.from(profile.displayName.trim())[0]?.toLocaleUpperCase()}
              </div>
              <div>
                <p className="qt-organizer-label">Event organizer</p>
                <h1>{profile.displayName}</h1>
                {profile.bio && (
                  <p className="qt-organizer-bio">{profile.bio}</p>
                )}
                {profile.website?.startsWith("https://") && (
                  <a
                    href={profile.website}
                    rel="noreferrer"
                    className="qt-organizer-website"
                  >
                    Organizer website{" "}
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </a>
                )}
              </div>
              {spotlight && (
                <Link
                  className="qt-profile-spotlight"
                  to={"/events/" + spotlight.id}
                  aria-label={"View " + spotlight.title}
                >
                  <EventPhoto
                    photo={spotlight.cover}
                    sizes="(min-width: 768px) 28vw, 80vw"
                    fallback={<span>{spotlight.title}</span>}
                  >
                    <span>
                      {spotlight.title} <ArrowUpRight size={15} />
                    </span>
                  </EventPhoto>
                </Link>
              )}
            </header>
            {user?.role === "admin" && !user.isGuest && (
              <details className="qt-event-management">
                <summary>Edit organizer profile</summary>
                <ProfileForm profile={profile} path={"/admin" + path} />
              </details>
            )}
            <Heading level={2}>Published events</Heading>
            {query.data.events.length ? (
              <EventGrid events={query.data.events} />
            ) : (
              <div className="qt-collection-empty">
                <CalendarDays size={25} aria-hidden="true" />
                <Empty title="No published events on this page">
                  <Link to="/events">Browse other events</Link>
                </Empty>
              </div>
            )}
            <Pagination
              page={page}
              hasNext={query.data.hasNext}
              path={path}
              params={params}
            />
          </>
        )}
      </Container>
    </main>
  );
}
