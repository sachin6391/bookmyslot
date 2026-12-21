import { DateTime } from 'luxon';
import { Business } from '../models/Business';
import { Holiday } from '../models/Holiday';
import { Staff } from '../models/Staff';
import { ApiError } from '../utils/ApiError';
import type { CreateHolidayInput } from '../validators/catalog.validator';

export function listHolidays(businessId: string, from?: string) {
  const filter = from ? { businessId, date: { $gte: from } } : { businessId };
  return Holiday.find(filter).sort({ date: 1 }).populate('staffId', 'name');
}

export async function createHoliday(businessId: string, input: CreateHolidayInput) {
  const business = await Business.findById(businessId).select('timezone');
  if (!business) throw ApiError.notFound('Business not found');
  // Compare calendar days in the business timezone: closing a day that is already over does nothing useful.
  const today = DateTime.now().setZone(business.timezone).toISODate()!;
  if (input.date < today) throw ApiError.badRequest('Validation failed', { date: ['Pick today or a later date'] });
  if (input.staffId && !(await Staff.exists({ _id: input.staffId, businessId }))) {
    throw ApiError.badRequest('Validation failed', { staffId: ['Staff member not found'] });
  }
  try {
    return await Holiday.create({ ...input, staffId: input.staffId ?? null, businessId });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw ApiError.conflict('This day is already closed for them');
    throw err;
  }
}

export async function deleteHoliday(businessId: string, id: string) {
  const deleted = await Holiday.findOneAndDelete({ _id: id, businessId });
  if (!deleted) throw ApiError.notFound('Holiday not found');
}
