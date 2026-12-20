import { Router } from 'express';
import authRoutes from './auth.routes';
import bookingRoutes from './booking.routes';
import businessRoutes from './business.routes';
import paymentRoutes from './payment.routes';
import publicRoutes from './public.routes';
import { holidaysRouter, servicesRouter, staffRouter } from './catalog.routes';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});
router.use('/auth', authRoutes);
router.use('/business', businessRoutes);
router.use('/services', servicesRouter);
router.use('/staff', staffRouter);
router.use('/holidays', holidaysRouter);
router.use('/bookings', bookingRoutes);
router.use('/public', publicRoutes);
router.use('/payments', paymentRoutes);

export default router;
