/* Este archivo reúne la consulta de las cuentas de mesa y el paso de una precuenta a Caja. */
import {prebillLines} from '../../../shared/prebill.mjs';
import {loadCashierCommands} from './cashier-document.repository.js';
import { createHash, randomUUID } from 'node:crypto';
import { pool } from '../config/database.js';
import { ReceiptError } from '../services/inventory-receipt.validation.js';
import { orderHistoryBounds } from '../services/order-history-period.js';
import { draftUuid } from '../services/order-draft.validation.js';
import { queueHistoricalKitchenCopy, queuePrebill, queuePrebillStationTicket } from './kitchen-print.repository.js';

const active = "('confirmado','en_preparacion','listo','servido')";
const completedService = 'terminar_servicio_mesa';
const externalCheckout = 'finalizar_con_precuenta';
const fail = (status, message) => { throw new ReceiptError(status, message); };
const scoped = s => {
  const permissions = s.branch.permisos;
  const all = permissions.includes('pedidos.ver_sucursal');
  if (!all && !permissions.includes('pedidos.ver_propios')) fail(403, 'No tienes permiso para consultar pedidos.');
  return [s.empresa_id, s.sucursal_id, s.usuario_id, all];
};
/* Prepara los datos de cuenta que usa esta operación. */
const accountRoots = (paid) => `
  SELECT p.id,p.codigo,b.resultado->>'folio' AS folio,p.cliente_nombre,p.confirmado_en,sm.personas,sm.id AS sesion,
    mesa.numero AS mesa,
    COALESCE(b.resultado#>>'{impresion,tableNumber}',mesa.numero_area::text) AS numero_mesa,
    COALESCE(b.resultado#>>'{impresion,tableLocation}',mesa.ubicacion) AS ubicacion_mesa,
    EXISTS (SELECT 1 FROM cola_comandas_lan q WHERE q.empresa_id=p.empresa_id AND q.sucursal_id=p.sucursal_id
      AND q.pedido_cuenta_id=p.id AND q.destino='prebill') AS precuenta_en_cola,
    e.nombre AS restaurante, sc.zona_horaria,p.estado,u.nombre_completo AS mesero
  FROM pedidos p
  JOIN sesiones_mesa sm ON (sm.empresa_id,sm.sucursal_id,sm.id)=(p.empresa_id,p.sucursal_id,p.sesion_mesa_id)
  JOIN sucursales sc ON (sc.empresa_id,sc.id)=(p.empresa_id,p.sucursal_id)
  JOIN empresas e ON e.id=p.empresa_id
  JOIN usuarios u ON (u.empresa_id,u.id)=(p.empresa_id,p.tomado_por)
  LEFT JOIN borradores_pedido b
    ON (b.empresa_id,b.sucursal_id,b.usuario_id,b.operacion)=(p.empresa_id,p.sucursal_id,p.confirmado_por,p.clave_operacion)
  JOIN LATERAL (
    SELECT m.numero,m.numero_area,a.nombre AS ubicacion FROM sesiones_mesa_mesas mm
    JOIN mesas m ON (m.empresa_id,m.sucursal_id,m.id)=(mm.empresa_id,mm.sucursal_id,mm.mesa_id)
    JOIN areas_mesas a ON (a.empresa_id,a.sucursal_id,a.id)=(m.empresa_id,m.sucursal_id,m.area_id)
    WHERE (mm.empresa_id,mm.sucursal_id,mm.sesion_mesa_id)=(sm.empresa_id,sm.sucursal_id,sm.id)
      AND mm.hasta IS NOT DISTINCT FROM sm.cerrada_en ORDER BY m.numero,m.id LIMIT 1
  ) mesa ON true
  WHERE p.empresa_id=$1 AND p.sucursal_id=$2 AND p.tipo='local'
    AND p.pedido_cuenta_id IS NULL
    AND ${paid ? "p.estado='finalizado' AND sm.cerrada_en IS NOT NULL" : `p.estado IN ${active} AND (sm.cerrada_en IS NULL OR EXISTS (
      SELECT 1 FROM pedidos_eventos ev WHERE ev.empresa_id=p.empresa_id AND ev.sucursal_id=p.sucursal_id
        AND ev.pedido_id=p.id AND ev.accion='${completedService}'
    ))`}
    AND ($4::boolean OR (p.tomado_por=$3 OR p.creado_por=$3 OR p.confirmado_por=$3))`;

const roots = accountRoots(false);
const paidRoots = accountRoots(true) +
  " AND EXISTS (SELECT 1 FROM pedidos_eventos e WHERE e.empresa_id=$1 AND e.sucursal_id=$2 AND e.pedido_id=p.id AND e.accion='cobrar_cuenta_mesa')";

/* Un cobro sigue en la jornada mientras alguno de sus pagos pertenezca a un turno sin cerrar. */
const cashShiftPending = `EXISTS (SELECT 1 FROM pagos pago JOIN turnos_caja turno
  ON (turno.empresa_id,turno.sucursal_id,turno.id)=(pago.empresa_id,pago.sucursal_id,pago.turno_id)
  WHERE pago.empresa_id=$1 AND pago.sucursal_id=$2 AND cobro.datos->'payments' ? pago.id::text
    AND turno.estado IN ('abierto','cerrando'))`;

/* Comprueba que el usuario puede consultar pedidos de la sucursal y ver sus datos financieros. */
export function assertCashierScope(s) {
  if (!s.branch.permisos.includes('dashboard.finanzas.ver') || !s.branch.permisos.includes('pedidos.ver_sucursal')) {
    fail(403,'No tienes permiso para consultar las precuentas de caja.');
  }
}

/* Solo el permiso de auditoría amplía el historial de Caja a otros cajeros. */
export const canAuditCashier = s => s.branch.permisos.includes('caja.historial_sucursal.ver');

async function assertPaidCashierAccess(s,id) {
  if (!draftUuid(id)) fail(404,'Cobro no disponible.');
  const {rowCount} = await pool.query(`SELECT 1 FROM pedidos_eventos
    WHERE empresa_id=$1 AND sucursal_id=$2 AND pedido_id=$3 AND accion='cobrar_cuenta_mesa'
      AND ($5::boolean OR usuario_id=$4) LIMIT 1`,
  [s.empresa_id,s.sucursal_id,id,s.usuario_id,canAuditCashier(s)]);
  if (!rowCount) fail(404,'Cobro no disponible.');
}

