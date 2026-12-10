import { withTxn } from "../../lib/db.js";
import { createAdmission } from "./admission.js";
import { createHolds } from "./holds.js";
import { createCheckout } from "./checkout.js";
import { createIntegrity } from "./integrity.js";
import { createInventory } from "./inventory.js";
import { createHoldQueue } from "./hold-capacity.js";

export function createBooking(options) {
  const context = { ...options, transaction: (work) => withTxn(work, options) };
  const admission = createAdmission(context);
  const holds = createHolds({ ...context, activePass: admission.activePass });
  const claimQueue = options.simulation
    ? null
    : createHoldQueue(options.connection.getClient().options.maxPoolSize);
  const createHold = claimQueue
    ? (...args) => claimQueue(() => holds.createHold(...args))
    : holds.createHold;
  const checkout = createCheckout({ ...context, retireHold: holds.retireHold });
  return {
    ...admission,
    ...holds,
    createHold,
    ...checkout,
    ...createInventory({ ...context, activePass: admission.activePass }),
    verifyEventIntegrity: createIntegrity(context),
  };
}
