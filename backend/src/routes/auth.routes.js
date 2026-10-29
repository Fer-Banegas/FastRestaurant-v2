import { Router } from 'express';
import * as controller from '../controllers/auth.controller.js';
import { requireBrowserIntent,requireSession,limitLogin } from '../middleware/auth.js';
const router=Router();
router.post('/login',requireBrowserIntent,limitLogin,controller.login);
router.get('/me',requireSession,controller.me);
router.post('/logout',requireBrowserIntent,requireSession,controller.logout);
export default router;
