import { Schema, model, type Types } from 'mongoose';

export const ROLES = ['owner', 'staff', 'customer'] as const;
export type Role = (typeof ROLES)[number];

export interface IUser {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  businessId?: Types.ObjectId;
  phone?: string;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', index: true },
    phone: { type: String, trim: true },
  },
  { timestamps: true },
);

export const User = model<IUser>('User', userSchema);
