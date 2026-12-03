import { randomUUID } from "node:crypto";
import { Schema } from "mongoose";

export const favouriteSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true },
    eventId: { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
favouriteSchema.index({ userId: 1, eventId: 1 }, { unique: true });
favouriteSchema.index({ userId: 1, createdAt: -1, _id: -1 });

export const organizerProfileSchema = new Schema({
  ownerId: { type: Schema.Types.ObjectId, required: true, unique: true },
  publicId: {
    type: String,
    required: true,
    unique: true,
    default: () => randomUUID(),
  },
  displayName: { type: String, required: true },
  bio: { type: String, default: "" },
  website: { type: String, default: "" },
});

export const imageAssetSchema = new Schema({
  eventId: { type: Schema.Types.ObjectId, required: true },
  publicId: { type: String, required: true, unique: true },
  state: {
    type: String,
    enum: ["pending", "active", "retired"],
    required: true,
  },
  retryAt: Date,
  lease: String,
});
imageAssetSchema.index({ state: 1, retryAt: 1 });
