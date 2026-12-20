import { DateTime } from 'luxon';
import { Types } from 'mongoose';
import { Booking } from '../models/Booking';
import { Business } from '../models/Business';
import { ApiError } from '../utils/ApiError';

interface FacetResult {
  revenueByDay: { _id: string; revenue: number; bookings: number }[];
  busiestHours: { _id: number; bookings: number }[];
  topServices: { _id: Types.ObjectId; name: string; bookings: number; revenue: number }[];
  totals: { revenue: number; bookings: number }[];
}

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
 * Revenue is counted on the day the booking was made (when money came in);
 * busiest hours use the appointment start time.
 */
export async function getDashboardStats(businessId: string, days: number) {
  const business = await Business.findById(businessId).select('timezone');
  if (!business) throw ApiError.notFound('Business not found');
  const tz = business.timezone;
  const from = DateTime.now().setZone(tz).startOf('day').minus({ days: days - 1 });

  const [facets] = await Booking.aggregate<FacetResult>([
    { $match: { businessId: new Types.ObjectId(businessId), status: 'confirmed', createdAt: { $gte: from.toJSDate() } } },
    {
      $facet: {
        revenueByDay: [
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: tz } },
              revenue: { $sum: '$priceInPaise' },
              bookings: { $sum: 1 },
            },
          },
        ],
        busiestHours: [{ $group: { _id: { $hour: { date: '$startAt', timezone: tz } }, bookings: { $sum: 1 } } }],
        topServices: [
          { $group: { _id: '$serviceId', bookings: { $sum: 1 }, revenue: { $sum: '$priceInPaise' } } },
          { $sort: { bookings: -1, revenue: -1 } },
          { $limit: 5 },
          { $lookup: { from: 'services', localField: '_id', foreignField: '_id', as: 'service' } },
          { $project: { bookings: 1, revenue: 1, name: { $ifNull: [{ $first: '$service.name' }, 'Deleted service'] } } },
        ],
        totals: [{ $group: { _id: null, revenue: { $sum: '$priceInPaise' }, bookings: { $sum: 1 } } }],
      },
    },
  ]);

  const upcoming = await Booking.countDocuments({ businessId, status: 'confirmed', startAt: { $gte: new Date() } });
  const totals = facets?.totals[0] ?? { revenue: 0, bookings: 0 };

  return {
    timezone: tz,
    days,
    totals: {
      revenue: totals.revenue,
      bookings: totals.bookings,
      upcoming,
      averageTicket: totals.bookings ? Math.round(totals.revenue / totals.bookings) : 0,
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
