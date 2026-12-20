import type { IBooking } from '../models/Booking';

// Side effects after a booking changes state (live dashboard + reminders) — wired up in Phase 5.
export async function onBookingConfirmed(_booking: IBooking): Promise<void> {}
export async function onBookingCancelled(_booking: IBooking): Promise<void> {}
