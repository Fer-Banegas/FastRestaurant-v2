import {listTestAccounts} from './test-accounts.repository.js';
import { createHash } from 'node:crypto';
import { pool } from '../config/database.js';
import { ReceiptError } from '../services/inventory-receipt.validation.js';
import { draftUuid } from '../services/order-draft.validation.js';
import { queuePrebill } from './kitchen-print.repository.js';

const active = "('confirmado','en_preparacion','listo','servido')";
const fail = (status, message) => { throw new ReceiptError(status, message); };
const scoped = s => {
  const permissions = s.branch.permisos;
  const all = permissions.includes('pedidos.ver_sucursal');
  if (!all && !permissions.includes('pedidos.ver_propios')) fail(403, 'No tienes permiso para consultar pedidos.');
  return [s.empresa_id, s.sucursal_id, s.usuario_id, all];
};
const roots = `
  SELECT p.id,p.codigo,b.resultado->>'folio' AS folio,p.cliente_nombre,p.confirmado_en,sm.personas,sm.id AS sesion,
    mesa.numero AS mesa, e.nombre AS restaurante, sc.zona_horaria
  FROM pedidos p
  JOIN sesiones_mesa sm ON (sm.empresa_id,sm.sucursal_id,sm.id)=(p.empresa_id,p.sucursal_id,p.sesion_mesa_id)
  JOIN sucursales sc ON (sc.empresa_id,sc.id)=(p.empresa_id,p.sucursal_id)
  JOIN empresas e ON e.id=p.empresa_id
  LEFT JOIN borradores_pedido b
    ON (b.empresa_id,b.sucursal_id,b.usuario_id,b.operacion)=(p.empresa_id,p.sucursal_id,p.confirmado_por,p.clave_operacion)
  JOIN LATERAL (
    SELECT m.numero FROM sesiones_mesa_mesas mm
    JOIN mesas m ON (m.empresa_id,m.sucursal_id,m.id)=(mm.empresa_id,mm.sucursal_id,mm.mesa_id)
    WHERE (mm.empresa_id,mm.sucursal_id,mm.sesion_mesa_id)=(sm.empresa_id,sm.sucursal_id,sm.id)
      AND mm.hasta IS NULL ORDER BY m.numero,m.id LIMIT 1
  ) mesa ON true
  WHERE p.empresa_id=$1 AND p.sucursal_id=$2 AND p.tipo='local'
    AND p.pedido_cuenta_id IS NULL AND p.estado IN ${active} AND sm.cerrada_en IS NULL
    AND ($4::boolean OR (p.tomado_por=$3 OR p.creado_por=$3 OR p.confirmado_por=$3))`;

export async function listActiveAccounts(s) {
  const {rows} = await pool.query(`WITH abiertas AS (${roots})
    SELECT a.id,a.cliente_nombre AS cliente,a.mesa,a.confirmado_en,
      COALESCE(sum(d.importe_original),0)::text AS total
    FROM abiertas a LEFT JOIN pedidos p ON p.empresa_id=$1 AND p.sucursal_id=$2
      AND COALESCE(p.pedido_cuenta_id,p.id)=a.id AND p.estado IN ${active}
    LEFT JOIN pedidos_detalle d ON d.empresa_id=$1 AND d.sucursal_id=$2 AND d.pedido_id=p.id AND d.estado<>'cancelado'
    GROUP BY a.id,a.cliente_nombre,a.mesa,a.confirmado_en ORDER BY a.confirmado_en DESC,a.id LIMIT 100`, scoped(s));
  const {rows: previews} = await pool.query(`
    SELECT operacion AS id, actualizado_en AS fecha, resultado->>'folio' AS folio,
      resultado->'impresion'->>'customer' AS cliente,
      resultado->'impresion'->>'destination' AS mesa,
      resultado->'impresion'->'groups' AS grupos
    FROM borradores_pedido
    WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND estado='finalizado'
      AND resultado->>'real'='false' AND NOT (resultado ? 'cuentaPrueba') AND resultado->'impresion'->>'destinationLabel'='Mesa'
    ORDER BY actualizado_en DESC,operacion LIMIT 20`, scoped(s).slice(0,3));
  return { accounts: rows, previews, testAccounts: await listTestAccounts(s) };
}

export async function getActiveAccount(s, id, db = pool, lock = false) {
  if (!draftUuid(id)) fail(400,'Cuenta inválida.');
  const args = [...scoped(s), id];
  const {rows:[account]} = await db.query(`${roots} AND p.id=$5 ${lock ? 'FOR UPDATE OF p,sm' : ''}`, args);
  if (!account) fail(404,'La cuenta ya no está activa o no puedes consultarla.');
  if (lock) return account;
  const {rows} = await db.query(`
    SELECT p.id AS pedido,p.confirmado_en,d.nombre_producto AS producto,d.cantidad::text,
      d.precio_unitario::text,d.importe_original::text AS importe,d.observaciones,
      sum(d.importe_original) OVER ()::text AS total
    FROM pedidos p JOIN pedidos_detalle d ON (d.empresa_id,d.sucursal_id,d.pedido_id)=(p.empresa_id,p.sucursal_id,p.id)
    WHERE p.empresa_id=$1 AND p.sucursal_id=$2 AND COALESCE(p.pedido_cuenta_id,p.id)=$3
      AND p.estado IN ${active} AND d.estado<>'cancelado'
    ORDER BY p.confirmado_en,p.id,d.secuencia`, [s.empresa_id,s.sucursal_id,id]);
  const result={...account, total:rows[0]?.total ?? '0.00',
    items:rows.map(({total,...item})=>item), canAdd:s.branch.permisos.includes('pedidos.enviar_cocina')};
  return {...result, revision:createHash('sha256').update(JSON.stringify(result.items)).digest('hex')};
}

export async function requestPrebill(s,id,{key,revision}={}) {
  if (process.env.DB_NAME!=='fastrestaurant_v2_test') fail(403,'La impresión de precuentas solo está habilitada en test.');
  if(!draftUuid(key)||typeof revision!=='string') fail(400,'Solicitud de precuenta inválida.');
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    await getActiveAccount(s,id,client,true);
    const account=await getActiveAccount(s,id,client);
    if(account.revision!==revision) fail(409,'La cuenta cambió. Actualiza la precuenta antes de imprimir.');
    await queuePrebill(client,s,id,key,account);
    await client.query('COMMIT');
    return {queued:true};
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
