import { Router } from 'express';
import * as booking from '../controllers/booking.controller';
import { requireAuth, requireBusiness, requireRole } from '../middlewares/auth';

const router = Router();

router.use(requireAuth);
router.get('/me', requireRole('customer'), booking.mine);
router.get('/', requireRole('owner', 'staff'), requireBusiness, booking.list);
router.patch('/:id/cancel', booking.cancel);
router.get('/:id/reschedule-slots', booking.rescheduleSlots);
router.patch('/:id/reschedule', booking.reschedule);
router.post('/:id/refund/retry', requireRole('owner'), requireBusiness, booking.retryRefund);

export default router;
