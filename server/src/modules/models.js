import {
  favouriteSchema,
  organizerProfileSchema,
  imageAssetSchema,
} from "./events/content.models.js";
import { userSchema } from "./auth/user.model.js";
import { eventSchema } from "./events/event.model.js";
import { seatSchema } from "./events/seat.model.js";
import { bookingSchemas } from "./booking/models.js";
import { queueEntrySchema } from "./queue/model.js";
import { paymentGatewaySchemas } from "./payments/models.js";

export async function initializeModels(connection) {
  const models = {
    Favourite: connection.model("Favourite", favouriteSchema),
    OrganizerProfile: connection.model(
      "OrganizerProfile",
      organizerProfileSchema,
    ),
    ImageAsset: connection.model("ImageAsset", imageAssetSchema),
    User: connection.model("User", userSchema),
    Event: connection.model("Event", eventSchema),
    Seat: connection.model("Seat", seatSchema),
    QueueEntry: connection.model(
      "QueueEntry",
      queueEntrySchema,
      "queueEntries",
    ),
    ...Object.fromEntries(
      Object.entries({ ...bookingSchemas, ...paymentGatewaySchemas }).map(
        ([name, schema]) => [
          name,
          connection.model(
            name,
            schema,
            name === "Quota" ? "userQuotas" : undefined,
          ),
        ],
      ),
    ),
  };
  await Promise.all(Object.values(models).map((model) => model.init()));
  return models;
}
