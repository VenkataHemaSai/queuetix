# Portfolio catalogue

The [manifest](../scripts/catalogue/events.js) describes 24 fictional events across ten categories. All carry the demo flag. The three cinema, three bus and eighteen concert layouts have 3,540 seats in total. Four events are featured. Prices range from ₹149 to ₹2,600. Show dates fall 4–43 days after creation in India.

## Review locally

Use Node 20.19+ and `npm ci` from the repository root. Neither command below reads the hosted configuration.

```sh
node scripts/seed.js plan
node scripts/seed.js preview
```

The plan prints proposed dates and source URLs. Preview downloads the photos and uses a temporary local MongoDB replica set, in-memory image storage and mock payments. It advances a test clock through sale opening, checks two purchases, a live hold, a waiting attendee and booking integrity, then discards the data. Hosted runs create no attendees, orders, holds, tickets or payment history.

## Publish with owner approval

1. Confirm the exact Atlas cluster and database, the organizer who should see the events in Manage Events, and an admin who approves the featured selection. Both must be existing non-guest accounts. Confirm the API has images enabled, the intended Cloudinary account and one running maintenance owner. Allow only the operator's IP in Atlas and use temporary credentials scoped to `tickets_prod`.
2. Put the following values in the ignored **root** file `.env.portfolio`. Use the actual Atlas SRV URI with the database in its path and percent-encoded credentials. Use lowercase 24-character account IDs. Keep secrets out of shell history. The script never loads `server/.env`.

```dotenv
CATALOGUE_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/tickets_prod?retryWrites=true&w=majority
ORGANIZER_ID=<organizer ObjectId>
ADMIN_ID=<admin ObjectId>
ENABLE_EVENT_IMAGES=true
CLOUDINARY_CLOUD_NAME=<name>
CLOUDINARY_API_KEY=<key>
CLOUDINARY_API_SECRET=<secret>
```

3. After approval for read-only inspection, run `node scripts/seed.js inspect inspect-tickets_prod`. Check the target and expected new or previously registered entries. Title conflicts, changed content and inventory discrepancies require review. Never adopt an unrelated event or repair its inventory with this tool.
4. Only after approval for the 24 events and 30 Cloudinary uploads, run **one** process. Avoid editing the new events during publication.

```sh
node scripts/seed.js apply publish-24-tickets_prod
node scripts/seed.js inspect inspect-tickets_prod
```

5. Check for 24 published entries, 3,540 seats and 30 photos. Keep the API awake. Twelve sales start about two minutes after their drafts are created, subject to the normal scheduler. The others open at 10:00 IST over the next 1–15 days. Check the public catalogue, featured covers, a gallery and each seating template. Check inventory in Operations as the organizer. Remove the temporary network rule, credentials and local file when finished.

Each draft and its unique `qt_portfolio_events` entry commit together. The registry records the owner, event ID, content fingerprint and exact upload IDs. The normal publication transaction creates seats. The script compares every seat with the layout. After an interruption, inspect and rerun the same apply command. Already published entries retain their original dates and photos. Unchanged drafts with a missed sale window receive fresh dates. The batch commits per event, so earlier events can already be public after an error.

## Targeted removal

Obtain separate removal approval and stop all writers, including the API and any workers. This prevents new favourites or bookings racing cleanup. With the same configuration run `node scripts/seed.js cleanup remove-unused-tickets_prod-offline`. It removes only registered, unchanged and unused events, their verified seats and registry entries. Modified events, staff assignments, favourites, queue or booking history and inventory discrepancies are protected. Exit code 2 means protected records remain. Never delete by title or demo flag.

Restart normal maintenance with the same Cloudinary account. The existing image cleaner checks references before deleting retired assets. Unconfirmed uploads have a 24-hour grace period. Verify cleanup by the recorded event IDs. Never purge a shared folder.

## Photo provenance

All 24 covers and six gallery pictures are illustrative stock photographs under the [Pexels License](https://www.pexels.com/license/). The manifest records the Pexels photo ID and alternative text for each placement, cover first. `plan` lists the exact [source URLs](../scripts/catalogue/photos.js). The depicted people and places do not endorse the events. Images are cropped to 1440 × 900, encoded as WebP and validated by the existing image service. Signed uploads use `queuetix/events/<eventId>/<uuid>` with overwrite disabled.
