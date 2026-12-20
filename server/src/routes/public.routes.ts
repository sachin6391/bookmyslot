import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as pub from '../controllers/public.controller';
import { isTest } from '../config/env';
import { optionalAuth } from '../middlewares/auth';

const router = Router();
const bookingLimiter = rateLimit({ windowMs: 60 * 1000, limit: isTest ? 1000 : 20 });

router.get('/:slug', pub.getBusinessPage);
router.get('/:slug/slots', pub.getSlots);
router.post('/:slug/bookings', bookingLimiter, optionalAuth, pub.createBooking);
router.get('/:slug/bookings/:id', pub.getBookingStatus);

export default router;