/* Lista los cobros confirmados de la sucursal con fecha, importe, método y cajero. */
export async function listPaidCashierAccounts(s) {
  assertCashierScope(s);
  const {rows} = await pool.query(`WITH cerradas AS (${paidRoots})
    SELECT a.id,a.codigo,a.folio,a.cliente_nombre AS cliente,a.mesa,a.mesero,a.confirmado_en,
      evento.ocurrido_en AS pagado_en, evento.datos->>'total' AS total,
      evento.datos->>'method' AS metodo, cashier.nombre_completo AS cajero,
      ARRAY(SELECT concat_ws(' ',p.codigo,b.resultado->>'folio') FROM pedidos p
        LEFT JOIN borradores_pedido b ON (b.empresa_id,b.sucursal_id,b.usuario_id,b.operacion)
          =(p.empresa_id,p.sucursal_id,p.confirmado_por,p.clave_operacion)
        WHERE p.empresa_id=$1 AND p.sucursal_id=$2 AND p.pedido_cuenta_id=a.id) AS codigos_comandas
    FROM cerradas a JOIN pedidos_eventos evento ON evento.empresa_id=$1 AND evento.sucursal_id=$2
      AND evento.pedido_id=a.id AND evento.accion='cobrar_cuenta_mesa'
    JOIN usuarios cashier ON (cashier.empresa_id,cashier.id)=(evento.empresa_id,evento.usuario_id)
    WHERE ($5::boolean OR evento.usuario_id=$3)
    ORDER BY evento.ocurrido_en DESC,a.id`, [...scoped(s),canAuditCashier(s)]);
  return {accounts: rows};
}

/* Carga la cuenta cobrada junto con la precuenta archivada, las comandas y el comprobante disponible. */
export async function getPaidCashierAccount(s,id) {
  assertCashierScope(s);
  await assertPaidCashierAccess(s,id);
  const account = await getActiveAccount(s,id,pool,false,true);
  if (process.env.DB_NAME !== 'fastrestaurant_v2_test') return account;
  const {rows:[attachment]} = await readTransferAttachment(s,id,"c.nombre,c.tipo,e.datos->>'method' AS metodo");
  /* Recupera el cobro confirmado y sus documentos archivados, si existen. */
  const {rows:[payment]} = await pool.query(`SELECT e.ocurrido_en AS pagado_en,
    e.datos->>'method' AS metodo,e.datos->>'total' AS total,e.datos->>'propina' AS propina,cashier.nombre_completo AS cajero,
    NULLIF(e.datos->>'notes','') AS notas,
    e.datos->'comprobante_interno' AS comprobante_interno,
    e.datos->'descuento_tercera_edad' AS descuento_tercera_edad,
    e.datos->'descuento_promocion' AS descuento_promocion,
    CASE e.datos->>'method'
      WHEN 'card' THEN jsonb_build_object(
        'marca',NULLIF(e.datos#>>'{details,brand}',''),
        'banco',NULLIF(e.datos#>>'{details,bank}',''),
        'ultimos_digitos',substring(e.datos#>>'{details,lastFour}' FROM '^[0-9]{4}$'),
        'autorizacion',NULLIF(e.datos#>>'{details,authorization}',''),
        'tipo_tarjeta',NULLIF(e.datos#>>'{details,transaction}',''))
      WHEN 'transfer' THEN jsonb_build_object(
        'banco',e.datos#>>'{details,bank}','referencia',e.datos#>>'{details,reference}',
        'titular',e.datos#>>'{details,sender}','fecha',e.datos#>>'{details,date}','hora',e.datos#>>'{details,time}')
      WHEN 'cash' THEN jsonb_build_object('recibido',e.datos#>>'{details,received}')
    END AS datos_pago,
    r.precuenta,r.comandas
    FROM pedidos_eventos e JOIN usuarios cashier ON (cashier.empresa_id,cashier.id)=(e.empresa_id,e.usuario_id)
    LEFT JOIN respaldos_cobro r ON (e.empresa_id,e.sucursal_id,e.id)=(r.empresa_id,r.sucursal_id,r.evento_cobro_id)
    WHERE e.empresa_id=$1 AND e.sucursal_id=$2 AND e.pedido_id=$3 AND e.accion='cobrar_cuenta_mesa'`,
  [s.empresa_id,s.sucursal_id,id]);
  const {precuenta,comandas,comprobante_interno,...paymentInfo} = payment;
  const accountWithEstimates = await addEstimatedIsv(s,account,pool);
  const hasBreakdown = accountWithEstimates.items.some(item => item.tasa_isv !== null || item.isv_estimado);
  const precuenta_caja = (comprobante_interno || paymentInfo.descuento_tercera_edad) && precuenta ? precuenta : (hasBreakdown || paymentInfo.propina != null
    ? prebillLines({
      ...accountWithEstimates,propina:paymentInfo.propina,total_con_propina:paymentInfo.total,
    },{includeEstimates:true})
    : precuenta?.filter(line => !line.startsWith('Destino: ')));
  const recibo = comprobante_interno ?? prebillLines({
    ...accountWithEstimates, descuento_tercera_edad:paymentInfo.descuento_tercera_edad, propina:paymentInfo.propina,
  }, {includeEstimates:true,payment:{...paymentInfo,recibido:paymentInfo.datos_pago?.recibido}});
  return {...account, precuenta_caja, comprobante_interno:recibo, cobro:paymentInfo, comprobante:attachment ?? null,
    respaldo:precuenta ? {precuenta,comandas} : null,
    comandas_historicas:precuenta ? [] : await loadCashierCommands(pool,[s.empresa_id,s.sucursal_id],account)};
}

/* Recupera los datos del archivo asociado al evento de cobro, dentro de la empresa y sucursal de la sesión. */
function readTransferAttachment(s,id,columns) {
  return pool.query(`SELECT ${columns} FROM comprobantes_cobro c JOIN pedidos_eventos e
    ON (e.empresa_id,e.sucursal_id,e.id)=(c.empresa_id,c.sucursal_id,c.evento_cobro_id)
    JOIN pedidos p ON (p.empresa_id,p.sucursal_id,p.id)=(e.empresa_id,e.sucursal_id,e.pedido_id)
    WHERE e.empresa_id=$1 AND e.sucursal_id=$2 AND e.pedido_id=$3 AND e.accion='cobrar_cuenta_mesa'
      AND p.estado='finalizado'`,[s.empresa_id,s.sucursal_id,id]);
}

