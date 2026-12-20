import { Schema, model, type Types } from 'mongoose';

export interface IService {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  name: string;
  description?: string;
  priceInPaise: number;
  durationMin: number;
  bufferMin: number; // cleanup time blocked after each appointment
  isActive: boolean;
}

const serviceSchema = new Schema<IService>(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: String,
    priceInPaise: { type: Number, required: true, min: 0 },
    durationMin: { type: Number, required: true, min: 5 },
    bufferMin: { type: Number, default: 0, min: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const Service = model<IService>('Service', serviceSchema);
