import { paymentsEnabled, paymentsUnavailableReason } from '../config/razorpay';
import type { Request, Response } from 'express';
import { tenantId } from '../middlewares/auth';
import * as businessService from '../services/business.service';
import { parse } from '../utils/validate';
import { createBusinessSchema, updateBusinessSchema } from '../validators/business.validator';

export async function create(req: Request, res: Response) {
  const input = parse(createBusinessSchema, req.body);
  res.status(201).json(await businessService.createBusiness(req.user!.id, input));
}

export async function getMine(req: Request, res: Response) {
  res.json({ business: await businessService.getBusiness(tenantId(req)), payments: { enabled: paymentsEnabled(), reason: paymentsUnavailableReason() } });
}

export async function updateMine(req: Request, res: Response) {
  const input = parse(updateBusinessSchema, req.body);
  res.json({ business: await businessService.updateBusiness(tenantId(req), input) });
}
