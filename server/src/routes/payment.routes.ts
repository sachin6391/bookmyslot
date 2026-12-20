import { Router } from 'express';
import * as payment from '../controllers/payment.controller';

const router = Router();

router.post('/verify', payment.verify);
router.post('/webhook', payment.webhook);
router.post('/:bookingId/fail', payment.fail);

export default router;
