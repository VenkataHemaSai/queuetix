import { randomUUID } from "node:crypto";

export async function claimMaintenance(connection) {
  const locks = connection.collection("qt_runtime");
  const _id = "maintenance";
  const owner = randomUUID();
  const writeConcern = { w: "majority" };
  try {
    await locks.insertOne(
      { _id, owner, startedAt: new Date() },
      { writeConcern },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    throw Object.assign(new Error("Queue maintenance already has an owner."), {
      code: "QUEUE_MAINTENANCE_OWNED",
    });
  }
  return () => locks.deleteOne({ _id, owner }, { writeConcern });
}
