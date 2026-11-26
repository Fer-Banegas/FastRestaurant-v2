import {Router} from 'express';
import {requireSession,requireBrowserIntent} from '../middleware/auth.js';
import {readMenu,saveMenuProduct,readCustomizationSupplies} from '../repositories/menu.repository.js';
const router=Router();
router.use(requireSession);
const handle=fn=>async(req,res,next)=>{try{res.json(await fn(req))}catch(e){if(e.status)return res.status(e.status).json({message:e.message});next(e)}};
router.get('/insumos-personalizacion',handle(req=>readCustomizationSupplies(req.session,undefined,req.query.producto)));
router.get('/extras-disponibilidad',handle(async req=>{
 const {extras}=await readCustomizationSupplies(req.session,undefined,undefined,null,[],false);
 return {availableIds:extras.filter(extra=>extra.available).map(extra=>extra.id),
  portionsById:Object.fromEntries(extras.map(extra=>[extra.id,extra.availablePortions]))};
}));
router.post('/disponibilidad',requireBrowserIntent,handle(async req=>{
 const {producto,composition,otherSelections}=req.body??{};
 if(typeof producto!=='string')return {availability:null};
 const {availability}=await readCustomizationSupplies(req.session,undefined,producto,composition,otherSelections);
 return {availability};
}));
router.get('/',handle(req=>readMenu(req.session)));
router.put('/productos/:id',requireBrowserIntent,handle(req=>saveMenuProduct(req.session,{...req.body,id:req.params.id})));
export default router;
