// Los controladores delegan estas lecturas al repositorio con la sesión de la solicitud.
import {
  inventorySummary,
  inventoryLocation,
  inventoryReceiptHistory,
  inventoryReceiptDetail,
} from '../repositories/inventory.repository.js';

export const summary = sesion => inventorySummary(sesion);
export const location = (sesion, idUbicacion) => inventoryLocation(sesion, idUbicacion);
export const receiptHistory = sesion => inventoryReceiptHistory(sesion);
export const receiptDetail = (sesion, idRecepcion) => inventoryReceiptDetail(sesion, idRecepcion);

export { inventoryNotifications as notifications } from '../repositories/inventory.repository.js';
