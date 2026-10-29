import {inventorySummary,inventoryLocation,inventoryReceiptHistory} from '../repositories/inventory.repository.js';
export const summary=session=>inventorySummary(session);
export const location=(session,id)=>inventoryLocation(session,id);

export const receiptHistory=session=>inventoryReceiptHistory(session);
