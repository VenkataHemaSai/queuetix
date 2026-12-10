import express, { Router } from "express";
import { HttpError } from "../lib/http.js";
import { authRoutes, requireSession } from "./auth/auth.routes.js";
import { createAuthService } from "./auth/auth.service.js";
import { eventRoutes } from "./events/event.routes.js";
import { createEventService } from "./events/event.service.js";
import { contentRoutes } from "./events/content.routes.js";
import { createEventImages } from "./events/images.js";
import { imageRoutes } from "./events/images.routes.js";
import { createBooking } from "./booking/index.js";
import { bookingRoutes, bookingWebhooks } from "./booking/routes.js";
import { queueRoutes } from "./queue/routes.js";
import { dashboardRoutes } from "./operations/dashboard.js";
import { scannerRoutes } from "./operations/scanner.js";
import { simulationRoutes } from "./simulation/admin.js";
import { createRazorpay } from "./payments/razorpay.js";
import { razorpayRoutes, registerRazorpayWebhook } from "./payments/routes.js";

export function featureRoutes(
  {
    models,
    connection,
    env,
    verifyGoogle,
    booking: initializedBooking,
    queue,
    razorpay,
    simulations,
    images,
    imageProvider,
    redis,
    layoutCache,
  },
  clock,
) {
  const router = Router();
  const bookingConfigured =
    models && env.paymentWebhookSecret && env.qrHmacSecret;
  const devTools =
    bookingConfigured && env.nodeEnv === "development" && env.enableDevTools;
  if (!devTools)
    router.all("/dev/issue-pass", () => {
      throw new HttpError(404, "NOT_FOUND", "Endpoint not found.");
    });
  if (!models) {
    router.use(
      [
        "/auth",
        "/me",
        "/events",
        "/organizer",
        "/organizers",
        "/admin/events",
        "/admin/organizers",
        "/manage/events",
        "/orders",
        "/tickets",
        "/payments",
        "/stream",
        "/staff",
        "/operations",
      ],
      () => {
        throw new HttpError(
          503,
          "DB_UNAVAILABLE",
          "The service is temporarily unavailable. Try again shortly.",
        );
      },
    );
    return router;
  }
  const booking =
    bookingConfigured &&
    (initializedBooking ??
      createBooking({ ...models, connection, clock, ...env }));
  const mock =
    booking && bookingWebhooks(router, booking, env.paymentWebhookSecret);
  const gateway =
    booking &&
    env.paymentProvider === "razorpay" &&
    env.razorpay &&
    (razorpay ??
      createRazorpay({ models, booking, clock, config: env.razorpay }));
  if (gateway) registerRazorpayWebhook(router, gateway);
  router.use(express.json({ limit: "24kb" }));
  const auth = createAuthService({
    User: models.User,
    clock,
    ...env,
    verifyGoogle,
  });
  const session = requireSession(auth);
  router.use(authRoutes(auth, session, redis));
  router.use(simulationRoutes(simulations, auth));
  const events = createEventService({
    ...models,
    connection,
    clock,
    layoutCache,
  });
  router.use(contentRoutes(models, events, session));
  router.use(
    imageRoutes(
      images ??
        createEventImages({
          ...models,
          connection,
          clock,
          provider: imageProvider,
        }),
      session,
      clock,
      redis,
    ),
  );
  router.use(eventRoutes(events, session));
  if (booking) {
    router.use(
      bookingRoutes(
        booking,
        session,
        mock,
        devTools,
        clock,
        models,
        Boolean(gateway),
        redis,
      ),
    );
    router.use(
      scannerRoutes({
        models,
        clock,
        session,
        qrHmacSecret: env.qrHmacSecret,
        redis,
      }),
    );
  }
  if (gateway)
    router.use(razorpayRoutes(gateway, booking, session, clock, redis));
  if (booking && queue) router.use(queueRoutes(queue, booking, session, redis));
  if (booking && queue)
    router.use(
      dashboardRoutes({ models, booking, queue, clock, session, redis }),
    );
  return router;
}
