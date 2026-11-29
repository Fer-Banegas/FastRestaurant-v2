/* Este archivo reúne el acceso de usuarios, las sesiones y los permisos. */
import { Router } from 'express';
import * as controller from '../controllers/auth.controller.js';
import { requireBrowserIntent,requireSession,limitLogin } from '../middleware/auth.js';
const router=Router();
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/login». */
router.post('/login',requireBrowserIntent,limitLogin,controller.login);
/* Consulta lo solicitado en «/me». */
router.get('/me',requireSession,controller.me);
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/logout». */
router.post('/logout',requireBrowserIntent,requireSession,controller.logout);
export default router;
