import { Service } from '../models/Service';
import { ApiError } from '../utils/ApiError';
import type { CreateServiceInput, UpdateServiceInput } from '../validators/catalog.validator';

// Every query includes businessId so one tenant can never read or change another tenant's data.

export const listServices = (businessId: string) => Service.find({ businessId }).sort({ name: 1 });

export const createService = (businessId: string, input: CreateServiceInput) =>
  Service.create({ ...input, businessId });

export async function updateService(businessId: string, id: string, input: UpdateServiceInput) {
  const service = await Service.findOneAndUpdate({ _id: id, businessId }, input, {
    new: true,
    runValidators: true,
  });
  if (!service) throw ApiError.notFound('Service not found');
  return service;
}

/** Soft delete: old bookings still reference the service. */
export async function archiveService(businessId: string, id: string) {
  const service = await Service.findOneAndUpdate({ _id: id, businessId }, { isActive: false }, { new: true });
  if (!service) throw ApiError.notFound('Service not found');
  return service;
}
