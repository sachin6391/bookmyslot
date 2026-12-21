import type { Request, Response } from 'express';
import { Service } from '../models/Service';
import { Staff } from '../models/Staff';
import { getActiveService, getAvailability, getBusinessBySlug } from '../services/availability.service';
import * as bookingService from '../services/booking.service';
import { paymentsEnabled } from '../config/razorpay';
import { createOrderForBooking } from '../services/payment.service';
import { parse } from '../utils/validate';
import { createBookingSchema, slotsQuerySchema, slugParam } from '../validators/booking.validator';
import { idParam } from '../validators/common';

const slugOf = (req: Request) => parse(slugParam, req.params).slug;

export async function getBusinessPage(req: Request, res: Response) {
  const business = await getBusinessBySlug(slugOf(req));
  const [services, staff] = await Promise.all([
    Service.find({ businessId: business._id, isActive: true }).select('name description priceInPaise durationMin'),
    Staff.find({ businessId: business._id, isActive: true }).select('name serviceIds'),
  ]);
  const { name, slug, category, description, phone, address, timezone, bookingWindowDays, workingHours } = business;
  const { freeCancelHours, lateCancelRefundPercent } = business;
  res.json({
    business: {
      ...{ name, slug, category, description, phone, address, timezone, bookingWindowDays, workingHours },
      ...{ freeCancelHours, lateCancelRefundPercent },
      paymentsEnabled: paymentsEnabled(),
    },
    services,
    staff,
  });
}

export async function getSlots(req: Request, res: Response) {
  const q = parse(slotsQuerySchema, req.query);
  const business = await getBusinessBySlug(slugOf(req));
  const service = await getActiveService(business._id, q.serviceId);
  const slots = await getAvailability(business, service, q.date, q.staffId);
  res.json({ timezone: business.timezone, slots });
}

export async function createBooking(req: Request, res: Response) {
  const input = parse(createBookingSchema, req.body);
  const customerId = req.user?.role === 'customer' ? req.user.id : undefined;
  const { booking, business } = await bookingService.createBooking(slugOf(req), input, customerId);
  // Paid service: hand the client a Razorpay order to open Checkout with.
  const payment = booking.status === 'pending_payment' ? await createOrderForBooking(booking, business) : null;
  res.status(201).json({ booking, payment });
}

export async function getBookingStatus(req: Request, res: Response) {
  const { id } = parse(idParam, { id: req.params.id });
  res.json({ booking: await bookingService.getPublicBookingStatus(slugOf(req), id) });
}