/* Busca el archivo de un cobro finalizado y comprueba que pertenece a la sucursal del usuario. */
export async function getTransferAttachment(s,id) {
  assertCashierScope(s);
  if (process.env.DB_NAME !== 'fastrestaurant_v2_test' || !draftUuid(id)) fail(404,'Comprobante no disponible.');
  await assertPaidCashierAccess(s,id);
  const {rows:[attachment]} = await readTransferAttachment(s,id,'c.nombre,c.tipo,c.contenido');
  if (!attachment) fail(404,'Comprobante no disponible.');
  return attachment;
}

/* Consulta los totales de las cuentas de mesa abiertas y puede limitar el resultado a las que esperan cobro. */
export async function listAccounts(s, pendingOnly = false, db = pool) {
  const {rows} = await db.query(`WITH abiertas AS (${roots})
    SELECT a.id,a.codigo,a.folio,a.cliente_nombre AS cliente,a.mesa,a.numero_mesa,a.ubicacion_mesa,a.personas,a.confirmado_en,
      a.estado,a.mesero,servicio.terminado_en,
      CASE WHEN $6::boolean THEN array_agg(DISTINCT p.codigo) END AS codigos_comandas,
      servicio.terminado_en IS NOT NULL AS servicio_terminado,
      COALESCE(sum(d.importe_original),0)::text AS total
    FROM abiertas a
    LEFT JOIN pedidos p ON p.empresa_id=$1 AND p.sucursal_id=$2
      AND COALESCE(p.pedido_cuenta_id,p.id)=a.id AND p.estado IN ${active}
    LEFT JOIN pedidos_detalle d ON d.empresa_id=$1 AND d.sucursal_id=$2 AND d.pedido_id=p.id AND d.estado<>'cancelado'
    LEFT JOIN LATERAL (SELECT max(ev.ocurrido_en) AS terminado_en FROM pedidos_eventos ev
      WHERE ev.empresa_id=$1 AND ev.sucursal_id=$2 AND ev.pedido_id=a.id AND ev.accion=$5) servicio ON true
    WHERE CASE WHEN $6::boolean THEN servicio.terminado_en IS NOT NULL
      ELSE servicio.terminado_en IS NULL OR (servicio.terminado_en AT TIME ZONE a.zona_horaria)::date
        = (CURRENT_TIMESTAMP AT TIME ZONE a.zona_horaria)::date END
    GROUP BY a.id,a.codigo,a.folio,a.cliente_nombre,a.mesa,a.numero_mesa,a.ubicacion_mesa,a.personas,a.confirmado_en,a.estado,a.mesero,servicio.terminado_en
    ORDER BY CASE WHEN $6::boolean THEN servicio.terminado_en END ASC, a.confirmado_en DESC,a.id
    LIMIT CASE WHEN $6::boolean THEN NULL ELSE 100 END`, [...scoped(s), completedService, pendingOnly]);
  return rows;
}

const externalActiveOrder = `p.empresa_id=$1 AND p.sucursal_id=$2
  AND ($4::boolean OR $3 IN (p.tomado_por,p.creado_por,p.confirmado_por))
  AND p.tipo IN ('delivery','pickup') AND p.estado IN ${active}`;

export async function countActiveAccounts(s, db = pool) {
  const {rows:[result]} = await db.query(`WITH cuentas AS (${roots})
    SELECT (count(*) + (SELECT count(*) FROM pedidos p WHERE ${externalActiveOrder}))::int AS count FROM cuentas a
    WHERE NOT EXISTS (
      SELECT 1 FROM pedidos_eventos ev WHERE ev.empresa_id=$1 AND ev.sucursal_id=$2
        AND ev.pedido_id=a.id AND ev.accion=$5
    )`, [...scoped(s),completedService]);
  return result;
}

export async function countPendingCashierAccounts(s) {
  assertCashierScope(s);
  const {rows:[result]} = await pool.query(`WITH cuentas AS (${roots})
    SELECT count(*)::int AS count FROM cuentas a
    WHERE EXISTS (
      SELECT 1 FROM pedidos_eventos ev WHERE ev.empresa_id=$1 AND ev.sucursal_id=$2
        AND ev.pedido_id=a.id AND ev.accion=$5
    )`, [...scoped(s),completedService]);
  return result;
}

/* Devuelve a Caja las cuentas cuyo servicio ya terminó y siguen pendientes de cobro. */
export async function listPendingCashierAccounts(s) {
  assertCashierScope(s);
  return { accounts: await listAccounts(s, true) };
}

export async function getPendingCashierAccount(s,id) {
  assertCashierScope(s);
  const account = await getOrderAccount(s,id,false,true);
  if (!account.servicio_terminado) fail(404,'Precuenta pendiente no disponible.');
  const comandas_pendientes = await loadCashierCommands(pool,[s.empresa_id,s.sucursal_id],account);
  return {...account,comandas_pendientes};
}

/* Conserva los dos estados de la jornada. El turno cerrado pasa al historial. */
export async function listActiveAccounts(s) {
  const accounts = await listAccounts(s);
  const {rows: paidToday} = await pool.query(`WITH cobradas AS (${paidRoots})
    SELECT a.id,a.codigo,a.folio,a.cliente_nombre AS cliente,a.mesa,a.numero_mesa,a.ubicacion_mesa,a.personas,a.confirmado_en,
      a.estado,a.mesero,true AS servicio_terminado,true AS pagada,
      cobro.datos->>'total' AS total,servicio.ocurrido_en AS terminado_en
    FROM cobradas a JOIN pedidos_eventos cobro ON cobro.empresa_id=$1 AND cobro.sucursal_id=$2
      AND cobro.pedido_id=a.id AND cobro.accion='cobrar_cuenta_mesa'
    JOIN LATERAL (SELECT max(ev.ocurrido_en) AS ocurrido_en FROM pedidos_eventos ev
      WHERE ev.empresa_id=$1 AND ev.sucursal_id=$2 AND ev.pedido_id=a.id AND ev.accion=$5) servicio ON true
    WHERE (COALESCE(servicio.ocurrido_en,cobro.ocurrido_en) AT TIME ZONE a.zona_horaria)::date
      = (CURRENT_TIMESTAMP AT TIME ZONE a.zona_horaria)::date AND ${cashShiftPending}`,[...scoped(s),completedService]);
  const {rows: external} = await pool.query(`SELECT p.id,p.codigo,b.resultado->>'folio' AS folio,
    p.tipo,p.cliente_nombre AS cliente,p.confirmado_en,p.estado,u.nombre_completo AS mesero,
    CASE WHEN $5::boolean THEN (SELECT sum(d.importe_original)::text FROM pedidos_detalle d
      WHERE (d.empresa_id,d.sucursal_id,d.pedido_id)=(p.empresa_id,p.sucursal_id,p.id) AND d.estado<>'cancelado') END AS total,
    false AS servicio_terminado
    FROM pedidos p JOIN usuarios u ON (u.empresa_id,u.id)=(p.empresa_id,p.tomado_por)
    LEFT JOIN borradores_pedido b ON (b.empresa_id,b.sucursal_id,b.usuario_id,b.operacion)
      =(p.empresa_id,p.sucursal_id,p.confirmado_por,p.clave_operacion)
    WHERE ${externalActiveOrder} ORDER BY p.confirmado_en DESC NULLS LAST,p.id LIMIT 100`,
  [...scoped(s),s.branch.permisos.includes('dashboard.finanzas.ver')]);
  return {accounts:[...new Map([...accounts,...paidToday,...external].map(account=>[account.id,account])).values()]};
}

