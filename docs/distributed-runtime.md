# Redis and the QueueTix runtime

## Decision

Use one Redis primary per environment and namespace. A single Express service codebase runs API instances with one designated maintenance process. Redis holds ephemeral attendee presence, atomic rate windows, immutable public layout cache entries and transient stream notifications. MongoDB owns the queue sequence, admission and every booking and payment transaction.

The queue controller's opening, recovery, cutoff and sweep jobs have process-local bookkeeping. A MongoDB ownership record rejects a second Redis-enabled maintenance process. Ownership has no automatic expiry because an old process could still be running a job after a lease expires. A graceful shutdown drains maintenance before releasing ownership. Crash recovery requires confirming the old process stopped before clearing its ownership record. API replicas can serve ordinary routes while the maintenance process is being replaced. The simulation worker stays on the designated process.

The public event detail read checks current visibility and fetches mutable event and organizer metadata from MongoDB on every request. A cache hit avoids fetching the published seat layout from MongoDB. Draft layouts and negative results are never cached. The published layout and prices are immutable through application routes. Publication uses the event ID and publication revision. Changing public metadata, images or lifecycle status takes effect from MongoDB. An offline layout repair must advance the revision or delete the exact layout key. Old versions expire naturally.

Redis stream notices relay confirmed writes. Clients obtain authoritative snapshots on reconnect, and a low-frequency resync repairs undetected message gaps. Redis loss disables distributed rate checks and queue presence decisions until coordination returns. Public layout reads can bypass the cache.

The two-instance test observed a warm cache hit without a MongoDB layout load on the receiving instance. The field omitted from the event query on a hit measures 471 serialized BSON bytes for the stock bus layout, 480 for cinema and 896 for concert. Public detail still queries MongoDB for current visibility. These figures describe the field projection. Hosted latency and throughput have not been measured.

## Keys and expiry

Keys and the notification channel use `qt:<namespace>:v1:`. Event and account identifiers have their canonical ObjectId spelling. Rate actors are hashed after the existing Express IP normalization or account lookup.

| Suffix                        | Lifetime and purpose                                                                                                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `layout:<eventId>:<revision>` | 300 seconds. Contains the published layout only. Concurrent misses for the same key share one MongoDB load per API process.                                                                                                        |
| `rate:<policy>:<actorHash>`   | 60 seconds for current policies, starting with the first hit. One Lua operation checks and updates the window. Policies with the existing 10,000-actor cap use a companion `rate:<policy>:active` deadline set.                    |
| `presence:<eventId>:<userId>` | 180 seconds after authenticated activity. Redis time measures 30 seconds connected and up to 45 seconds of disconnect protection.                                                                                                  |
| `streams:<eventId>:<userId>`  | A 35-second lease per stream. Renewing the lease every 15 seconds keeps the stream token alive without refreshing attendee activity. Last-stream closure marks the attendee disconnected.                                          |
| `presence:due`                | Deadline index for a bounded sweep of up to 256 overdue entries. Acknowledgement compares the original deadline so a fresh ping survives an overlapping sweep. Ordered admission still checks the live presence of each candidate. |
| `notifications`               | Pub/Sub channel for queue and seat change notices. The local origin receives one immediate notice and ignores its own echo.                                                                                                        |

## Failure behavior and monitoring

- `GET /health/redis` reports `disabled`, `ready` or `unavailable` and per-process layout hits, misses, errors and loads when configured. `/health/ready` returns 503 when configured Redis is unavailable. `/health` and `/health/db` keep their existing contracts. These health reads make no Redis calls.
- Two connections separate commands from subscriptions. Requests have a 500 ms command deadline. Startup waits up to 1.8 seconds for both connections and subscription. Reconnect attempts back off from 200 ms to a 5-second ceiling. Queued replay is disabled. A periodic ping detects a stalled connection. Redis transition logs contain status only.
- Redis-backed rate policies return `503 REDIS_UNAVAILABLE` during loss. The controller pauses queue ticks and sweeps. After reconnect, missing presence is protected for 45 seconds so a restart cannot immediately abandon waiters. Fresh activity can reconnect and become eligible during that window. Rate windows reset if Redis loses its state.
- Redis notification loss never rolls back a durable mutation. A detected transport interruption closes local queue and seat streams. Reconnect reads MongoDB and registers a fresh stream token. Open streams also resync every 60 seconds to cover a missed publication. MongoDB remains authoritative for the new snapshot, including seat ownership and the caller's pass.

