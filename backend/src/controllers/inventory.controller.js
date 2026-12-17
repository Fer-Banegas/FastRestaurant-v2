/* Este archivo reúne las consultas y acciones del módulo de inventario. */
import {inventoryReceiptAttachment} from '../repositories/inventory.repository.js';
import {inventoryActivityHistory,inventoryActivityDetail} from '../repositories/inventory-activity.repository.js';
import * as inventory from '../services/inventory.service.js';
const formatoId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function summary(solicitud, respuesta) {
  respuesta.json(await inventory.summary(solicitud.session));
}

export async function location(solicitud, respuesta) {
  if (!formatoId.test(solicitud.params.id)) {
    return respuesta.status(400).json({ message: 'La ubicación no es válida.' });
  }
  const ubicacion = await inventory.location(solicitud.session, solicitud.params.id);
  if (!ubicacion) {
    return respuesta.status(404).json({ message: 'No encontramos esta ubicación en tu sucursal.' });
  }
  respuesta.json(ubicacion);
}

export async function receiptHistory(solicitud, respuesta) {
  respuesta.json(await inventory.receiptHistory(solicitud.session));
}

export async function receiptDetail(solicitud, respuesta) {
  if (!formatoId.test(solicitud.params.id)) {
    return respuesta.status(400).json({ message: 'La recepción no es válida.' });
  }
  const recepcion = await inventory.receiptDetail(solicitud.session, solicitud.params.id);
  if (!recepcion) {
    return respuesta.status(404).json({ message: 'No encontramos esta recepción en tu sucursal.' });
  }
  respuesta.json(recepcion);
}

/* Prepara los datos de recepción, adjunto que usa esta operación. */
export async function receiptAttachment(req, res) {
 if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) {
  return res.status(400).json({message:'La recepción no es válida.'});
 }
 const attachment = await inventoryReceiptAttachment(req.session, req.params.id);
 if (!attachment) return res.status(404).json({message:'No hay un adjunto disponible para esta recepción.'});
 res.set('Cache-Control', 'private, no-store').json(attachment);
}

/* Prepara los datos de historial que usa esta operación. */
export async function activityHistory(req,res){res.json(await inventoryActivityHistory(req.session))}
/* Prepara los datos de detalle que usa esta operación. */
export async function activityDetail(req,res){
 if(!['salida','traslado','baja'].includes(req.params.kind)||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id))return res.status(400).json({message:'Movimiento inválido.'});
 const result=await inventoryActivityDetail(req.session,req.params.kind,req.params.id);if(!result)return res.status(404).json({message:'Movimiento no disponible en tu sucursal.'});res.json(result);
}

/* Prepara los datos de notificaciones que usa esta operación. */
export async function notifications(req,res){res.set('Cache-Control','private, no-store').json(await inventory.notifications(req.session))}
