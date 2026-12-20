import { Router } from 'express';
import * as c from '../controllers/catalog.controller';
import { requireAuth, requireBusiness, requireRole } from '../middlewares/auth';

// Staff can read the catalog; only the owner can change it.
const read = [requireAuth, requireRole('owner', 'staff'), requireBusiness];
const write = [requireAuth, requireRole('owner'), requireBusiness];

export const servicesRouter = Router()
  .get('/', read, c.listServices)
  .post('/', write, c.createService)
  .patch('/:id', write, c.updateService)
  .delete('/:id', write, c.archiveService);

export const staffRouter = Router()
  .get('/', read, c.listStaff)
  .post('/', write, c.createStaff)
  .patch('/:id', write, c.updateStaff)
  .delete('/:id', write, c.deactivateStaff);

export const holidaysRouter = Router()
  .get('/', read, c.listHolidays)
  .post('/', write, c.createHoliday)
  .delete('/:id', write, c.deleteHoliday);
