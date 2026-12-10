# QueueTix architecture

The consolidated brief’s §§1–18 describe the product. §19 resolves earlier ambiguity, §20 takes precedence over both, and §20.14 amends conflicting rules in §20. §21 governs frontend design and evidence within those constraints. §21.17 supersedes the older M0 kickoff.

## M0

The initial deployment uses JavaScript and npm workspaces on Node 20+, with React, Vite and Tailwind on Vercel Hobby and one Render Free Express process connected through Mongoose to Atlas Free. MongoDB is the durable authority. Process memory is disposable. The optional [Redis runtime](distributed-runtime.md) supports API replicas under one designated maintenance process.

The Express app is injectable and separate from startup. Startup validates configuration, connects to MongoDB, and runs one bounded probe. The probe pings, writes and reads a uniquely identified record, commits inserts across two collections, reads them outside the transaction, and cleans up only its records. Public GET requests return the cached outcome and check time. A cold restart runs a fresh probe. Render's liveness endpoint remains independent of database readiness.

The transaction helper retries transient transactions and retries an uncertain commit on its original session and transaction. Both share a bounded retry budget. Each attempt captures the injected clock once. After-commit callbacks run only on confirmed commit. Future business operations with unresolved commit results reconcile using persisted state and idempotency keys.

The browser checks liveness, database readiness, confirmed transaction, and Authorization CORS preflight. It timestamps each SSE arrival and checks the cadence across ten ticks. §21 supplies the semantic palette, typography, focus, and responsive rules. Hosted results and Atlas support require evidence from the configured environment. A failed Atlas transaction blocks M0 acceptance.

## M1

Google Identity Services supplies an ID token that Express verifies for QueueTix's configured client ID. Demo sessions use rate-limited guest attendee accounts. Both receive one-hour QueueTix bearer tokens. Protected requests load the current account from MongoDB before authorizing a role. The browser keeps its session in tab-scoped storage.

Organizers edit their own drafts and publish using a MongoDB transaction. Publishing writes the scheduled event and the generated seats together. A shared layout generator keeps labels, aisle columns and indexes consistent with the SVG preview. Public event routes omit drafts, simulations and all inventory state. Only the read-only layout and configured prices appear in the preview.

## M2 and M3

- M2 uses database passes, transactional holds and quotas, mock checkout, and signed tickets. Replacement preserves expiry. Reclaim and retirement use hold ownership and conditional transitions. Orders retain their exact hold and pass, and the verifier allows legitimate pending history while checking paid ownership.
- M3 freezes lobby count and seed on the same event row that joins update. It orders frozen users by SHA-256 of seed and user ID, writes idempotent numbering batches, and checks assignments before opening. Late joins and rejoins allocate a number in the membership transaction.
- The admission controller caps a batch by free passes and reclaimable stock. It advances the watermark with the admitted entries and inherited M2 passes in one transaction. An unpassed abandonment can recover its number by writing the same event row. A passed entry can explicitly rejoin once.
- Presence and recent admission counts live in process memory. Authenticated activity refreshes presence. The controller admits connected users, waits for protected users, and abandons timed-out users in order. Outbound SSE heartbeats never refresh presence. Restart protection gives waiters 45 seconds to reconnect without marking them connected.
- Authenticated queue and seat streams publish committed changes. A reconnect reads a fresh snapshot. The seat stream requires an active pass and closes when it expires or a successful payment consumes it. The displayed seat count uses persisted availability, while admission also counts reclaimable seats.
- Recovery finishes interrupted opening, catches up the scheduler and reconciles expired holds, passes and sold-out entries before readiness. At event start, participation closes immediately. Existing qualifying holds and pending settlements keep their M2 rights until a guarded event-ending transition can commit.

## M4

- The queue and hold routes apply bounded process-local limits. Client IP comes from Express and the configured `TRUST_PROXY_HOPS`. Limits reset on restart.
- Staff can redeem tickets for explicitly assigned events. The scanner verifies the existing HMAC payload and atomically records first use. Organizers see operations data for their own events. Administrators manage staff assignments and may inspect published events. Dashboard counts use recorded passes and live expiry deadlines.
- Mock is the default payment provider. Razorpay Test Mode uses stable receipts to map existing QueueTix orders to gateway orders. Checkout signatures and signed raw webhooks lead to captured-payment verification before the existing booking transaction runs. Refund intents commit with the booking decision and reconcile outside MongoDB transactions with a stable idempotency key.