const historyScope = `p.empresa_id=$1 AND p.sucursal_id=$2
  AND ($4::boolean OR $3 IN (p.tomado_por,p.creado_por,p.confirmado_por))`;
const archivedState = `(p.estado='finalizado' OR (p.tipo IN ('delivery','pickup') AND p.estado='cancelado'))`;
const archivedOrder = `${historyScope} AND ${archivedState}`;
const historicalOrder = `${historyScope} AND (${archivedState} OR (
  p.estado<>'borrador' AND coalesce(p.confirmado_en,p.creado_en) <
    ((CURRENT_TIMESTAMP AT TIME ZONE sc.zona_horaria)::date::timestamp AT TIME ZONE sc.zona_horaria)
))`;

/* Lista pedidos archivados y pedidos de días anteriores según el alcance del usuario. */
export async function listOrderHistory(s,pageValue,filters) {
  const page = Number(pageValue ?? '1');
  if (!Number.isSafeInteger(page) || page<1 || page>214748364) fail(400,'Página de historial inválida.');
  const scope = scoped(s);
  const bounds = orderHistoryBounds(filters,s.branch.zona_horaria);
  const {rows:[result]} = await pool.query(`WITH archivados AS MATERIALIZED (
    SELECT p.id,p.codigo,b.resultado->>'folio' AS folio,p.tipo,p.cliente_nombre AS cliente,p.confirmado_en,
      coalesce(p.confirmado_en,p.creado_en) AS fecha_pedido,
      p.estado,u.nombre_completo AS mesero,mesa.numero AS mesa,
      COALESCE(b.resultado#>>'{impresion,tableNumber}',mesa.numero_area::text,mesa.numero) AS numero_mesa,
      COALESCE(b.resultado#>>'{impresion,tableLocation}',mesa.ubicacion) AS ubicacion_mesa,
      cobro.id IS NOT NULL AS pagada
    FROM pedidos p
    JOIN sucursales sc ON (sc.empresa_id,sc.id)=(p.empresa_id,p.sucursal_id)
    JOIN usuarios u ON (u.empresa_id,u.id)=(p.empresa_id,p.tomado_por)
    LEFT JOIN borradores_pedido b ON (b.empresa_id,b.sucursal_id,b.usuario_id,b.operacion)
      =(p.empresa_id,p.sucursal_id,p.confirmado_por,p.clave_operacion)
    LEFT JOIN LATERAL (
      SELECT m.numero,m.numero_area,a.nombre AS ubicacion FROM sesiones_mesa_mesas mm
      JOIN mesas m ON (m.empresa_id,m.sucursal_id,m.id)=(mm.empresa_id,mm.sucursal_id,mm.mesa_id)
      JOIN areas_mesas a ON (a.empresa_id,a.sucursal_id,a.id)=(m.empresa_id,m.sucursal_id,m.area_id)
      WHERE (mm.empresa_id,mm.sucursal_id,mm.sesion_mesa_id)=(p.empresa_id,p.sucursal_id,p.sesion_mesa_id)
      ORDER BY mm.desde DESC,m.numero LIMIT 1
    ) mesa ON true
    LEFT JOIN pedidos_eventos cobro ON (cobro.empresa_id,cobro.sucursal_id,cobro.pedido_id)
      =(p.empresa_id,p.sucursal_id,COALESCE(p.pedido_cuenta_id,p.id)) AND cobro.accion='cobrar_cuenta_mesa'
    WHERE ${historicalOrder}
      AND ($7::date IS NULL OR coalesce(p.confirmado_en,p.creado_en) >= ($7::date::timestamp AT TIME ZONE sc.zona_horaria))
      AND ($8::date IS NULL OR coalesce(p.confirmado_en,p.creado_en) < ($8::date::timestamp AT TIME ZONE sc.zona_horaria))
  )
  SELECT (SELECT count(*)::integer FROM archivados) AS total,
    COALESCE((SELECT jsonb_agg(to_jsonb(pagina) || jsonb_build_object('total',
      CASE WHEN $6::boolean THEN COALESCE(
        (SELECT sum(v.exigible)::text FROM cuentas c JOIN v_saldos_cuentas v
          ON (v.empresa_id,v.sucursal_id,v.cuenta_id)=(c.empresa_id,c.sucursal_id,c.id)
          WHERE (c.empresa_id,c.sucursal_id,c.pedido_id)=($1,$2,pagina.id)),
        (SELECT sum(d.importe_original)::text FROM pedidos_detalle d
          WHERE (d.empresa_id,d.sucursal_id,d.pedido_id)=($1,$2,pagina.id) AND d.estado<>'cancelado')) END)
      ORDER BY fecha_pedido DESC,id) FROM
      (SELECT * FROM archivados ORDER BY fecha_pedido DESC,id LIMIT 10 OFFSET $5) pagina),'[]'::jsonb) AS orders`,
  [...scope,(page-1)*10,s.branch.permisos.includes('dashboard.finanzas.ver'),...bounds]);
  return {...result,page,pageSize:10};
}

