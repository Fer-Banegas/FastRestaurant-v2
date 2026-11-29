// Claves de operación UUID v4. getRandomValues funciona también en LAN por HTTP.
// No usar Math.random: estas claves evitan duplicar una operación al reintentar.
/* Este archivo reúne el funcionamiento de operation identificador único. */
export function operationUuid(cryptoApi=globalThis.crypto){
 if(typeof cryptoApi?.randomUUID==='function')return cryptoApi.randomUUID()
 if(typeof cryptoApi?.getRandomValues!=='function')throw new Error('Este navegador no permite generar identificadores seguros. Actualiza el navegador o utiliza HTTPS.')
 const bytes=cryptoApi.getRandomValues(new Uint8Array(16))
 bytes[6]=(bytes[6]&0x0f)|0x40
 bytes[8]=(bytes[8]&0x3f)|0x80
 const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
 return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`
}
