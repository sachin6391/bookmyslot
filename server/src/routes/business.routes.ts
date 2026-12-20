import { Router } from 'express';
import * as business from '../controllers/business.controller';
import { requireAuth, requireBusiness, requireRole } from '../middlewares/auth';

const router = Router();

router.use(requireAuth);
router.post('/', requireRole('owner'), business.create);
router.get('/me', requireRole('owner', 'staff'), requireBusiness, business.getMine);
router.patch('/me', requireRole('owner'), requireBusiness, business.updateMine);

export default router;
