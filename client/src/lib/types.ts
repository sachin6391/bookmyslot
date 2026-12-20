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