/* Abre un pedido del historial y recupera sus documentos de consulta. */
export async function getOrderHistoryDetail(s,id,view='history') {
  if (!draftUuid(id)) fail(404,'Pedido histórico no disponible.');
  const dashboardScope = 'p.empresa_id=$1 AND p.sucursal_id=$2 AND ($4::boolean OR p.tomado_por=$3)';
  const orderScope = view === 'dashboard' ? dashboardScope : view === 'external-active' ? externalActiveOrder : view === 'external-document'
    ? `(${externalActiveOrder} OR (p.tipo IN ('delivery','pickup') AND ${archivedOrder}))` : historicalOrder;
  const {rows:[order]} = await pool.query(`SELECT p.id,p.codigo,p.tipo,p.estado,p.cliente_nombre,p.confirmado_en,
    b.resultado->>'folio' AS folio,u.nombre_completo AS mesero,
    COALESCE(p.pedido_cuenta_id,p.id) AS cuenta_id,cobro.id AS evento_id,
    cierre.datos->'precuenta' AS precuenta_cierre,cierre.datos->>'revision' AS revision_cierre,
    cobro.usuario_id AS cajero_id,cobro.ocurrido_en AS pagado_en,
    cobro.datos->>'total' AS total_pagado,cobro.datos->>'method' AS metodo_pago,
    cobro.datos->>'propina' AS propina,cobro.datos#>>'{details,received}' AS efectivo_recibido,
    cobro.datos->'descuento_tercera_edad' AS descuento_tercera_edad,
    cobro.datos->'descuento_promocion' AS descuento_promocion,
    cobro.datos->'comprobante_interno' AS comprobante_interno,sc.zona_horaria,e.nombre AS restaurante,mesa.numero AS mesa,mesa.numero_area AS numero_mesa,mesa.ubicacion AS ubicacion_mesa
    FROM pedidos p
    JOIN usuarios u ON (u.empresa_id,u.id)=(p.empresa_id,p.tomado_por)
    LEFT JOIN borradores_pedido b ON (b.empresa_id,b.sucursal_id,b.usuario_id,b.operacion)
      =(p.empresa_id,p.sucursal_id,p.confirmado_por,p.clave_operacion)
    JOIN empresas e ON e.id=p.empresa_id
    JOIN sucursales sc ON (sc.empresa_id,sc.id)=(p.empresa_id,p.sucursal_id)
    LEFT JOIN LATERAL (
      SELECT m.numero,m.numero_area,a.nombre AS ubicacion FROM sesiones_mesa_mesas mm
      JOIN mesas m ON (m.empresa_id,m.sucursal_id,m.id)=(mm.empresa_id,mm.sucursal_id,mm.mesa_id)
      JOIN areas_mesas a ON (a.empresa_id,a.sucursal_id,a.id)=(m.empresa_id,m.sucursal_id,m.area_id)
      WHERE (mm.empresa_id,mm.sucursal_id,mm.sesion_mesa_id)=(p.empresa_id,p.sucursal_id,p.sesion_mesa_id)
      ORDER BY mm.desde DESC,m.numero LIMIT 1
    ) mesa ON true
    LEFT JOIN pedidos_eventos cobro ON (cobro.empresa_id,cobro.sucursal_id,cobro.pedido_id)
      =(p.empresa_id,p.sucursal_id,COALESCE(p.pedido_cuenta_id,p.id)) AND cobro.accion='cobrar_cuenta_mesa'
    LEFT JOIN pedidos_eventos cierre ON (cierre.empresa_id,cierre.sucursal_id,cierre.pedido_id)
      =(p.empresa_id,p.sucursal_id,p.id) AND cierre.accion='${externalCheckout}'
    WHERE ${orderScope} AND p.id=$5`, [...scoped(s),id]);
  if (!order) fail(404,'Pedido histórico no disponible.');

  const scope = [s.empresa_id,s.sucursal_id];
  const financial = s.branch.permisos.includes('dashboard.finanzas.ver');
  const canViewPayment = order.evento_id && financial && s.branch.permisos.includes('pedidos.ver_sucursal')
    && (canAuditCashier(s) || order.cajero_id===s.usuario_id);
  const canViewPrebill = order.tipo === 'local' && canViewPayment;
  // La precuenta reúne toda la cuenta. Las comandas de esta vista corresponden solo al pedido elegido.
  const {rows:[archive]} = order.evento_id && process.env.DB_NAME==='fastrestaurant_v2_test'
    ? await pool.query(`SELECT CASE WHEN $4::boolean THEN precuenta END AS precuenta,
      (SELECT jsonb_agg(doc ORDER BY posicion)
        FROM jsonb_array_elements(comandas) WITH ORDINALITY AS command(doc,posicion)
        WHERE doc->>'codigo'=$5) AS comandas
      FROM respaldos_cobro WHERE empresa_id=$1 AND sucursal_id=$2 AND evento_cobro_id=$3`,
    [...scope,order.evento_id,Boolean(canViewPrebill),order.codigo]) : {rows:[]};
  let precuenta = order.precuenta_cierre ?? archive?.precuenta ?? null;
  let reimpresion = order.precuenta_cierre ? {id:order.id,revision:order.revision_cierre,pagada:false} : null;
  let cobro = null;
  if (canViewPrebill && process.env.DB_NAME==='fastrestaurant_v2_test') {
    const account = await getPaidCashierAccount(s,order.cuenta_id);
    precuenta = account.precuenta_caja ?? precuenta ?? prebillLines(account);
    reimpresion = {id:account.id,revision:account.revision};
    cobro = {...account.cobro,comprobante:account.comprobante?.nombre ?? null};
  } else if (!precuenta && canViewPrebill) {
    const account = await getActiveAccount(s,order.cuenta_id,pool,false,true);
    precuenta = prebillLines(account);
  }
  const {rows:items} = await pool.query(`SELECT id AS detalle_id,nombre_producto AS producto,cantidad::text,observaciones,
    CASE WHEN $4::boolean THEN jsonb_path_query_first(impuestos_snapshot,'$[*] ? (@.codigo == "ISV" && (@.tasa == 15 || @.tasa == 18))') -> 'tasa' END AS tasa_isv,
    CASE WHEN $4::boolean THEN importe_impuesto::text END AS importe_isv,
    CASE WHEN $4::boolean THEN (importe_original-importe_impuesto)::text END AS subtotal_sin_isv,
    CASE WHEN $4::boolean THEN precio_unitario::text END AS precio_unitario,
    CASE WHEN $4::boolean THEN importe_original::text END AS importe
    FROM pedidos_detalle WHERE empresa_id=$1 AND sucursal_id=$2 AND pedido_id=$3 AND estado<>'cancelado'
    ORDER BY secuencia,id`, [...scope,id,financial]);
  let comprobante_interno = null;
  if (order.tipo !== 'local' && financial && order.estado !== 'cancelado') {
    const total = (items.reduce((sum,item)=>sum+Math.round(Number(item.importe)*100),0)/100).toFixed(2);
    const account = await addEstimatedIsv(s,{...order,items,total},pool);
    precuenta = prebillLines({...account,propina:null,descuento_tercera_edad:null,descuento_promocion:null},{includeEstimates:true});
    if (canViewPayment && order.total_pagado != null) {
      comprobante_interno = order.comprobante_interno ?? prebillLines(account,{includeEstimates:true,payment:{
        pagado_en:order.pagado_en,metodo:order.metodo_pago,total:order.total_pagado,recibido:order.efectivo_recibido,
      }});
    }
  }
  const commands = archive?.comandas ?? await loadCashierCommands(pool,scope,order,{includeRelated:false});
  return {id:order.id,codigo:order.codigo,folio:order.folio,tipo:order.tipo,estado:order.estado,
    cliente_nombre:order.cliente_nombre,confirmado_en:order.confirmado_en,mesero:order.mesero,
    mesa:order.mesa,numero_mesa:order.numero_mesa,ubicacion_mesa:order.ubicacion_mesa,
    items,precuenta,comprobante_interno,reimpresion,cobro,comandas:commands.map(({id,folio,codigo,estacion,revision,lineas,enviado_en}) =>
    ({id,folio,codigo,estacion,revision,lineas,enviado_en}))};
}

