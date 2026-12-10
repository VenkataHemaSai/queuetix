# Background processing and local containers

## Distributed topology

```mermaid
flowchart LR
  Browser["Browser / Vercel or local frontend"] --> Proxy["Local Nginx or hosted router"]
  Proxy --> A["API · maintenance owner"]
  Proxy --> B["API · replica"]
  A & B --> Mongo[("MongoDB replica set")]
  A & B <-->|Cache, rate limits and presence| Redis[("Redis primary")]
  A & B <-->|Pub/Sub notices| Redis
  Redis <-->|BullMQ schedules, jobs and retries| W["Background worker process"]
  W --> Mongo
  W --> C["Cloudinary destroy"]
  W --> P["Razorpay Test Mode"]
  A -->|Existing refund reconciliation| P
```

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API replica
  participant R as Redis
  participant Q as Maintenance API
  participant M as MongoDB
  B->>A: Join and open authenticated stream
  A->>R: Apply shared rate limit and record presence
  A->>M: Persist ordered queue entry
  Q->>R: Read eligible waiters' presence
  Q->>M: Commit admission and pass in queue order
  Q->>R: Publish committed change
  R-->>A: Notify subscriber
  A-->>B: Send current queue snapshot
  B->>A: Hold selected seats
  A->>M: Check pass and claim seats in a transaction
  M-->>A: One winning claim per contested seat
  A->>R: Publish committed seat change
```

## Jobs and recovery

```mermaid
sequenceDiagram
  participant S as BullMQ scheduler
  participant W as Worker
  participant M as MongoDB
  participant P as Provider
  S->>W: Run a bounded due-work scan
  W->>M: Conditionally claim an eligible record
  W->>P: Request destroy or verify payment
  W->>M: Confirm deletion or settle the verified order
  Note over M: Durable due records and idempotency survive Redis loss
  W-->>S: Record completion or retryable failure
```

One queue is named `maintenance` under `qt:<REDIS_NAMESPACE>:jobs:v1`. Two stable BullMQ scheduler IDs generate repeat jobs. The dedicated worker checks for missing schedulers on Redis connection and every ten seconds. Retained completed jobs expire after one hour or 200 entries. Failed jobs expire after one day or 100 entries. Each job gets four attempts with exponential backoff starting at two seconds. Normal concurrency is two, configurable from one to four per worker. Stop starts draining immediately on SIGINT or SIGTERM. Jobs check a 65-second cooperative budget between work units. In-flight operations retain their existing HTTP and database deadlines. Process shutdown has a 75-second ceiling.

| Workflow                                  | Durable eligibility and effect                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cloudinary cleanup · 60 seconds           | MongoDB owns retirement and retry times. An abandoned pending upload converts to retired after its existing grace period. Only retired records can be claimed for destruction. The cleanup service checks the event-owned public ID and current cover and gallery references before calling Cloudinary. If confirmation is lost, another call can safely retry the same public ID.                           |
| Razorpay order reconciliation · 5 seconds | The worker selects a due gateway mapping or order and uses the existing Test Mode verification service. Captured status, identifiers, amount and currency must agree before the existing MongoDB settlement transaction can issue tickets. The API still validates checkout and webhook signatures. Refund reconciliation stays on the single maintenance API with its existing retry and idempotency rules. |

The system uses at-least-once delivery. A job is a signal to look for durable work. Queue IDs reduce duplicate dispatch, and MongoDB claims and provider identifiers keep replay safe after retries, an interrupted deletion, or loss of the Redis schedule. The worker uses a separate BullMQ consumer connection with indefinite reconnect and a bounded producer connection. Use one authenticated Redis primary with TCP, Pub/Sub, Lua scripts and `noeviction`, with TLS for remote access. Persist Redis data when available. Redis Cluster and hosted worker capacity are outside the verified topology.

An API limits concurrent new-hold transactions to half its MongoDB pool, with a FIFO backlog of up to 512 and a separate eight-second wait limit. This leaves room for admission, payments and reads during a burst. MongoDB remains the authority for contests between API processes. Synthetic simulation benchmarks use their original workload driver.

The worker's `/health` reports liveness and `/health/ready` reflects the MongoDB connection, BullMQ worker, and recent scheduler verification. Razorpay also requires the Redis notification transport. The endpoint is for local or internal probes. Structured logs include workflow name, job ID, attempts and a sanitized error code. The designated API process still owns queue admission and lifecycle jobs.

## Run locally

1. Copy `.env.compose.example` to `.env.compose` and supply three different random values of at least 32 characters. Keep the local file private.
2. Run `docker compose --env-file .env.compose config --quiet`, then `docker compose --env-file .env.compose up --build -d`.
3. Open [QueueTix locally](http://localhost:8080). The proxy serves the API at [localhost port 3000](http://localhost:3000/health/ready). Use `docker compose --env-file .env.compose ps` for the health of the two API processes, worker, replica set and Redis. The worker port stays on the Compose network.
4. Run `docker compose --env-file .env.compose down` to stop the stack. The MongoDB and Redis named volumes persist. The local topology uses mock payments, image uploads disabled, and container-only database ports. Existing simulation availability rules still apply.

The normal Windows npm workflow still works with `BACKGROUND_JOBS=legacy`. For development with a separate native or WSL Redis server, set `BACKGROUND_JOBS=bullmq` in the API and worker environment. Run the API normally, then run `npm run worker --workspace=server`. Tests use a disposable MongoDB replica set and fake Cloudinary and Razorpay providers. Start an isolated Redis instance and set `QUEUETIX_TEST_REDIS_URL=redis://127.0.0.1:16387`, then run `npm test --workspace=server -- background-process.test.js distributed-http.test.js distributed.test.js` for the multiprocess and Redis checks.

## Container verification

Docker Desktop ran the production images on Engine 29.10.1 against fresh project volumes. The frontend, Nginx proxy, both API instances, MongoDB, Redis and worker all reported healthy. The one-shot initializer exited successfully. Both API startup probes committed and read back a two-collection transaction. Redis reported `noeviction`. Upstream logs showed that ordinary requests reached both APIs and that the simulator root and child route reached the designated owner.

| Check                 | Observed outcome                                                                                                                                                                                                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Coordination          | Two clients joined through different APIs and received queue numbers 1 and 2. A stream on the replica received the maintenance API’s admission. Redis recorded attendee presence. Five joins shared one rate window and the sixth returned HTTP 429.                                    |
| Seat ownership        | Two admitted attendees requested the same seat through different APIs. One received HTTP 200, the other received HTTP 409, and MongoDB recorded one held seat.                                                                                                                          |
| Maintenance ownership | A second maintenance process returned HTTP 503 for readiness. Graceful shutdown released the original ownership record. A separate production-mode API with Redis disabled passed readiness and the transaction probe in its own disposable database.                                   |
| Worker recovery       | A job queued while the worker was stopped survived replacement. Submitting its ID twice produced one stored job. A synthetic storage adapter failed its first deletion and succeeded on retry. The worker retained the active image, removed the retired one and restored its schedule. |
| Browser booking       | Chrome loaded the static frontend, signed in as a demo guest and reached the waiting room through the proxy. The attendee received admission, held a seat, completed mock checkout and opened the issued QR ticket.                                                                     |

The payment reconciliation tests used an independent worker process and synthetic gateway responses. The container browser journey used mock checkout. The disposable containers exited with code zero and their project volumes were removed. Hosted infrastructure and live providers were outside this run.
