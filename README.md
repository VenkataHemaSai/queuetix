# QueueTix

[Live application](https://queuetix.vercel.app/) · [Load-test report](docs/load-test-report.md) · [Architecture](docs/architecture.md)

QueueTix is a reserved-seat ticketing application for high-demand sales. When many attendees want the same seat, the waiting room controls who can enter the sale, MongoDB decides who owns the seat, and payment confirmation determines when a ticket can be issued.

## From waiting room to entry

1. **Join the sale.** At opening, a seeded shuffle orders the frozen lobby. Later arrivals join at the tail. The controller admits connected attendees in number order within the pass and inventory limits. Authenticated server-sent events (SSE) deliver updates. Reconnecting clients read their persisted position and deadlines.
2. **Reserve seats.** Attendees choose from cinema, bus or concert layouts. A MongoDB transaction checks the admission pass, quota and seat ownership. Holds default to five minutes. Replacing a hold preserves its deadline.
3. **Pay and collect tickets.** Mock checkout and Razorpay Test Mode share the settlement rules. The Razorpay path verifies capture, order, amount and currency. A successful transaction sells the owned seats and issues one signed QR ticket per seat. Attendees can download a PDF from their wallet.
4. **Run the event.** Organizers publish events with seating, pricing and photography. Operations reports queue length, active admissions, inventory and integrity. Assigned staff redeem each signed ticket atomically. Admins can run a separately isolated simulation.

## Architecture

The live application uses React, Vite and Tailwind on Vercel, one Express service on Render and a MongoDB replica set on Atlas through Mongoose. Google sign-in, Cloudinary event photography and Razorpay Test Mode integrate at the application boundary. The free hosted configuration uses process-local coordination and legacy maintenance jobs.

The local Docker deployment exercises a second topology with the same API codebase:

```mermaid
flowchart LR
  Browser --> UI["React static frontend"]
  Browser --> Proxy["Nginx API proxy"]
  Proxy --> A["API · maintenance owner"]
  Proxy --> B["API · replica"]
  A & B --> DB[("MongoDB replica set")]
  A & B <--> R[("Redis primary")]
  R <--> W["BullMQ worker"]
  W --> DB
```

Redis shares rate limits, short-lived attendee presence, immutable layout cache entries and Pub/Sub notices. MongoDB stores queue numbers, holds, orders and ticket ownership. One designated API advances the queue. After an unclean shutdown, an operator confirms the old owner has stopped before releasing its lock.

The optional BullMQ worker reconciles due Razorpay Test Mode orders and cleans up retired image assets. Jobs use bounded retries and at-least-once delivery. Workers recheck durable MongoDB state and asset ownership on replay. Refund reconciliation stays on the maintenance API. [Redis coordination](docs/distributed-runtime.md) · [Worker recovery and container topology](docs/background-processing.md)

## Measured local results

| Workload                                        | Observed result                                                                                                                                                                                                      |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 200 concurrent requests for one seat            | One successful hold and 199 seat conflicts.                                                                                                                                                                          |
| 5,000 service-level users                       | 250 buyers, 500 sold seats and 500 tickets in 235.61 seconds. The service recorded 1,125 conflicts in 1,375 hold attempts. All five service fixtures passed inventory integrity with zero queue-ordering violations. |
| 500 authenticated HTTP users on one loopback IP | 100 simultaneous SSE streams. Five joins succeeded, 495 received the expected HTTP 429, and a disconnected stream recovered its stored queue number.                                                                 |

The service simulation calls the domain services directly. The HTTP workload exercises the network stack and rate limits. Hosted throughput and capacity remain unmeasured. [Raw evidence and reproduction commands](docs/load-test-report.md)

![Local admin simulator showing a completed synthetic sale](docs/evidence/admin-demo.png)

## Run locally

Use Node 22.12+ and npm. Configure the workspace environment files below, then run from the repository root:

```sh
npm ci
npm run dev
```

Copy [server/.env.example](server/.env.example) and [client/.env.example](client/.env.example) to the corresponding workspace's `.env`. Set `MONGODB_URI` to a disposable replica set, `CLIENT_ORIGIN=http://localhost:5173` and `VITE_API_URL=http://localhost:3000`. Generate three independent random server values of at least 32 characters for `JWT_SECRET`, `QR_HMAC_SECRET` and `PAYMENT_WEBHOOK_SECRET`. Demo attendee login and mock checkout work without provider credentials. Open [the frontend](http://localhost:5173) or [the smoke checks](http://localhost:5173/smoke).

### Docker Compose

Copy `.env.compose.example` to `.env.compose` and supply the three random values described above. The following commands build the frontend, proxy, two API replicas, worker, Redis and a single-member MongoDB replica set:

```sh
docker compose --env-file .env.compose config --quiet
docker compose --env-file .env.compose up --build -d --wait
docker compose --env-file .env.compose ps -a
```

Open [the container frontend](http://localhost:8080) or [API readiness](http://localhost:3000/health/ready). The local defaults use mock payments and disable external image storage. Stop with `docker compose --env-file .env.compose down`. The named volumes retain local data.

## Verification and deployment

The release passed **160 server tests and 78 client tests**. In Docker, seven services reported healthy and the MongoDB initializer exited successfully. Chrome completed a mock purchase and displayed the ticket QR. Two API containers shared admission and rate limits, and a recovered BullMQ job retried a failed synthetic deletion. [Container verification results](docs/background-processing.md#container-verification)

Run `npm test`, `npm run lint`, `npm run format:check`, `npm run build` and `npm audit --omit=dev`. Server tests create disposable MongoDB replica sets. For full distributed coverage, provide a dedicated local Redis instance in `QUEUETIX_TEST_REDIS_URL`. [Integration test setup](docs/background-processing.md)

The existing Vercel and Render deployment can keep Redis disabled and `BACKGROUND_JOBS=legacy`. Free services can sleep. Hosted multi-instance routing, worker capacity, webhook delivery, end-to-end refund reconciliation, physical scanning and dedicated screen-reader testing require separate verification. [Deployment settings, checks and rollback](docs/deployment.md)

[Preview the fictional event catalogue](docs/demo-catalogue.md) with `node scripts/seed.js preview`. The preview uses disposable data and mock payments.
