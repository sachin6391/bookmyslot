import bcrypt from 'bcryptjs';
import { Service } from '../models/Service';
import { Staff } from '../models/Staff';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import type { CreateStaffInput, UpdateStaffInput } from '../validators/catalog.validator';

async function assertServicesBelong(businessId: string, serviceIds: string[] | undefined) {
  if (!serviceIds?.length) return;
  const count = await Service.countDocuments({ _id: { $in: serviceIds }, businessId });
  if (count !== new Set(serviceIds).size) throw ApiError.badRequest('Some services do not belong to your business');
}

export const listStaff = (businessId: string) => Staff.find({ businessId }).sort({ name: 1 });

async function createStaffLogin(businessId: string, input: CreateStaffInput) {
  if (!input.password) return undefined;
  if (!input.email) throw ApiError.badRequest('Email is required to create a staff login');
  if (await User.exists({ email: input.email })) throw ApiError.conflict('Email is already registered');

  const user = await User.create({
    name: input.name,
    email: input.email,
    phone: input.phone,
    role: 'staff',
    businessId,
    passwordHash: await bcrypt.hash(input.password, 12),
  });
  return user._id;
}

export async function createStaff(businessId: string, input: CreateStaffInput) {
  await assertServicesBelong(businessId, input.serviceIds);
  const userId = await createStaffLogin(businessId, input);
  const { password: _password, ...fields } = input;
  return Staff.create({ ...fields, businessId, userId });
}

export async function updateStaff(businessId: string, id: string, input: UpdateStaffInput) {
  await assertServicesBelong(businessId, input.serviceIds);
  // workingHours: null means "go back to business hours"
  const { workingHours, ...rest } = input;
  const update =
    workingHours === null
      ? { $set: rest, $unset: { workingHours: 1 } }
      : { $set: workingHours ? { ...rest, workingHours } : rest };

  const staff = await Staff.findOneAndUpdate({ _id: id, businessId }, update, { new: true, runValidators: true });
  if (!staff) throw ApiError.notFound('Staff member not found');
  return staff;
}

export async function deactivateStaff(businessId: string, id: string) {
  const staff = await Staff.findOneAndUpdate({ _id: id, businessId }, { isActive: false }, { new: true });
  if (!staff) throw ApiError.notFound('Staff member not found');
  return staff;
}
