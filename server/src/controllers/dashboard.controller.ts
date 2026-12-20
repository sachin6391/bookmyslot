import type { Request, Response } from 'express';
import { z } from 'zod';
import { tenantId } from '../middlewares/auth';
import { getDashboardStats } from '../services/analytics.service';
import { parse } from '../utils/validate';

const statsQuery = z.object({ days: z.coerce.number().int().min(7).max(365).default(30) });

export async function stats(req: Request, res: Response) {
  const { days } = parse(statsQuery, req.query);
  res.json(await getDashboardStats(tenantId(req), days));
}