## Local setup and tests

1. Start a disposable Redis 7.4 server on loopback with persistence disabled. Set `QUEUETIX_TEST_REDIS_URL=redis://127.0.0.1:16387` to run the Redis integration suites with `npm test --workspace=server`. The environment variable accepts only a loopback URL. Each run uses a unique namespace and a disposable MongoDB replica set. Shut down the disposable Redis after testing.
2. To use Redis in a local server, set `REDIS_URL` and `REDIS_NAMESPACE` in the private server environment. Leave both blank for compatibility with the existing single-process deployment. Start the API and check `/health/ready` and `/health/redis`.

## Deployment

Use one Redis primary with authenticated TCP access, TLS for remote connections, and a no-eviction policy. Redis Cluster is outside this design. The scripts use multiple keys per atomic operation. Select a provider whose command, connection and memory budgets suit the actual workload. Hosted capacity remains unmeasured.

Set the same `REDIS_URL` and `REDIS_NAMESPACE` across instances using the same MongoDB database. Use a distinct namespace for each environment. Keep `QUEUE_MAINTENANCE=true` on one designated process and set it to `false` on all API replicas. Route admin simulation calls to the maintenance process. Move off the existing single-process deployment together so a Redis-disabled process cannot run against the same live data.

After a graceful stop, the next maintenance process can claim ownership. Use stop-before-start for maintenance rollouts. After an unclean termination, verify the old process and its jobs are stopped. Inspect and conditionally delete the matching owner in the application's `qt_runtime` collection with `{ _id: "maintenance", owner: "<verified owner>" }`, then start the replacement. Automatic maintenance failover and hosted multi-instance verification remain outstanding. [Deployment runbook](deployment.md)

The optional BullMQ worker uses the same Redis primary under a separate job prefix. Its health and schedules are independent of the designated API's queue-maintenance ownership. [Worker workflows and Compose topology](background-processing.md)

## Optional Render Key Value with legacy jobs

The catalogue works without Redis. For a single Render API, shared rate limits, presence, caching and notifications can use Redis while the API retains image cleanup and payment reconciliation. No BullMQ worker or Vercel change is required.

Use the same workspace and region as the API. In [Render Key Value](https://render.com/docs/key-value), select `noeviction`, keep external access closed, enable internal authentication and copy the resulting internal URL into the Render API's secret settings.

```dotenv
REDIS_URL=<authenticated internal connection URL>
REDIS_NAMESPACE=queuetix-prod
QUEUE_MAINTENANCE=true
BACKGROUND_JOBS=legacy
```

[Render pricing](https://render.com/pricing) lists 25 MB and 50 connections on Free. One API uses two connections. [Free instances](https://render.com/docs/free) are limited to one per workspace and lose all keys on restart. MongoDB retains bookings and queue order. Rate windows reset and presence must refresh. Monitor memory and actual writes because `noeviction` can reject writes even when a ping succeeds. Avoid relying on this tier for durable jobs. API sleep still pauses background work.

Use the stop-before-start procedure above for activation, updates and rollback. An overlapping replacement can fail to claim the MongoDB maintenance lock. If exclusive ownership cannot be ensured, leave Redis disabled. After activation check `/health/redis` for `ready`, `/health/ready` for HTTP 200, then exercise queue entry and SSE reconnection. To revert, drain the owner, remove both Redis variables and restart one legacy API.
