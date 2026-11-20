import {inventorySummary,inventoryLocation,inventoryReceiptHistory,inventoryReceiptDetail} from '../repositories/inventory.repository.js';
export const summary=session=>inventorySummary(session);
export const location=(session,id)=>inventoryLocation(session,id);

export const receiptHistory=session=>inventoryReceiptHistory(session);
export const receiptDetail=(session,id)=>inventoryReceiptDetail(session,id);

export {inventoryNotifications as notifications} from '../repositories/inventory.repository.js';
