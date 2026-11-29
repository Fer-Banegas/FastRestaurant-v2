/* Este archivo reúne la revisión del formato y el contenido de las fotos del menú. */
import {ReceiptError} from './inventory-receipt.validation.js';
/* Valida los datos que corresponden a menú. */
export function validateMenuPhoto(photo){
 if(photo==null)return photo;
 const fail=()=>{throw new ReceiptError(400,'Selecciona una fotografía JPG o PNG válida de hasta 3 MB.');};
 if(typeof photo!=='object'||typeof photo.name!=='string'||!photo.name.trim()||photo.name.length>180||/[\u0000-\u001f\u007f]/.test(photo.name)||typeof photo.src!=='string'||photo.src.length>4194400)fail();
 const match=/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo.src);if(!match)fail();
 const bytes=Buffer.from(match[2],'base64');
 if(!bytes.length||bytes.length>3*1024*1024||bytes.toString('base64')!==match[2])fail();
 if(match[1]==='png'?!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):!(bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217))fail();
 return {name:photo.name.trim(),src:photo.src};
}
