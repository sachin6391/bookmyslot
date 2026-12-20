import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as auth from '../controllers/auth.controller';
import { requireAuth } from '../middlewares/auth';
import { isTest } from '../config/env';

const router = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: isTest ? 1000 : 50 });

router.post('/register', limiter, auth.register);
router.post('/login', limiter, auth.login);
router.post('/refresh', auth.refresh);
router.post('/logout', auth.logout);
router.get('/me', requireAuth, auth.me);

export default router;
