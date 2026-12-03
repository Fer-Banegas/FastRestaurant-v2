/* Este archivo reúne las consultas y acciones del módulo de inventario. */
import * as drafts from '../controllers/inventory-draft.controller.js';
import {categoryCommand,migratePreview,supplyState} from '../controllers/inventory-catalog.controller.js';
import * as outgoing from '../controllers/inventory-outgoing.controller.js';
import * as losses from '../controllers/inventory-loss.controller.js';
import {suppliers,manageSupplier} from '../controllers/inventory-supplier.controller.js';
import {locations as managedLocations,manage as manageLocation} from '../controllers/inventory-locations.controller.js';
import {Router} from 'express';
import {requireSession,requirePermission} from '../middleware/auth.js';
import {requireBrowserIntent} from '../middleware/auth.js';
import {inventoryReceiptCatalog,inventorySupplyCatalog,inventoryExpiringSupplies,inventoryRecipeCatalog} from '../repositories/inventory.repository.js';
import {registerPortionedCategory,registerSupply,updateSupply} from '../controllers/inventory-supply.controller.js';
import {receive} from '../controllers/inventory-receipt.controller.js';
import {notifications,summary,location,receiptHistory,receiptDetail,receiptAttachment,activityHistory,activityDetail} from '../controllers/inventory.controller.js';
const router=Router();
/* Exige una sesión válida en todas las rutas que se declaran a continuación. */
router.use(requireSession,requirePermission('inventario.ver'));
/* Consulta lo solicitado en «/borradores-recepcion». */
router.get('/borradores-recepcion',requirePermission('inventario.recibir'),drafts.list);
/* Consulta lo solicitado en «/borradores-recepcion/:id». */
router.get('/borradores-recepcion/:id',requirePermission('inventario.recibir'),drafts.get);
/* Recibe una actualización de lo solicitado en «/borradores-recepcion/:id». */
router.put('/borradores-recepcion/:id',requireBrowserIntent,requirePermission('inventario.recibir'),drafts.save);
/* Consulta lo solicitado en «/bajas/catalogo». */
router.get('/bajas/catalogo',losses.catalog);
router.get('/bajas/solicitudes',losses.history);
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/bajas». */
router.post('/bajas',requireBrowserIntent,losses.request);
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/bajas/:id/revision». */
router.post('/bajas/:id/revision',requireBrowserIntent,requirePermission('inventario.ajustes.aprobar'),losses.review);
/* Consulta lo solicitado en «/salidas/catalogo». */
router.get('/salidas/catalogo',requirePermission('inventario.salidas.registrar'),outgoing.catalog);
/* Consulta lo solicitado en «/salidas». */
router.get('/salidas',outgoing.history);
/* Consulta lo solicitado en «/salidas/:id». */
router.get('/salidas/:id',outgoing.document);
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/salidas». */
router.post('/salidas',requireBrowserIntent,requirePermission('inventario.salidas.registrar'),outgoing.register);
/* Consulta lo solicitado en «/proveedores». */
router.get('/proveedores',suppliers);
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/proveedores». */
router.post('/proveedores',requireBrowserIntent,requirePermission('inventario.recibir'),manageSupplier);
/* Cambia parte de lo solicitado en «/proveedores/:id». */
router.patch('/proveedores/:id',requireBrowserIntent,requirePermission('inventario.insumos.editar'),manageSupplier);
/* Consulta lo solicitado en «/ubicaciones-gestion». */
router.get('/ubicaciones-gestion',requirePermission('inventario.ubicaciones.gestionar'),managedLocations);
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/ubicaciones-gestion». */
router.post('/ubicaciones-gestion',requireBrowserIntent,requirePermission('inventario.ubicaciones.gestionar'),manageLocation);
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/recepciones». */
router.post('/recepciones',requireBrowserIntent,requirePermission('inventario.recibir'),receive);
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/catalogo/importar». */
router.post('/catalogo/importar',requireBrowserIntent,requirePermission('inventario.recibir'),migratePreview);
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/categorias». */
router.post('/categorias',requireBrowserIntent,categoryCommand);
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/insumos». */
router.post('/insumos',requireBrowserIntent,requirePermission('inventario.recibir'),registerSupply);
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/insumos/categorias/alimentos-porcionados». */
router.post('/insumos/categorias/alimentos-porcionados',requireBrowserIntent,requirePermission('inventario.recibir'),registerPortionedCategory);
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/insumos/:id/estado». */
router.post('/insumos/:id/estado',requireBrowserIntent,requirePermission('inventario.insumos.editar'),supplyState);
/* Cambia parte de lo solicitado en «/insumos/:id». */
router.patch('/insumos/:id',requireBrowserIntent,requirePermission('inventario.insumos.editar'),updateSupply);
/* Consulta lo solicitado en «/insumos». */
router.get('/insumos',async(req,res)=>res.json(await inventorySupplyCatalog(req.session)));
/* Consulta lo solicitado en «/insumos/recetas». */
router.get('/insumos/recetas',async(req,res)=>{
 if(!req.session.branch.permisos.some(permission=>['menu.gestionar','inventario.insumos.editar'].includes(permission))){
  return res.status(403).json({message:'No tienes permiso para consultar insumos de recetas.'});
 }
 return res.json(await inventoryRecipeCatalog(req.session));
});
/* Consulta lo solicitado en «/insumos/vencimientos». */
router.get('/insumos/vencimientos', async (req,res) => res.json(await inventoryExpiringSupplies(req.session)));

/* Consulta lo solicitado en «/catalogo-recepcion». */
router.get('/catalogo-recepcion',requirePermission('inventario.recibir'),async(req,res)=>res.json(await inventoryReceiptCatalog(req.session)));
/* Consulta lo solicitado en «/actividad». */
router.get('/actividad',activityHistory);
/* Consulta lo solicitado en «/actividad/:kind/:id». */
router.get('/actividad/:kind/:id',activityDetail);
/* Consulta lo solicitado en «/recepciones». */
router.get('/recepciones',receiptHistory);
/* Consulta lo solicitado en «/recepciones/:id/adjunto». */
router.get("/recepciones/:id/adjunto",receiptAttachment);
/* Consulta lo solicitado en «/recepciones/:id». */
router.get("/recepciones/:id",receiptDetail);
/* Devuelve las notificaciones que corresponden al usuario. */
router.get('/notificaciones',notifications);
/* Consulta lo solicitado en «/». */
router.get('/',summary);
/* Consulta lo solicitado en «/ubicaciones/:id». */
router.get('/ubicaciones/:id',location);
export default router;
