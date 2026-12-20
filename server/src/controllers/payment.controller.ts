import type { Request, Response } from 'express';
import * as paymentService from '../services/payment.service';
import { parse } from '../utils/validate';
import { idParam } from '../validators/common';
import { failPaymentSchema, verifyPaymentSchema } from '../validators/payment.validator';

export async function verify(req: Request, res: Response) {
  const booking = await paymentService.verifyCheckout(parse(verifyPaymentSchema, req.body));
  res.json({ booking: { _id: booking._id, status: booking.status } });
}

export async function fail(req: Request, res: Response) {
  const { id } = parse(idParam, { id: req.params.bookingId });
  const { razorpayOrderId, reason } = parse(failPaymentSchema, req.body);
  await paymentService.failFromClient(id, razorpayOrderId, reason);
  res.status(204).end();
}

export async function webhook(req: Request, res: Response) {
  const result = await paymentService.handleWebhook(
    req.rawBody,
    req.header('x-razorpay-signature'),
    req.header('x-razorpay-event-id'),
  );
  // Always 200 for valid signatures so Razorpay stops retrying.
  res.json({ ok: true, ...result });
}
