import { Router } from 'express';
import { requireSession,requirePermission } from '../middleware/auth.js';
import { summary } from '../controllers/dashboard.controller.js';
const router=Router();
router.use(requireSession,requirePermission('dashboard.ver'));
router.use((req,res,next)=>{
  if(!req.session.branch.permisos.some(p=>['pedidos.ver_sucursal','pedidos.ver_propios'].includes(p)))return res.status(403).json({message:'No tienes permiso para consultar pedidos.'});
  next();
});
router.get('/',summary);
router.get('/finanzas',requirePermission('dashboard.finanzas.ver'),summary);
export default router;
