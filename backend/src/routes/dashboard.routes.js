/* Este archivo reúne la información del panel principal según los permisos del usuario. */
import { Router } from 'express';
import { requireSession,requirePermission } from '../middleware/auth.js';
import { summary } from '../controllers/dashboard.controller.js';
const router=Router();
/* Exige una sesión válida en todas las rutas que se declaran a continuación. */
router.use(requireSession,requirePermission('dashboard.ver'));
router.use((req,res,next)=>{
  if(!req.session.branch.permisos.some(p=>['pedidos.ver_sucursal','pedidos.ver_propios'].includes(p)))return res.status(403).json({message:'No tienes permiso para consultar pedidos.'});
  next();
});
/* Consulta lo solicitado en «/». */
router.get('/',summary);
/* Consulta lo solicitado en «/finanzas». */
router.get('/finanzas',requirePermission('dashboard.finanzas.ver'),summary);
export default router;
