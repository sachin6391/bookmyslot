import { DateTime } from 'luxon';
import { Types } from 'mongoose';
import { Booking } from '../models/Booking';
import { Business } from '../models/Business';
import { ApiError } from '../utils/ApiError';

interface FacetResult {
  revenueByDay: { _id: string; revenue: number; bookings: number }[];
  busiestHours: { _id: number; bookings: number }[];
  topServices: { _id: Types.ObjectId; name: string; bookings: number; revenue: number }[];
  totals: { revenue: number; bookings: number; confirmedRevenue: number; cancellationRevenue: number }[];
}

const isConfirmed = { $eq: ['$status', 'confirmed'] };

/**
 * Money the business keeps from a booking, in paise:
 * - confirmed: the full price;
 * - cancelled after payment: the price minus the refund (the late-cancel fee). A pending or failed
 *   refund is still owed to the customer, so it is subtracted too.
 */
const keptRevenue = {
  $cond: [
    isConfirmed,
    '$priceInPaise',
    {
      $cond: [
        { $ifNull: ['$paidAt', false] },
        { $max: [0, { $subtract: ['$priceInPaise', { $ifNull: ['$refund.amountInPaise', 0] }] }] },
        0,
      ],
    },
  ],
};

/** Fill missing days with zeros so the time axis is continuous. */
function fillDays(rows: FacetResult['revenueByDay'], from: DateTime, days: number) {
  const byDay = new Map(rows.map((r) => [r._id, r]));
  return Array.from({ length: days }, (_, i) => {
    const date = from.plus({ days: i }).toISODate()!;
    const row = byDay.get(date);
    return { date, revenue: row?.revenue ?? 0, bookings: row?.bookings ?? 0 };
  });
}

function fillHours(rows: FacetResult['busiestHours']) {
  const byHour = new Map(rows.map((r) => [r._id, r.bookings]));
  return Array.from({ length: 24 }, (_, hour) => ({ hour, bookings: byHour.get(hour) ?? 0 }));
}

/**
 * Dashboard stats for the last `days` days, in the business timezone.
 * Revenue is counted on the day the booking was made (when money came in) and includes the
 * fee kept from late cancellations; booking counts, busiest hours and the average ticket use
 * confirmed bookings only.
 */
export async function getDashboardStats(businessId: string, days: number) {
  const business = await Business.findById(businessId).select('timezone');
  if (!business) throw ApiError.notFound('Business not found');
  const tz = business.timezone;
  const from = DateTime.now().setZone(tz).startOf('day').minus({ days: days - 1 });

  const [facets] = await Booking.aggregate<FacetResult>([
    {
      $match: {
        businessId: new Types.ObjectId(businessId),
        status: { $in: ['confirmed', 'cancelled'] },
        createdAt: { $gte: from.toJSDate() },
      },
    },
    { $addFields: { kept: keptRevenue, confirmedCount: { $cond: [isConfirmed, 1, 0] } } },
    { $match: { $or: [{ status: 'confirmed' }, { kept: { $gt: 0 } }] } },
    {
      $facet: {
        revenueByDay: [
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: tz } },
              revenue: { $sum: '$kept' },
              bookings: { $sum: '$confirmedCount' },
            },
          },
        ],
        busiestHours: [{ $match: { status: 'confirmed' } }, { $group: { _id: { $hour: { date: '$startAt', timezone: tz } }, bookings: { $sum: 1 } } }],
        topServices: [
          { $group: { _id: '$serviceId', bookings: { $sum: '$confirmedCount' }, revenue: { $sum: '$kept' } } },
          { $sort: { bookings: -1, revenue: -1 } },
          { $limit: 5 },
          { $lookup: { from: 'services', localField: '_id', foreignField: '_id', as: 'service' } },
          { $project: { bookings: 1, revenue: 1, name: { $ifNull: [{ $first: '$service.name' }, 'Deleted service'] } } },
        ],
        totals: [
          {
            $group: {
              _id: null,
              revenue: { $sum: '$kept' },
              bookings: { $sum: '$confirmedCount' },
              confirmedRevenue: { $sum: { $cond: [isConfirmed, '$kept', 0] } },
              cancellationRevenue: { $sum: { $cond: [isConfirmed, 0, '$kept'] } },
            },
          },
        ],
      },
    },
  ]);

  const upcoming = await Booking.countDocuments({ businessId, status: 'confirmed', startAt: { $gte: new Date() } });
  const totals = facets?.totals[0] ?? { revenue: 0, bookings: 0, confirmedRevenue: 0, cancellationRevenue: 0 };

  return {
    timezone: tz,
    days,
    totals: {
      revenue: totals.revenue,
      bookings: totals.bookings,
      cancellationRevenue: totals.cancellationRevenue,
      upcoming,
      averageTicket: totals.bookings ? Math.round(totals.confirmedRevenue / totals.bookings) : 0,
    },
    revenueByDay: fillDays(facets?.revenueByDay ?? [], from, days),
    busiestHours: fillHours(facets?.busiestHours ?? []),
    topServices: (facets?.topServices ?? []).map((s) => ({
      serviceId: s._id.toString(),
      name: s.name,
      bookings: s.bookings,
      revenue: s.revenue,
    })),
  };
}
