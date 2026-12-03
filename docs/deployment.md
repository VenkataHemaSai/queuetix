# Deploying QueueTix M6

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
