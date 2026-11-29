/* Este archivo reúne las cuentas de prueba y sus acciones de vista previa. */
import { createHash } from 'node:crypto';
import { queuePrebill } from './kitchen-print.repository.js';
import { pool } from '../config/database.js';
import { ReceiptError } from '../services/inventory-receipt.validation.js';
import { draftUuid } from '../services/order-draft.validation.js';

const scope = s => [s.empresa_id,s.sucursal_id,s.usuario_id];
const money = cents => (cents / 100).toFixed(2);
const allowed = s => process.env.DB_NAME === 'fastrestaurant_v2_test' &&
  s.branch.permisos.includes('pedidos.ver_sucursal') && s.branch.permisos.includes('pedidos.enviar_cocina');
const fail = (status,message) => { throw new ReceiptError(status,message); };

/* Prepara los datos de lista que usa esta operación. */
export async function listTestAccounts(s) {
  if (!allowed(s)) return [];
  const { rows } = await pool.query(`SELECT operacion AS id, resultado->>'folio' AS folio,
    resultado->'impresion'->>'customer' AS cliente, resultado->'impresion'->>'destination' AS mesa,
    resultado->'cuentaPrueba' AS items
    FROM borradores_pedido WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3
    AND estado='finalizado' AND resultado->>'real'='false' AND resultado ? 'cuentaPrueba'
    ORDER BY actualizado_en DESC`, scope(s));
  return rows.map(({items,...row})=>({...row,test:true,total:money(items.reduce((sum,item)=>sum+item.cents*item.quantity,0))}));
}

/* Lee los datos que corresponden a cuenta. */
async function readTestAccount(db,s,id,lock=false) {
  if (!allowed(s)) fail(403,'No tienes acceso a esta cuenta de prueba.');
  if (!draftUuid(id)) fail(400,'Cuenta de prueba inválida.');
  const {rows:[row]}=await db.query(`SELECT resultado FROM borradores_pedido
    WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND operacion=$4
    AND estado='finalizado' AND resultado->>'real'='false' AND resultado ? 'cuentaPrueba'
    ${lock?'FOR UPDATE':''}`,[...scope(s),id]);
  if(!row)fail(404,'Cuenta de prueba no disponible.');
  return row.resultado;
}

function view(id,result) {
  const items=result.cuentaPrueba.map(item=>({
    producto:item.name,cantidad:item.quantity,precio_unitario:money(item.cents),
    importe:money(item.quantity*item.cents),observaciones:item.notes,
  }));
  return {id,test:true,folio:result.folio,cliente_nombre:result.impresion.customer,
    mesa:result.impresion.destination,personas:result.impresion.people,items,
    revision:createHash('sha256').update(JSON.stringify(items)).digest('hex'),
    total:money(result.cuentaPrueba.reduce((sum,item)=>sum+item.cents*item.quantity,0))};
}

/* Obtiene los datos que corresponden a cuenta. */
export async function getTestAccount(s,id) {
  return view(id,await readTestAccount(pool,s,id));
}

export async function addTestConsumption(s,id,{product,quantity,key}={},connection) {
  if(!draftUuid(product)||!draftUuid(key)||!Number.isInteger(quantity)||quantity<1||quantity>99)fail(400,'Selecciona un platillo y una cantidad válida.');
  const db=connection??await pool.connect();
  try {
    if(!connection)await db.query('BEGIN');
    const result=await readTestAccount(db,s,id,true);
    const items=result.cuentaPrueba;
    if(!items.some(item=>item.key===key)){
      if(items.length>=200)fail(409,'La cuenta alcanzó el límite de consumos de prueba.');
      const {rows:[entry]}=await db.query(`SELECT p.nombre AS name,(s.precio*100)::bigint AS cents
        FROM productos_sucursales s JOIN productos_menu p ON (p.empresa_id,p.id)=(s.empresa_id,s.producto_id)
        WHERE s.empresa_id=$1 AND s.sucursal_id=$2 AND s.producto_id=$3 AND s.activo AND p.activo AND s.disponible_manual`,
      [s.empresa_id,s.sucursal_id,product]);
      if(!entry)fail(409,'El platillo ya no está disponible.');
      items.push({name:entry.name,cents:Number(entry.cents),quantity,key});
      await db.query(`UPDATE borradores_pedido SET resultado=jsonb_set(resultado,'{cuentaPrueba}',$5::jsonb)
        WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND operacion=$4`,
      [...scope(s),id,JSON.stringify(items)]);
    }
    if(!connection)await db.query('COMMIT');
    return view(id,result);
  }catch(error){if(!connection)await db.query('ROLLBACK');throw error}finally{if(!connection)db.release()}
}

/* Prepara para imprimir los datos que corresponden a cuenta. */
export async function printTestAccount(s,id,{key,revision}={}) {
  if(!draftUuid(key)||typeof revision!=='string')fail(400,'Solicitud de precuenta inválida.');
  const db=await pool.connect();
  try {
    /* Inicia una transacción para que los cambios de esta operación se guarden juntos. */
    await db.query('BEGIN');
    const account=view(id,await readTestAccount(db,s,id,true));
    if(account.revision!==revision)fail(409,'La cuenta cambió. Abre de nuevo la precuenta antes de imprimir.');
    await queuePrebill(db,s,id,key,account);
    /* Confirma la transacción después de completar las comprobaciones y escrituras. */
    await db.query('COMMIT');
    return {queued:true};
  }catch(error){/* Revierte los cambios pendientes cuando la operación falla. */ await db.query('ROLLBACK');throw error}finally{db.release()}
}
