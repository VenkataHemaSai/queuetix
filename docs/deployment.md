# Deploying QueueTix

## Render API

Keep the repository root as the service root. Build with `npm ci --omit=dev --workspace=server && npm run build --workspace=server` and start with `npm run start --workspace=server`. Use Node 22.12 or newer and let Render supply `PORT`. Configure `/health/ready` as the health check.

| Render variable                                                        | Value                                                                                                                                                              |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                                                             | `production`                                                                                                                                                       |
| `CLIENT_ORIGIN`                                                        | Stable production Vercel HTTPS origin, with no path or trailing slash                                                                                              |
| `MONGODB_URI`                                                          | Existing private Atlas replica-set URI for the production database                                                                                                 |
| `JWT_SECRET`, `QR_HMAC_SECRET`, `PAYMENT_WEBHOOK_SECRET`               | Keep the existing server-only values so sessions, signed tickets and mock callback authentication retain their keys                                                |
| `GOOGLE_CLIENT_ID`                                                     | Existing Google OAuth web client ID, matching Vercel                                                                                                               |
| `TRUST_PROXY_HOPS`                                                     | Preserve the verified production proxy count. The application defaults to `0` and accepts `0`–`2`. Recheck the client IP and rate limit if the proxy path changes. |
| `ENABLE_DEV_TOOLS`                                                     | `false`                                                                                                                                                            |
| `PAYMENT_PROVIDER`                                                     | Preserve `razorpay` for the deployed Test Mode integration                                                                                                         |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`    | Existing Test Mode values. Keep the webhook at `https://queuetix-api.onrender.com/payments/razorpay/webhook`.                                                      |
| `ENABLE_EVENT_IMAGES`                                                  | `true`                                                                                                                                                             |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Copy from the intended Cloudinary product environment under Settings → API Keys. Set all three in Render.                                                          |

The server builds additive indexes at startup, including event discovery and image cleanup indexes. Confirm the database user can create indexes and collections in the application database. Check readiness and the sanitized startup log before traffic. A conflicting Atlas text index can prevent readiness. Investigate the conflict before making schema changes. Existing events remain readable without a migration.

## Vercel client

Keep the `client` root, workspace sources outside the root enabled, `npm ci --include=dev --workspace=@queuetix/client` as Install Command, `npm run build --workspace=@queuetix/client` as Build Command and `dist` as Output Directory. Keep `VITE_API_URL` on the stable Render HTTPS origin, `VITE_GOOGLE_CLIENT_ID` matched to Render and `VITE_DEV_TOOLS=false`. M6 uses the existing Vercel configuration. Cloudinary signs requests on the server and serves public images over HTTPS.

## Hosted verification

1. Check `/health/ready`, the cached Atlas transaction result at `/health/db` and all browser smoke checks, including incremental SSE. Confirm an unlisted browser origin fails CORS.
2. Sign in with Google and check attendee, organizer, staff and admin access. Confirm existing events and purchased tickets still render.
3. Use a designated disposable fixture in an authorized test environment to verify cover and gallery uploads, reload, replacement, removal, Cloudinary delivery and cleanup. Check the exact retired asset IDs in Cloudinary. A backup placeholder can persist after the live asset is deleted. Record delivery and cleanup separately. [Cloudinary asset lookup](https://cloudinary.com/documentation/upload_images)
4. Walk through discovery, queue reconnect, hold, Razorpay Test Mode checkout, ticket wallet and PDF. Verify webhook delivery and resulting order state independently. Scan the fixture PDF on a physical phone, then confirm a repeated scan is rejected.
5. Check inventory and integrity in Operations, and verify keyboard focus and screen-reader announcements in booking and scanning. Run the admin simulator in its existing isolated demo environment.

## Optional Redis rollout

The release was exercised locally with a production-mode API, no Redis URL and `BACKGROUND_JOBS=legacy`. Both readiness and the startup transaction probe passed. Keeping the existing single Render API and Vercel frontend requires no additional service or environment change.

The current single-process setup works with `REDIS_URL` and `REDIS_NAMESPACE` blank and `QUEUE_MAINTENANCE=true`. To enable Redis, set the server-only variables and follow the single-maintenance-process rollout. Verify `/health/redis`, shared rate windows and authenticated cross-instance streams before adding traffic. [Redis configuration and recovery](distributed-runtime.md)

## Optional background worker rollout

The free single-instance path can keep `BACKGROUND_JOBS=legacy`. A Render Background Worker needs paid compute, and the free web service cannot scale beyond one instance. Free Render Key Value can lose its contents on restart. Start with the local Compose stack to verify the topology before approving a hosted plan. [Render free limits](https://render.com/docs/free) · [Render compute plans](https://render.com/docs/compute-plans)

1. Prepare one Redis primary with TCP authentication, TLS for remote connections, Lua and Pub/Sub support, and a `noeviction` policy. Give the API and worker the same `REDIS_URL`, `REDIS_NAMESPACE` and Atlas `MONGODB_URI`.
2. Prepare the worker with `BACKGROUND_JOBS=bullmq`, `QUEUE_MAINTENANCE=false`, `WORKER_CONCURRENCY=2`, and internal `WORKER_PORT=3001`. Give it the same `NODE_ENV`, `CLIENT_ORIGIN`, signing secrets and active Cloudinary and Razorpay Test Mode configuration as the API. Install the server workspace and use `npm run worker --workspace=server` as its start command.
3. For cutover, stop and drain the existing legacy maintenance API first. Then start the worker and check its internal readiness and structured logs. Set `BACKGROUND_JOBS=bullmq` consistently on the API processes before starting them. Keep `QUEUE_MAINTENANCE=true` on exactly one API and `false` on the others. Route admin simulation requests to the maintenance API. Keep the existing Vercel API origin pointed at the public router.
4. Verify both API readiness endpoints, the worker and a controlled fixture. Check that one assigned job completes, that an interrupted job recovers, and that booking and ticket states agree across two API instances. Production capacity and hosted replica routing require their own measurement.

For rollback, stop and drain the worker before restarting the maintenance API in `BACKGROUND_JOBS=legacy`. Apply the same mode to all API replicas. If removing Redis entirely, stop the replicas and restart a single maintenance API with both Redis variables blank. Preserve MongoDB image and payment records. If maintenance died uncleanly, follow the exact-owner recovery procedure before starting another maintenance API. [Worker behavior and local topology](background-processing.md) · [Maintenance recovery](distributed-runtime.md)
