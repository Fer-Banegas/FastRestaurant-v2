/* Este archivo reúne las rutas de pedidos, comandas, cuentas y Caja. */
import {readCashShifts,writeCashShift} from '../repositories/cash-shift.repository.js';
import {registerCashierPayment} from '../repositories/cashier-payment.repository.js';
import {getTestAccount,addTestConsumption,printTestAccount} from '../repositories/test-accounts.repository.js';
import {listOrderHistory,getOrderHistoryDetail,printHistoricalCommand,printExternalOrderDocument,getOrderAccount,listActiveAccounts,countActiveAccounts,countPendingCashierAccounts,listPendingCashierAccounts,getPendingCashierAccount,listPaidCashierAccounts,getPaidCashierAccount,getTransferAttachment,printInternalCashierReceipt,requestPrebill,finishAccountService} from '../repositories/active-accounts.repository.js';
import {getAccountCommandDocument,printAccountCommand} from '../repositories/active-accounts.repository.js';
import {requestKitchenPrint} from '../repositories/kitchen-print.repository.js';
import {cancelTableReservation,listUpcomingTableReservations,reserveOrderTable} from '../repositories/order-draft.repository.js';
import * as drafts from '../controllers/order-draft.controller.js';
import {Router} from 'express';
import {requireBrowserIntent,requirePermission,requireSession} from '../middleware/auth.js';
import {canDispatchKitchenPilot,dispatchKitchenPilot,pilotProduct} from '../repositories/order-kitchen-pilot.repository.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
import {holdOrder,sendOrder,discardHeldOrder} from '../repositories/order-kitchen.repository.js';

const router=Router();
/* Exige una sesión válida en todas las rutas que se declaran a continuación. */
router.use(requireSession);
/* Trabaja con el borrador del pedido del usuario en sesión. */
router.get('/borradores/actual',drafts.get);
/* Devuelve las mesas que puede seleccionar el usuario. */
router.get('/mesas',drafts.tables);
router.post('/mesas',requireBrowserIntent,drafts.createTable);
router.post('/mesas/ubicaciones',requireBrowserIntent,drafts.saveLocation);
/* Envuelve las acciones de la API para responder sin caché y devolver los errores de negocio con su estado HTTP. */
const operational=(action, send = (res,result) => res.json(result))=>async(req,res,next)=>{
 try{send(res.set('Cache-Control','private, no-store'),await action(req.session,req.body,req))}
 catch(error){
  if(error.constraint==='lote_inventario_vencido')return res.status(409).json({message:'Un lote venció. Vuelve a consultar la disponibilidad.'});
  if(error instanceof ReceiptError)return res.status(error.status).json({message:error.message,...(error.reason?{code:error.reason}:{}),...(error.recoverSelection?{recoverSelection:error.recoverSelection}:{}),
    ...(error.insufficientSupplyIds?{insufficientSupplyIds:error.insufficientSupplyIds}:{})});
  next(error);
 }
};
/* Reúne las cuentas abiertas y las vistas de prueba que el usuario puede consultar. */
router.get('/mesas/:id/reservas',operational((session,_body,req)=>listUpcomingTableReservations(session,req.params.id)));
router.post('/mesas/:id/reservas/:reservaId/cancelar',requireBrowserIntent,
 operational((session,_body,req)=>cancelTableReservation(session,req.params.id,req.params.reservaId)));
router.post('/mesas/reservas',requireBrowserIntent,operational((session,body)=>reserveOrderTable(session,body)));
router.get('/cuentas',operational(listActiveAccounts));
router.get('/cuentas/activas/contador',operational(countActiveAccounts));
router.get('/externos/activos/:id',operational((session,_body,req)=>getOrderHistoryDetail(session,req.params.id,'external-active')));
router.post('/externos/:id/imprimir',requireBrowserIntent,operational((session,body,req)=>printExternalOrderDocument(session,req.params.id,body)));
router.get('/historial',operational((session,_body,req)=>listOrderHistory(session,req.query.pagina,req.query)));
router.get('/historial/recientes/:id',requirePermission('dashboard.ver'),
  operational((session,_body,req)=>getOrderHistoryDetail(session,req.params.id,'dashboard')));
router.get('/historial/:id',operational((session,_body,req)=>getOrderHistoryDetail(session,req.params.id)));
/* Consulta las cajas asignadas, los turnos propios, los cierres de la sucursal y los cobros recientes del turno. */
router.get('/caja/turnos',operational(readCashShifts));
/* Guarda la apertura, el arqueo o el cierre en una transacción. La clave del intento evita guardar dos veces el mismo cambio. */
router.post('/caja/turnos/:accion',requireBrowserIntent,operational((session,body,req)=>writeCashShift(session,req.params.accion,body)));
/* Devuelve a Caja las cuentas cuyo servicio ya terminó y siguen pendientes de cobro. */
router.get('/caja/pendientes/contador',operational(countPendingCashierAccounts));
router.get('/caja/pendientes',operational(listPendingCashierAccounts));
router.get('/caja/pendientes/:id',operational((session,_body,req)=>getPendingCashierAccount(session,req.params.id)));
/* Lista los cobros confirmados de la sucursal con fecha, importe, método y cajero. */
router.get('/caja/cobradas',operational(listPaidCashierAccounts));
/* Carga la cuenta cobrada junto con la precuenta archivada, las comandas y el comprobante disponible. */
router.get('/caja/cobradas/:id',operational((session,_body,req)=>getPaidCashierAccount(session,req.params.id)));
router.post('/caja/cobradas/:id/comprobante-interno/imprimir',requireBrowserIntent,
  operational((session,body,req)=>printInternalCashierReceipt(session,req.params.id,body)));
