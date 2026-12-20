import { Schema, model, type Types } from 'mongoose';

export interface IWebhookEvent {
  _id: Types.ObjectId;
  eventId: string;
  event: string;
  processedAt?: Date;
  createdAt: Date;
}

const webhookEventSchema = new Schema<IWebhookEvent>(
  {
    eventId: { type: String, required: true, unique: true },
    event: { type: String, required: true },
    processedAt: Date,
  },
  { timestamps: true },
);

// Razorpay retries for about 24 hours; keep records for 30 days.
webhookEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export const WebhookEvent = model<IWebhookEvent>('WebhookEvent', webhookEventSchema);
