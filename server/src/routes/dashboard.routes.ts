import { Router } from 'express';
import * as dashboard from '../controllers/dashboard.controller';
import { requireAuth, requireBusiness, requireRole } from '../middlewares/auth';

const router = Router();

router.get('/stats', requireAuth, requireRole('owner'), requireBusiness, dashboard.stats);

export default router;