/* Entrega el comprobante del cobro para abrirlo o descargarlo. */
router.get('/caja/cobradas/:id/comprobante',operational(
  async (session,_body,req)=>({file:await getTransferAttachment(session,req.params.id), download:req.query.descargar === '1'}),
  (res,{file,download})=>res.set({
    'Content-Disposition': (download ? 'attachment' : 'inline') + "; filename*=UTF-8''" + encodeURIComponent(file.nombre).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)),
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Content-Type':file.tipo,
  }).send(file.contenido)
));
/* Confirma el pago completo y guarda sus documentos. La mesa se libera dentro de la misma transacción, después de verificar el saldo. */
router.post('/caja/:id/cobro',requireBrowserIntent,operational((session,body,req)=>registerCashierPayment(session,req.params.id,body)));
/* Consulta lo solicitado en «/cuentas/prueba/:id». */
router.get('/cuentas/prueba/:id',operational((session,_body,req)=>getTestAccount(session,req.params.id)));
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/cuentas/prueba/:id/precuenta». */
router.post('/cuentas/prueba/:id/precuenta',requireBrowserIntent,operational((session,body,req)=>printTestAccount(session,req.params.id,body)));
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/cuentas/prueba/:id/consumos». */
router.post('/cuentas/prueba/:id/consumos',requireBrowserIntent,operational((session,body,req)=>addTestConsumption(session,req.params.id,body)));
/* Busca la cuenta y reúne sus productos y comandas. Cuando otra operación va a modificarla, puede bloquear su fila durante la consulta. */
router.get('/cuentas/:id',operational((session,_body,req)=>getOrderAccount(session,req.params.id,req.query.pagada === '1',req.query.isvVistaPrevia === '1')));
router.get('/cuentas/:id/comandas/:commandId',operational((session,_body,req)=>getAccountCommandDocument(
  session,req.params.id,req.params.commandId,{paid:req.query.pagada==='1',external:req.query.externo==='1'})));
router.post('/cuentas/:id/comandas/:commandId/imprimir',requireBrowserIntent,operational((session,body,req)=>printAccountCommand(
  session,req.params.id,req.params.commandId,{paid:body?.paid===true,external:body?.external===true,key:body?.key})));
/* Comprueba la versión de la precuenta y envía una copia a la cola de impresión. */
router.post('/cuentas/:id/precuenta',requireBrowserIntent,operational((_session,body,req)=>requestPrebill(req.session,req.params.id,body)));
/* Marca el servicio como terminado después de comprobar que la precuenta sigue vigente. */
router.post('/cuentas/:id/terminar-servicio',requireBrowserIntent,operational((session,body,req)=>finishAccountService(session,req.params.id,body)));
/* Aparta los insumos del borrador para que puedan usarse al confirmar el pedido. */
router.put('/operativo/apartado',requireBrowserIntent,operational((session,body)=>holdOrder(session,body)));
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/comandas/imprimir». */
router.post('/comandas/imprimir',requireBrowserIntent,operational((session,body)=>{
  if (body?.orderId === undefined && body?.commandId === undefined) return requestKitchenPrint(session,body);
  if (body.destination !== 'kitchen' || body.operation !== undefined) throw new ReceiptError(400,'Solicitud de impresión inválida.');
  return printHistoricalCommand(session,body.orderId,body.commandId,body);
}));
/* Confirma el pedido junto con sus comandas y movimientos de inventario en una sola transacción. */
router.post('/operativo/enviar',requireBrowserIntent,operational((session,body)=>sendOrder(session,body)));
/* Suelta los apartados cuando el usuario descarta el borrador. */
router.post('/operativo/descartar',requireBrowserIntent,operational((session,body)=>discardHeldOrder(session,body)));
/* Trabaja con el borrador del pedido del usuario en sesión. */
router.put('/borradores/actual',requireBrowserIntent,drafts.save);
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/borradores/actual/finalizar». */
router.post('/borradores/actual/finalizar',requireBrowserIntent,drafts.finish);
/* Consulta lo solicitado en «/piloto/estado». */
router.get('/piloto/estado',(req,res)=>res.json({product:canDispatchKitchenPilot(req.session)?pilotProduct:null}));
/* Recibe una solicitud para crear o ejecutar lo solicitado en «/piloto/enviar». */
router.post('/piloto/enviar',requireBrowserIntent,async(req,res,next)=>{
 try{res.json(await dispatchKitchenPilot(req.session,req.body))}
 catch(error){
  if(error.constraint==='lote_inventario_vencido')return res.status(409).json({message:'Un lote venció. Vuelve a consultar la disponibilidad.'});
  if(error instanceof ReceiptError)return res.status(error.status).json({message:error.message,...(error.reason?{code:error.reason}:{})});
  next(error);
 }
});
export default router;