export async function getOrderAccount(s,id,paid,previewIsv = false,db = pool) {
  if (paid) await assertPaidCashierAccess(s,id);
  const showPreview = previewIsv && !paid && process.env.DB_NAME === 'fastrestaurant_v2_test';
  if (showPreview) assertCashierScope(s);
  const account = await getActiveAccount(s,id,db,false,paid);
  return showPreview && account.servicio_terminado ? addEstimatedIsv(s,account,db) : account;
}

export async function addEstimatedIsv(s,account,db) {
  const legacyIds = account.items.filter(item => item.tasa_isv === null).map(item => item.detalle_id);
  if (!legacyIds.length) return account;

  const {rows} = await db.query(`
    SELECT d.id,t.tasa AS tasa_isv,round(d.importe_original*t.tasa/(100+t.tasa),2)::text AS importe_isv,
      (d.importe_original-round(d.importe_original*t.tasa/(100+t.tasa),2))::text AS subtotal_sin_isv
    FROM pedidos_detalle d
    JOIN productos_sucursales ps ON (ps.empresa_id,ps.sucursal_id,ps.id)=(d.empresa_id,d.sucursal_id,d.producto_sucursal_id)
    CROSS JOIN LATERAL (SELECT (jsonb_path_query_first(ps.configuracion_impuestos,
      '$[*] ? (@.codigo == "ISV" && (@.tasa == 15 || @.tasa == 18))') ->> 'tasa')::int AS tasa) t
    WHERE d.empresa_id=$1 AND d.sucursal_id=$2 AND d.id=ANY($3::uuid[]) AND ps.impuesto_incluido AND t.tasa IS NOT NULL`,
    [s.empresa_id,s.sucursal_id,legacyIds]);
  const estimates = new Map(rows.map(({id,...tax}) => [id,tax]));
  return {...account, items:account.items.map(item => estimates.has(item.detalle_id)
    ? {...item,isv_estimado:estimates.get(item.detalle_id)} : item)};
}

/* Busca la cuenta y reúne sus productos y comandas. Cuando otra operación va a modificarla, puede bloquear su fila durante la consulta. */
export async function getActiveAccount(s, id, db = pool, lock = false, paid = false) {
  if (!draftUuid(id)) fail(400,'Cuenta inválida.');
  const args = [...scoped(s), id];
  const {rows:[account]} = await db.query(`${paid ? paidRoots : roots} AND p.id=$5 ${lock ? 'FOR UPDATE OF p,sm' : ''}`, args);
  if (!account) fail(404,'La cuenta ya no está activa o no puedes consultarla.');
  if (lock) return account;
  const {rows} = await db.query(`
    SELECT p.id AS pedido,p.codigo AS codigo_pedido,p.confirmado_en,d.id AS detalle_id,d.nombre_producto AS producto,d.cantidad::text,
      d.precio_unitario::text,d.importe_original::text AS importe,d.observaciones,
      jsonb_path_query_first(d.impuestos_snapshot,'$[*] ? (@.codigo == "ISV" && (@.tasa == 15 || @.tasa == 18))') -> 'tasa' AS tasa_isv,
      d.importe_impuesto::text AS importe_isv,
      (d.importe_original-d.importe_impuesto)::text AS subtotal_sin_isv,
      prod.receta_snapshot->'ingredients' AS ingredientes,
      sum(d.importe_original) OVER ()::text AS total
    FROM pedidos p JOIN pedidos_detalle d ON (d.empresa_id,d.sucursal_id,d.pedido_id)=(p.empresa_id,p.sucursal_id,p.id)
    LEFT JOIN producciones prod
      ON (prod.empresa_id,prod.sucursal_id,prod.pedido_detalle_id)=(d.empresa_id,d.sucursal_id,d.id)
      AND prod.estado='confirmada'
    WHERE p.empresa_id=$1 AND p.sucursal_id=$2 AND COALESCE(p.pedido_cuenta_id,p.id)=$3
      AND p.estado IN ${paid ? "('finalizado')" : active} AND d.estado<>'cancelado'
    ORDER BY p.confirmado_en,p.id,d.secuencia`, [s.empresa_id,s.sucursal_id,id]);
  /* Identifica la versión de los productos que se mostraron en la precuenta. */
  const revision = createHash('sha256').update(JSON.stringify(rows.map(({total,codigo_pedido,detalle_id,ingredientes,tasa_isv,importe_isv,subtotal_sin_isv,...item}) =>
    tasa_isv === null ? item : {...item,tasa_isv,importe_isv,subtotal_sin_isv}))).digest('hex');
  const items = rows.map(({total,ingredientes,...item}) => ({
    ...item,
    ingredientes: Array.isArray(ingredientes) ? ingredientes
      .filter(ingredient => typeof (ingredient?.name ?? ingredient?.nombre) === 'string')
      .map(ingredient => ({ nombre: ingredient.name ?? ingredient.nombre, porciones: ingredient.portions ?? null })) : null,
  }));
  const {rows: comandas} = await db.query(`
    SELECT c.id,p.id AS pedido,p.codigo AS codigo_pedido,c.revision,c.enviado_en,
      COALESCE((SELECT sum(cd.cantidad*d.precio_unitario)::numeric(18,2) FROM comandas_detalle cd
        JOIN pedidos_detalle d ON (d.empresa_id,d.sucursal_id,d.id)=(cd.empresa_id,cd.sucursal_id,cd.pedido_detalle_id)
        WHERE (cd.empresa_id,cd.sucursal_id,cd.comanda_id)=(c.empresa_id,c.sucursal_id,c.id)),0)::text AS total
    FROM pedidos p JOIN comandas c
      ON (c.empresa_id,c.sucursal_id,c.pedido_id)=(p.empresa_id,p.sucursal_id,p.id)
    WHERE p.empresa_id=$1 AND p.sucursal_id=$2 AND COALESCE(p.pedido_cuenta_id,p.id)=$3
    ORDER BY c.enviado_en,c.id`, [s.empresa_id,s.sucursal_id,id]);
  const servicioTerminado = await hasCompletedService(db,s,id);
  const canOperate = s.branch.permisos.includes('pedidos.enviar_cocina');
  return {...account, pagada:paid, total:rows[0]?.total ?? '0.00', items, comandas, revision,
    servicio_terminado:servicioTerminado, canAdd:!paid && canOperate && !servicioTerminado,
    canFinish:!paid && process.env.DB_NAME==='fastrestaurant_v2_test' && canOperate && !servicioTerminado};
}

