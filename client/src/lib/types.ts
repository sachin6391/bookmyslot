export type Role = "owner" | "staff" | "customer";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  businessId?: string;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
}

export interface WorkingDay {
  day: number;
  isOpen: boolean;
  start: string;
  end: string;
}

export interface Business {
  _id: string;
  name: string;
  slug: string;
  category: "salon" | "gym" | "consultant" | "other";
  description?: string;
  phone?: string;
  address?: string;
  timezone: string;
  currency: string;
  slotIntervalMin: number;
  minNoticeMin: number;
  bookingWindowDays: number;
  freeCancelHours: number;
  lateCancelRefundPercent: number;
  workingHours: WorkingDay[];
}

export interface Service {
  _id: string;
  name: string;
  description?: string;
  priceInPaise: number;
  durationMin: number;
  bufferMin: number;
  isActive: boolean;
}

export interface Staff {
  _id: string;
  name: string;
  email?: string;
  phone?: string;
  serviceIds: string[];
  workingHours?: WorkingDay[];
  isActive: boolean;
}

export interface Holiday {
  _id: string;
  date: string;
  staffId: { _id: string; name: string } | null;
  reason?: string;
}

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export type BookingStatus = "pending_payment" | "confirmed" | "cancelled" | "failed" | "expired";
export type RefundStatus = "pending" | "processed" | "failed";

export interface Booking {
  _id: string;
  businessId: string | { _id: string; name: string; slug: string; timezone: string };
  serviceId: { _id: string; name: string; durationMin: number } | null;
  staffId: { _id: string; name: string } | null;
  customer: { name: string; email: string; phone?: string };
  startAt: string;
  endAt: string;
  status: BookingStatus;
  priceInPaise: number;
  paidAt?: string;
  rescheduleCount?: number;
  refund?: { status: RefundStatus; amountInPaise: number };
  createdAt: string;
}

export interface DashboardStats {
  timezone: string;
  days: number;
  totals: { revenue: number; cancellationRevenue: number; bookings: number; upcoming: number; averageTicket: number };
  revenueByDay: { date: string; revenue: number; bookings: number }[];
  busiestHours: { hour: number; bookings: number }[];
  topServices: { serviceId: string; name: string; bookings: number; revenue: number }[];
}
