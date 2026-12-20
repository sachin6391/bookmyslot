import { Holiday } from '../models/Holiday';
import { Staff } from '../models/Staff';
import { ApiError } from '../utils/ApiError';
import type { CreateHolidayInput } from '../validators/catalog.validator';

export function listHolidays(businessId: string, from?: string) {
  const filter = from ? { businessId, date: { $gte: from } } : { businessId };
  return Holiday.find(filter).sort({ date: 1 }).populate('staffId', 'name');
}

export async function createHoliday(businessId: string, input: CreateHolidayInput) {
  if (input.staffId && !(await Staff.exists({ _id: input.staffId, businessId }))) {
    throw ApiError.badRequest('Staff member not found');
  }
  return Holiday.create({ ...input, staffId: input.staffId ?? null, businessId });
}

export async function deleteHoliday(businessId: string, id: string) {
  const deleted = await Holiday.findOneAndDelete({ _id: id, businessId });
  if (!deleted) throw ApiError.notFound('Holiday not found');
}
