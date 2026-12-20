import { Router } from 'express';
import authRoutes from './auth.routes';
import businessRoutes from './business.routes';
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

export default router;
