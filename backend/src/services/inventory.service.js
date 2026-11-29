/* Este archivo reúne las consultas y acciones del módulo de inventario. */
import {inventorySummary,inventoryLocation,inventoryReceiptHistory,inventoryReceiptDetail} from '../repositories/inventory.repository.js';
export const summary=session=>inventorySummary(session);
/* Prepara los datos de ubicación que usa esta operación. */
export const location=(session,id)=>inventoryLocation(session,id);

/* Prepara los datos de recepción, historial que usa esta operación. */
export const receiptHistory=session=>inventoryReceiptHistory(session);
/* Prepara los datos de recepción, detalle que usa esta operación. */
export const receiptDetail=(session,id)=>inventoryReceiptDetail(session,id);

export {inventoryNotifications as notifications} from '../repositories/inventory.repository.js';
