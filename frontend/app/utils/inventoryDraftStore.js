/* Este archivo reúne el funcionamiento de inventario borrador store. */
export const INVENTORY_DRAFT_TTL=2*60*60*1000
export const INVENTORY_DRAFT_PREFIX='fastrestaurant.inventory-receipt.v1:'
export const INVENTORY_DRAFT_CHANGED='fastrestaurant:inventory-draft-changed'
/* Prepara los datos de inventario, borrador que usa esta operación. */
export const inventoryDraftScope=session=>session?JSON.stringify([session.empresa,session.sucursal.nombre,session.usuario.identificador]):''
/* Prepara los datos de borrador que usa esta operación. */
function notifyDraftChange(){if(typeof window!=='undefined')window.dispatchEvent(new Event(INVENTORY_DRAFT_CHANGED))}
/* Prepara los datos de borrador, clave que usa esta operación. */
export const draftKey=scope=>INVENTORY_DRAFT_PREFIX+encodeURIComponent(scope)
/* Lee los datos que corresponden a inventario, borrador. */
export function readInventoryDraft(storage,scope,now=Date.now()){
 try{const raw=storage.getItem(draftKey(scope));if(!raw)return null;if(raw.length>10000000)throw Error('size');const value=JSON.parse(raw);if(value.version!==1||value.scope!==scope||!Number.isFinite(value.updatedAt)||value.updatedAt>now||value.expiresAt!==value.updatedAt+INVENTORY_DRAFT_TTL||value.expiresAt<=now||!value.data?.header||typeof value.data.header!=='object'||Array.isArray(value.data.header)||!Array.isArray(value.data.rows)||!value.data.rows.length||value.data.rows.length>30||value.data.rows.some(row=>!row||typeof row!=='object'||Array.isArray(row))){storage.removeItem(draftKey(scope));return null}return value}catch{try{storage.removeItem(draftKey(scope))}catch{}return null}
}
/* Escribe los datos que corresponden a inventario, borrador. */
export function writeInventoryDraft(storage,scope,data,now=Date.now()){
 try{const raw=JSON.stringify({version:1,scope,updatedAt:now,expiresAt:now+INVENTORY_DRAFT_TTL,data});if(raw.length>10000000)return false;storage.setItem(draftKey(scope),raw);notifyDraftChange();return true}catch{return false}
}
/* Quita los datos que corresponden a inventario, borrador. */
export function removeInventoryDraft(storage,scope){try{storage.removeItem(draftKey(scope));notifyDraftChange()}catch{}}
/* Limpia los datos que corresponden a inventario. */
export function clearInventoryDrafts(storage){try{for(let i=storage.length-1;i>=0;i--){const key=storage.key(i);if(key?.startsWith(INVENTORY_DRAFT_PREFIX))storage.removeItem(key)}}catch{}}

/* Prepara los datos de inventario, borrador que usa esta operación. */
export function inventoryDraftNotice(storage,scope,now=Date.now()){
 if(!scope)return null
 const draft=readInventoryDraft(storage,scope,now)
 if(!draft)return null
 return {expiresAt:draft.expiresAt,locations:[...new Set(draft.data.rows.map(row=>row.ubicacion).filter(Boolean))]}
}
/* Prepara los datos de inventario, borrador que usa esta operación. */
export function inventoryDraftCountdown(expiresAt,now=Date.now()){
 const seconds=Math.max(0,Math.ceil((expiresAt-now)/1000))
 return [Math.floor(seconds/3600),Math.floor(seconds%3600/60),seconds%60].map(value=>String(value).padStart(2,'0')).join(':')
}