## M5

Local proofs provision a fresh single-member replica set bound to loopback. The CLI accepts no application database URI or HTTP target. Service mode seeds a labeled lobby, drives the ordinary queue and booking services with an injected clock, and verifies persisted ownership before cleanup. HTTP mode starts the real Express app on an ephemeral port, signs fixture sessions with a fresh key and reads actual SSE frames and reconnect snapshots.

The admin control surface lives at `/operations/simulation` and requires a verified non-guest admin session for every action. The existing backend owns one worker thread and a separate MongoDB client. Its event, bot, seat, queue and booking models use the application schemas in dedicated `qt_sim_*` collections. Public discovery, ordinary analytics and payment reconciliation read their original collections. The worker can read the role of a verified account. Its booking runtime always creates mock orders.

Before starting the worker or its maintenance job, the server checks the database target. Local runs require a loopback proof database. The hosted path requires the production, non-preview Render service and its `tickets_prod` Atlas SRV database. An ordinary `tickets_dev` configuration leaves the simulation worker disabled. [Render runtime detection](https://render.com/docs/environment-variables#render)

A single `qt_sim_control` document holds the latest bounded progress, result and 90-second lease. An atomic conditional upsert admits one run. Progress, cancellation and finalization match the run identifier and check the lease against MongoDB time. A heartbeat renews ownership every ten seconds. A worker that detects its own lost lease asks local work to stop and lets it drain. Another worker can claim expired ownership for recovery. A former owner can repeat cleanup for its exact event and bot IDs in the dedicated collections if an in-flight write settled after recovery. The former owner cannot replace the recovered run state. The worker checks for stale leases on startup and every minute. Daily cleanup also runs on startup and the first awake tick after it is due, skipping the active run.

The driver emits `commandStarted` before its socket write. The worker spaces monitored commands and topology heartbeat starts by at least 22 ms, including control-plane account reads, transaction retries, commits, progress writes and cleanup. The synchronous wait is confined to the worker thread. Peak counts use a rolling one-second window. The budget applies per worker on the specified single-backend deployment. Connection handshakes, bulk document changes, Atlas internal work, and aggregate traffic from overlapping processes need separate accounting. [Measured workload and limits](load-test-report.md)

## M6.2

Event category describes the experience and is independent of the seat template. Existing cinema, concert and bus records derive movies, music and travel on read. Tags, a short description, city and address are optional. The existing description, venue, IANA time zone and organizer ownership fields carry their original meaning. Published metadata can be edited without changing sale times, currency, prices or seats. Draft image mutations advance the publication revision. The upload editor also uses an independent image revision to detect concurrent image changes.

### Discovery and accounts

- `GET /events` retains `page`, `limit`, and the original public visibility and default date order. Filter with `q` (case-insensitive text terms), `category`, `city` (normalized exact match), `from` (inclusive ISO instant), `until` (exclusive ISO instant), `featured=true|false`, or `upcoming=true`. MongoDB's text index matches words across title, venue, city, category and tags, including legacy layout terms.
- `minPrice` and `maxPrice` are inclusive integer minor units. `sort=date|price|recent` breaks ties with event ID. Price comparisons are within one currency, set via `currency` or defaulting to INR for price filters and sorting. Starting price is the lowest configured tier. Older records derive it from their saved layout when needed. Discovery limits pages to 48 results and uses a two-second database query ceiling.
- The browser converts calendar days to the device's local midnight boundaries before requesting results. Public dates use the venue time zone and detail pages show viewer-local time when it differs. Queue, hold, sale and payment clocks are server-authoritative.
- `PUT /admin/events/:id/featured` changes persisted status for ordinary published events. The homepage requests featured events explicitly.
- `GET /me/favourites` lists the caller's visible saved events with pagination. `GET|PUT|DELETE /me/favourites/:id` reads, saves or removes one association. The authenticated batch status request at `GET /me/favourites/status?ids=...` supports up to 48 IDs.
- `GET /organizers/:id` lists a public profile and the organizer's published events. The profile has a public UUID, display name, biography and optional HTTPS website. `GET|PUT /organizer/profile` manages the caller's profile. `PUT /admin/organizers/:id` edits an existing public profile. Responses omit account IDs and authentication data.

### Images

- `GET /manage/events/:id/images` returns current images, revision and upload availability. An authenticated owner or admin uses `PUT .../cover` or `PUT .../gallery` with the raw image body and `revision` and `alt` query parameters. `PATCH .../images` takes `revision`, an optional ordered list of retained gallery IDs, and optional `removeCover`. The gallery limit is six photos.
- The API rate-limits changes per account, allows two concurrent upload pipelines, and bounds request reading and provider calls. Sharp decodes and re-encodes single-frame JPEG, PNG and WebP, strips metadata and bounds input and output to 5 MiB, 4096 pixels per edge and 12 megapixels. Clients cannot supply delivery URLs or storage identities.
- The server signs Cloudinary requests. Image bytes live in Cloudinary and MongoDB holds dimensions, alt text, delivery references and cleanup state. The browser requests responsive sizes with automatic format and quality. Images are public delivery assets, including covers uploaded to drafts. Use public-ready photographs. [Cloudinary upload reference](https://cloudinary.com/documentation/image_upload_api_reference) · [Cloudinary image transformations](https://cloudinary.com/documentation/image_transformations)
- A durable pending record precedes upload. One MongoDB transaction activates the new asset, updates the event and retires replaced assets. Cleanup claims retired records in bounded batches, checks for current references, and retries unconfirmed deletions. An upload with an uncertain provider reply gets a 24-hour grace period before cleanup. Render sleeping, disabled storage, provider outages and CDN invalidation can delay physical deletion. No migration or owner data repair is required.

### Startup and compatibility

`initializeModels` waits for Mongoose model and index initialization before `/health/ready` reports success. M6 adds the discovery text and sort indexes, the unique user/event favourite pair, unique organizer profile identifiers, and image public-ID and cleanup indexes. The event photo lookup uses sparse indexes. Missing metadata on older events is derived on read or returned empty. The release requires no data backfill. Verify index compatibility on the target Atlas database at deployment, especially the single text index on the event collection.

The API restricts image writes to authorized organizers and administrators, validates and normalizes image bytes, and signs provider requests on the backend. Render owns the image feature flag and credentials. The existing Vercel CSP permits Cloudinary image delivery, and API CORS uses the configured client origins. [Deployment and hosted checks](deployment.md)

## M6.4

The attendee flow keeps its existing waiting-room, seat, checkout and ticket routes. Queue and inventory use the existing authenticated streams. The booking UI projects the saved cinema, bus and concert coordinates and supports zoom, fit, pan and keyboard selection. Seat holds and payment confirmation keep the existing server rules and timestamps.

Ticket listings support an optional `orderId` for confirmed order downloads. `GET /tickets/:id` requires an attendee session, matches the ticket to that account, and confirms the associated paid order and seat. Ticket responses use the API's private no-store policy. Ticket detail adds public event metadata and never exposes signing secrets. Scanner and redemption contracts are unchanged.

Downloads re-read the protected ticket, then load PDF-LIB on demand in the browser. The PDF uses the stored signed payload, a black vector QR with a four-module quiet zone, and an identifier-only filename. No network image is used in the PDF. Unicode lines outside the standard PDF font are rendered with the browser's available fonts. The browser does not persist generated bytes beyond the download. [PDF-LIB API](https://pdf-lib.js.org/docs/api/classes/pdfdocument)

The authorized Operations snapshot includes the existing public event preview fields and configured capacity. Capacity comes from the event record. Available, held and sold counts come from the inventory probe, which can report unavailable data independently. The wallet groups tickets by order within the current page while keeping each issued ticket and its entry code separate.

## Distributed runtime and background processing

API replicas use Redis for shared limits, presence, layout caching and Pub/Sub. One MongoDB-owned API process advances the queue. A separate BullMQ worker can execute due Cloudinary and Razorpay order-reconciliation work. MongoDB preserves the underlying obligations across Redis loss. The deployment keeps one service codebase, with a separate worker entry point. See the [topology, admission sequence and job flow](background-processing.md).

The local Compose deployment runs two API containers behind Nginx. Both passed the startup transaction probe against the same replica set. Cross-instance queue admission, contested seat ownership and worker recovery were verified on disposable data. The existing hosted deployment uses a single API with process-local coordination. [Container verification results](background-processing.md#container-verification)
