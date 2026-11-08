export const INVENTORY_DRAFT_TTL=2*60*60*1000
export const INVENTORY_DRAFT_PREFIX='fastrestaurant.inventory-receipt.v1:'
export const draftKey=scope=>INVENTORY_DRAFT_PREFIX+encodeURIComponent(scope)
export function readInventoryDraft(storage,scope,now=Date.now()){
 try{const raw=storage.getItem(draftKey(scope));if(!raw)return null;if(raw.length>10000000)throw Error('size');const value=JSON.parse(raw);if(value.version!==1||value.scope!==scope||!Number.isFinite(value.updatedAt)||value.updatedAt>now||value.expiresAt!==value.updatedAt+INVENTORY_DRAFT_TTL||value.expiresAt<=now||!value.data?.header||typeof value.data.header!=='object'||Array.isArray(value.data.header)||!Array.isArray(value.data.rows)||!value.data.rows.length||value.data.rows.length>30||value.data.rows.some(row=>!row||typeof row!=='object'||Array.isArray(row))){storage.removeItem(draftKey(scope));return null}return value}catch{try{storage.removeItem(draftKey(scope))}catch{}return null}
}
export function writeInventoryDraft(storage,scope,data,now=Date.now()){
 try{const raw=JSON.stringify({version:1,scope,updatedAt:now,expiresAt:now+INVENTORY_DRAFT_TTL,data});if(raw.length>10000000)return false;storage.setItem(draftKey(scope),raw);return true}catch{return false}
}
export function removeInventoryDraft(storage,scope){try{storage.removeItem(draftKey(scope))}catch{}}
export function clearInventoryDrafts(storage){try{for(let i=storage.length-1;i>=0;i--){const key=storage.key(i);if(key?.startsWith(INVENTORY_DRAFT_PREFIX))storage.removeItem(key)}}catch{}}