/* Comprueba si quedó guardado el evento que marca el servicio como terminado. */
async function hasCompletedService(db,s,id) {
  const {rows:[result]} = await db.query(`
    SELECT EXISTS (SELECT 1 FROM pedidos_eventos
      WHERE empresa_id=$1 AND sucursal_id=$2 AND pedido_id=$3 AND accion=$4) AS terminado
  `, [s.empresa_id,s.sucursal_id,id,completedService]);
  return result.terminado;
}

/* Impide agregar más consumos a una cuenta que el mesero ya entregó a Caja. */
export async function assertAccountAcceptsConsumption(db,s,id) {
  if (await hasCompletedService(db,s,id)) fail(409,'El servicio de esta cuenta ya terminó y está pendiente de cobro.');
}

async function closedPrebill(db,s,id) {
  const {rows:[document]} = await db.query(`SELECT e.datos->>'revision' AS revision,e.datos->'precuenta' AS precuenta
    FROM pedidos p JOIN pedidos_eventos e
      ON (e.empresa_id,e.sucursal_id,e.pedido_id)=(p.empresa_id,p.sucursal_id,p.id)
    WHERE ${historyScope} AND p.id=$5 AND p.estado='finalizado' AND e.accion=$6`,
  [...scoped(s),id,externalCheckout]);
  return document;
}

/* Cierra el servicio de mesa y conserva la precuenta para el cobro externo. */
export async function finishAccountService(s,id,command,connection) {
  const {revision} = command ?? {};
  if (process.env.DB_NAME!=='fastrestaurant_v2_test' || !s.branch.permisos.includes('pedidos.enviar_cocina')) {
    fail(403,'No tienes permiso para terminar el servicio de esta cuenta en test.');
  }
  if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) fail(400,'Versión de la precuenta inválida.');
  if (!draftUuid(id)) fail(400,'Cuenta inválida.');
  const scope = [...scoped(s), id];
  const client = connection ?? await pool.connect();
  try {
    /* Inicia una transacción para que los cambios de esta operación se guarden juntos. */
    if (!connection) await client.query('BEGIN');
    const {rows:[destination]} = await client.query('SELECT current_database() AS db,current_user AS actor');
    if (destination.db !== 'fastrestaurant_v2_test' || destination.actor !== 'fastrestaurant_v2_app') {
      fail(403,'Destino no autorizado.');
    }
    await client.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true),set_config('app.motivo',$3,true)",
      [s.usuario_id,s.id || '','Solicitar cuenta y liberar mesa']);
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('finanzas:'||$1::uuid::text,0))",[s.empresa_id]);
    const prior = await closedPrebill(client,s,id);
    if (prior) {
      if (prior.revision !== revision) fail(409,'La cuenta ya se finalizó con otra versión de la precuenta.');
      const {rowCount} = await client.query(`SELECT 1 FROM cola_comandas_lan
        WHERE empresa_id=$1 AND sucursal_id=$2 AND pedido_cuenta_id=$3 AND destino='prebill' AND clave=$3`,
      [s.empresa_id,s.sucursal_id,id]);
      if (!connection) await client.query('COMMIT');
      return { servicio_terminado:true, queued:rowCount > 0, precuenta:prior.precuenta };
    }
    // El envío de consumos también bloquea primero la sesión de mesa.
    const {rows:[locked]} = await client.query(`${roots} AND p.id=$5 FOR UPDATE OF sm`, scope);
    if (!locked) fail(404,'La cuenta ya no está activa o no puedes consultarla.');
    await getActiveAccount(s,id,client,true);
    const account = await getActiveAccount(s,id,client);
    if (account.revision !== revision) fail(409,'La cuenta cambió. Abre de nuevo la precuenta antes de finalizar el pedido.');
    if (!account.items.length) fail(409,'La cuenta no tiene consumos para generar la precuenta.');
    const precuenta = prebillLines(account);
    const sessionScope = [s.empresa_id,s.sucursal_id,locked.sesion];
    const {rows:[otherOrders]} = await client.query(`SELECT EXISTS (
      SELECT 1 FROM pedidos WHERE empresa_id=$1 AND sucursal_id=$2 AND sesion_mesa_id=$3
        AND estado<>'cancelado' AND COALESCE(pedido_cuenta_id,id)<>$4
    ) AS present`, [...sessionScope,id]);
    if (otherOrders.present) fail(409,'La mesa tiene otros pedidos que deben resolverse antes de liberarla.');
    const {rows:[closed]} = await client.query(`UPDATE sesiones_mesa
      SET cerrada_en=clock_timestamp(),cerrada_por=$4,version=version+1
      WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3 AND cerrada_en IS NULL RETURNING cerrada_en::text`,
    [...sessionScope,s.usuario_id]);
    if (closed) {
      await client.query(`UPDATE sesiones_mesa_mesas SET hasta=$4
        WHERE empresa_id=$1 AND sucursal_id=$2 AND sesion_mesa_id=$3 AND hasta IS NULL`,
      [...sessionScope,closed.cerrada_en]);
    }

    await client.query(`UPDATE pedidos SET estado='finalizado',modificado_por=$4,version=version+1
      WHERE empresa_id=$1 AND sucursal_id=$2 AND COALESCE(pedido_cuenta_id,id)=$3 AND estado IN ${active}`,
    [s.empresa_id,s.sucursal_id,id,s.usuario_id]);
    await client.query(`INSERT INTO pedidos_eventos
      (empresa_id,sucursal_id,pedido_id,usuario_id,accion,estado_anterior,estado_nuevo,datos,clave_evento)
      VALUES ($1,$2,$3,$4,$5,$6,'finalizado',$7,gen_random_uuid())`,
    [s.empresa_id,s.sucursal_id,id,s.usuario_id,externalCheckout,account.estado,{revision,precuenta}]);

    let queued = true;
    await client.query('SAVEPOINT imprimir_precuenta');
    try {
      await queuePrebillStationTicket(client,s,id,id,precuenta,{label:'La precuenta'});
    } catch {
      await client.query('ROLLBACK TO SAVEPOINT imprimir_precuenta');
      queued = false;
    }
    await client.query('RELEASE SAVEPOINT imprimir_precuenta');
    if (!connection) await client.query('COMMIT');
    return { servicio_terminado:true, queued, precuenta };
  } catch (error) {
    /* Revierte los cambios pendientes cuando la operación falla. */
    if (!connection) await client.query('ROLLBACK');
    throw error;
  } finally { if (!connection) client.release(); }
}

