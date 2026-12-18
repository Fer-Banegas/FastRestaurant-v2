import { hasCapability, matchesCapability } from '../config/database-profile.js';
/* Este archivo reúne las operaciones sobre los proveedores de inventario. */
import {pool} from '../config/database.js';
import {ReceiptError} from '../services/inventory-receipt.validation.js';
import {hasSupplyPermission} from './inventory-supply.repository.js';
const fields=`id,'PRV-'||lpad(numero::text,greatest(6,length(numero::text)),'0') AS code,nombre AS name,identificacion_fiscal AS "taxId",giro AS business,telefono AS phone,correo AS email,contacto AS contact,cargo AS position,direccion AS address,ciudad AS city,departamento AS region,activo AS active,actualizado_en::text AS version`;
/* Prepara los datos de lista que usa esta operación. */
export async function listSuppliers(session,connection=pool){
 const {rows}=await connection.query(`SELECT ${fields} FROM proveedores WHERE empresa_id=$1 ORDER BY numero`,[session.empresa_id]);
 return rows;
}
/* Guarda los datos que corresponden a proveedor. */
export async function saveSupplier(session,input,connection){
 if(!hasCapability('inventory'))throw new ReceiptError(403,'La gestión de proveedores está habilitada para este entorno.');
 const client=connection??await pool.connect();
 try{
  if(!connection)await client.query('BEGIN');
  const rows=async(sql,params)=>(await client.query(sql,params)).rows;
  const [identity]=await rows('SELECT current_database() db,current_user usuario');
  if(!matchesCapability('inventory', identity.db, identity.usuario))throw new ReceiptError(403,'Destino no autorizado.');
  if(!await hasSupplyPermission(rows,session,input.id?'inventario.insumos.editar':'inventario.recibir'))throw new ReceiptError(403,'No tienes permiso para esta operación.');
  // Mismo bloqueo que las altas desde Insumos y Recepción: evita proveedores duplicados concurrentes.
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['inventario-recepcion:'+session.empresa_id]);
  const [previous]=input.id?await rows('SELECT *,actualizado_en::text AS version FROM proveedores WHERE empresa_id=$1 AND id=$2 FOR UPDATE',[session.empresa_id,input.id]):[];
  if(input.id&&(!previous||previous.version!==input.version))throw new ReceiptError(409,'La ficha cambió. Actualiza el listado antes de editar.');
  if(!input.id){
   const [retry]=await rows(`SELECT ${fields} FROM proveedores WHERE empresa_id=$1 AND id=$2`,[session.empresa_id,input.operation]);
   if(retry){if(Object.keys(input).filter(key=>!['operation','id','version'].includes(key)).some(key=>(retry[key]??'')!==input[key]))throw new ReceiptError(409,'La solicitud ya se utilizó con otros datos.');if(!connection)await client.query('COMMIT');return retry}
  }
  const [duplicate]=await rows(`SELECT
   bool_or(lower(trim(nombre))=lower($3)) AS name,
   bool_or($4<>'' AND lower(trim(identificacion_fiscal))=lower($4)) AS "taxId",
   bool_or($5<>'' AND trim(telefono)=$5) AS phone,
   bool_or($6<>'' AND lower(trim(correo))=lower($6)) AS email
   FROM proveedores WHERE empresa_id=$1 AND id<>$2`,
   [session.empresa_id,input.id||input.operation,input.name,input.taxId,input.phone,input.email]);
  const duplicateFields=Object.keys(duplicate).filter(field=>duplicate[field]);
  if(duplicateFields.length){
   const error=new ReceiptError(409,'Hay datos vinculados a otro proveedor. Revisa los campos señalados.');
   error.fields=duplicateFields;
   throw error;
  }
  await client.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo',$2,true),set_config('app.clave_operacion',$3,true),set_config('app.sesion_id',$4,true)",[session.usuario_id,input.id?'Edición de proveedor':'Alta de proveedor',input.operation,session.id||'']);
  const values=[input.name,input.taxId||null,input.business||null,input.phone||null,input.email||null,input.contact||null,input.position||null,input.address||null,input.city||null,input.region||null,input.active];
  const [result]=input.id?await rows(`UPDATE proveedores SET nombre=$1,identificacion_fiscal=$2,giro=$3,telefono=$4,correo=$5,contacto=$6,cargo=$7,direccion=$8,ciudad=$9,departamento=$10,activo=$11 WHERE empresa_id=$12 AND id=$13 RETURNING ${fields}`,[...values,session.empresa_id,input.id]):await rows(`INSERT INTO proveedores(nombre,identificacion_fiscal,giro,telefono,correo,contacto,cargo,direccion,ciudad,departamento,activo,empresa_id,id) VALUES(${Array.from({length:13},(_,i)=>'$'+(i+1)).join(',')}) RETURNING ${fields}`,[...values,session.empresa_id,input.operation]);
  if(!connection)await client.query('COMMIT');return result;
 }catch(error){if(!connection)await client.query('ROLLBACK');throw error}finally{if(!connection)client.release()}
}
