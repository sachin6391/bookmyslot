import type { Request, Response } from 'express';
import * as bookingService from '../services/booking.service';
import * as refundService from '../services/refund.service';
import { parse } from '../utils/validate';
import {
  listBookingsQuerySchema,
  rescheduleBookingSchema,
  rescheduleSlotsQuerySchema,
} from '../validators/booking.validator';
import { idParam } from '../validators/common';

export async function list(req: Request, res: Response) {
  const q = parse(listBookingsQuerySchema, req.query);
  res.json({ bookings: await bookingService.listBookings(req.user!, q) });
}

export async function mine(req: Request, res: Response) {
  res.json({ bookings: await bookingService.myBookings(req.user!.id) });
}

export async function cancel(req: Request, res: Response) {
  const { id } = parse(idParam, req.params);
  res.json({ booking: await bookingService.cancelBooking(req.user!, id) });
}

export async function retryRefund(req: Request, res: Response) {
  const { id } = parse(idParam, req.params);
  const payment = await refundService.retryRefund(req.user!.businessId!, id);
  res.json({ refund: { status: payment.status, amountInPaise: payment.refundAmountInPaise } });
}

export async function rescheduleSlots(req: Request, res: Response) {
  const { id } = parse(idParam, req.params);
  const q = parse(rescheduleSlotsQuerySchema, req.query);
  res.json({ slots: await bookingService.rescheduleSlots(req.user!, id, q) });
}

export async function reschedule(req: Request, res: Response) {
  const { id } = parse(idParam, req.params);
  const input = parse(rescheduleBookingSchema, req.body);
  res.json({ booking: await bookingService.rescheduleBooking(req.user!, id, input) });
}
