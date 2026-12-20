import type { Request, Response } from 'express';
import { tenantId } from '../middlewares/auth';
import * as catalog from '../services/catalog.service';
import * as holidays from '../services/holiday.service';
import * as staff from '../services/staff.service';
import { parse } from '../utils/validate';
import {
  createHolidaySchema,
  createServiceSchema,
  createStaffSchema,
  holidayQuerySchema,
  updateServiceSchema,
  updateStaffSchema,
} from '../validators/catalog.validator';
import { idParam } from '../validators/common';

const id = (req: Request) => parse(idParam, req.params).id;

// Services
export async function listServices(req: Request, res: Response) {
  res.json({ services: await catalog.listServices(tenantId(req)) });
}
export async function createService(req: Request, res: Response) {
  const service = await catalog.createService(tenantId(req), parse(createServiceSchema, req.body));
  res.status(201).json({ service });
}
export async function updateService(req: Request, res: Response) {
  const service = await catalog.updateService(tenantId(req), id(req), parse(updateServiceSchema, req.body));
  res.json({ service });
}
export async function archiveService(req: Request, res: Response) {
  res.json({ service: await catalog.archiveService(tenantId(req), id(req)) });
}

// Staff
export async function listStaff(req: Request, res: Response) {
  res.json({ staff: await staff.listStaff(tenantId(req)) });
}
export async function createStaff(req: Request, res: Response) {
  const member = await staff.createStaff(tenantId(req), parse(createStaffSchema, req.body));
  res.status(201).json({ staff: member });
}
export async function updateStaff(req: Request, res: Response) {
  const member = await staff.updateStaff(tenantId(req), id(req), parse(updateStaffSchema, req.body));
  res.json({ staff: member });
}
export async function deactivateStaff(req: Request, res: Response) {
  res.json({ staff: await staff.deactivateStaff(tenantId(req), id(req)) });
}

// Holidays
export async function listHolidays(req: Request, res: Response) {
  const { from } = parse(holidayQuerySchema, req.query);
  res.json({ holidays: await holidays.listHolidays(tenantId(req), from) });
}
export async function createHoliday(req: Request, res: Response) {
  const holiday = await holidays.createHoliday(tenantId(req), parse(createHolidaySchema, req.body));
  res.status(201).json({ holiday });
}
export async function deleteHoliday(req: Request, res: Response) {
  await holidays.deleteHoliday(tenantId(req), id(req));
  res.status(204).end();
}