/* Comprueba la versión de la precuenta y envía una copia a la cola de impresión. */
export async function requestPrebill(s,id,{key,revision,isvVistaPrevia,pagada}={},connection) {
  if (process.env.DB_NAME!=='fastrestaurant_v2_test') fail(403,'La impresión de precuentas solo está habilitada en test.');
  if(!draftUuid(key)||typeof revision!=='string') fail(400,'Solicitud de precuenta inválida.');
  const client=connection ?? await pool.connect();
  try {
    /* Inicia una transacción para que los cambios de esta operación se guarden juntos. */
    if (!connection) await client.query('BEGIN');
    if (!draftUuid(id)) fail(400,'Cuenta inválida.');
    const closed = pagada !== true ? await closedPrebill(client,s,id) : null;
    if (closed) {
      if (closed.revision !== revision) fail(409,'Actualiza la precuenta antes de imprimir.');
      await queuePrebillStationTicket(client,s,id,key,closed.precuenta,{label:'La precuenta'});
      if (!connection) await client.query('COMMIT');
      return {queued:true};
    }
    if (pagada !== true) await getActiveAccount(s,id,client,true);
    const includeEstimates = isvVistaPrevia === true;
    const account = pagada === true
      ? await getPaidCashierAccount(s,id)
      : await getOrderAccount(s,id,false,includeEstimates,client);
    if(account.revision!==revision) fail(409,'La cuenta cambió. Actualiza la precuenta antes de imprimir.');
    await queuePrebill(client,s,id,key,account,{includeEstimates});
    /* Confirma la transacción después de completar las comprobaciones y escrituras. */
    if (!connection) await client.query('COMMIT');
    return {queued:true};
  } catch(error) {
    /* Revierte los cambios pendientes cuando la operación falla. */
    if (!connection) await client.query('ROLLBACK');
    throw error;
  } finally { if (!connection) client.release(); }
}

export async function printInternalCashierReceipt(s,id,{retryJob}={}) {
  if (process.env.DB_NAME !== 'fastrestaurant_v2_test') fail(403,'La impresión de Caja solo está habilitada en test.');
  if (retryJob !== undefined && !draftUuid(retryJob)) fail(400,'Envío anterior inválido.');
  const account = await getPaidCashierAccount(s,id);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const job = await queuePrebillStationTicket(client,s,id,retryJob ?? randomUUID(),account.comprobante_interno,{once:true,retryJob});
    await client.query('COMMIT');
    return job;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function printHistoricalCommand(s, id, commandId, { key } = {}) {
  if (process.env.DB_NAME !== 'fastrestaurant_v2_test' || !s.branch.permisos.includes('pedidos.enviar_cocina')) {
    fail(403, 'No tienes permiso para reenviar comandas a Cocina.');
  }
  if (!draftUuid(commandId) || !draftUuid(key)) fail(400, 'Solicitud de impresión inválida.');
  const order = await getOrderHistoryDetail(s, id);
  if (order.estado === 'cancelado') fail(409, 'El pedido está cancelado.');
  const command = order.comandas.find(item => item.id === commandId);
  if (!command?.lineas?.length) fail(404, 'La comanda no está disponible.');
  return queueHistoricalKitchenCopy(s, order.id, command.id, key, command.lineas);
}

export async function getAccountCommandDocument(s, id, commandId, { paid = false, external = false } = {}) {
  if (!draftUuid(commandId)) fail(400, 'Comanda inválida.');
  const account = external ? await getOrderHistoryDetail(s,id,'external-document') : await getActiveAccount(s,id,pool,false,paid);
  const reference = account.comandas.find(command => command.id === commandId);
  if (!reference) fail(404, 'La comanda no pertenece a la cuenta.');
  const command = external ? reference : (await loadCashierCommands(pool,[s.empresa_id,s.sucursal_id],account))
    .find(document => document.id === commandId);
  if (!command?.lineas?.length) fail(404, 'La comanda no está disponible.');
  return { id:command.id, folio:command.folio, codigo:command.codigo, lineas:command.lineas,
    orderId:reference.pedido ?? account.id, cancelled:account.estado === 'cancelado' };
}

export async function printAccountCommand(s, id, commandId, options = {}) {
  if (process.env.DB_NAME !== 'fastrestaurant_v2_test' || !s.branch.permisos.includes('pedidos.enviar_cocina')) {
    fail(403, 'No tienes permiso para reenviar comandas a Cocina.');
  }
  if (!draftUuid(options.key)) fail(400, 'Solicitud de impresión inválida.');
  const command = await getAccountCommandDocument(s,id,commandId,options);
  if (command.cancelled) fail(409, 'El pedido está cancelado.');
  return queueHistoricalKitchenCopy(s,command.orderId,command.id,options.key,command.lineas);
}

export async function printExternalOrderDocument(s,id,{key,document='precuenta'}={}) {
  if (process.env.DB_NAME !== 'fastrestaurant_v2_test') fail(403,'La impresión de pedidos solo está habilitada en test.');
  if (!draftUuid(key) || !['precuenta','comprobante_interno'].includes(document)) fail(400,'Solicitud de impresión inválida.');
  const order = await getOrderHistoryDetail(s,id,'external-document');
  const lines = order[document];
  if (!lines?.length) fail(409,'El documento no está disponible. El comprobante requiere un cobro confirmado.');
  if (document === 'precuenta') {
    await queuePrebillStationTicket(pool,s,id,key,lines,{label:'La precuenta'});
    return {estado:'pendiente'};
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const job = await queuePrebillStationTicket(client,s,id,key,lines,{once:true});
    await client.query('COMMIT');
    return job;
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
