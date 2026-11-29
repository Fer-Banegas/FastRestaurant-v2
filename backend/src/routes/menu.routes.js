/* Este archivo reúne la consulta y gestión del catálogo del menú. */
import {Router} from 'express';
import {requireSession,requireBrowserIntent} from '../middleware/auth.js';
import {readMenu,saveMenuProduct,readCustomizationSupplies} from '../repositories/menu.repository.js';
const router=Router();
/* Exige una sesión válida en todas las rutas que se declaran a continuación. */
router.use(requireSession);
const handle=fn=>async(req,res,next)=>{try{res.json(await fn(req))}catch(e){if(e.status)return res.status(e.status).json({message:e.message});next(e)}};
/* Consulta lo solicitado en «/insumos-personalizacion». */
router.get('/insumos-personalizacion',handle(req=>readCustomizationSupplies(req.session,undefined,req.query.producto)));
/* Consulta lo solicitado en «/extras-disponibilidad». */
router.get('/extras-disponibilidad',handle(async req=>{
 const {extras}=await readCustomizationSupplies(req.session,undefined,undefined,null,[],false);
 return {availableIds:extras.filter(extra=>extra.available).map(extra=>extra.id),
  portionsById:Object.fromEntries(extras.map(extra=>[extra.id,extra.availablePortions]))};
}));
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/disponibilidad». */
router.post('/disponibilidad',requireBrowserIntent,handle(async req=>{
 const {producto,composition,otherSelections}=req.body??{};
 if(typeof producto!=='string')return {availability:null};
 const {availability}=await readCustomizationSupplies(req.session,undefined,producto,composition,otherSelections);
 return {availability};
}));
/* Consulta lo solicitado en «/». */
router.get('/',handle(req=>readMenu(req.session)));
/* Recibe una actualización de lo solicitado en «/productos/:id». */
router.put('/productos/:id',requireBrowserIntent,handle(req=>saveMenuProduct(req.session,{...req.body,id:req.params.id})));
export default router;
