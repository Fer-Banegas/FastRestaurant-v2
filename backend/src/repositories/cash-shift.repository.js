import { hasCapability } from '../config/database-profile.js';
/* Este archivo reúne las aperturas, arqueos, cierres y cobros recientes de cada turno. */
import { createHash } from 'node:crypto';
import { pool } from '../config/database.js';
import { draftUuid } from '../services/order-draft.validation.js';
import { ReceiptError } from '../services/inventory-receipt.validation.js';
import { assertCashierScope, canAuditCashier, listAccounts } from './active-accounts.repository.js';
import { cashDenominations } from '../../../shared/cash-shift.mjs';

const fail = (status,message) => { throw new ReceiptError(status,message); };
const cents = value => Math.round(Number(value) * 100);
/* Prepara los datos de importe que usa esta operación. */
const amount = value => {
  if (typeof value !== 'string' || !/^\d{1,7}(?:\.\d{1,2})?$/.test(value)) fail(400,'Ingresa un importe válido en lempiras.');
  return cents(value);
};
/* Prepara los datos de decimal que usa esta operación. */
const decimal = value => (value/100).toFixed(2);
/* Reúne los datos del turno, sus cobros por método, sus egresos y el último arqueo. */
const summary = `SELECT t.id,t.caja_id,t.cajero_id,t.estado,t.abierto_en,t.cerrado_en,t.observaciones,
  t.fondo_inicial::text,t.efectivo_esperado::text,t.efectivo_contado::text,c.nombre AS caja,u.nombre_completo AS cajero,
  coalesce(p.total,0)::text AS total, coalesce(p.efectivo,0)::text AS efectivo,
  coalesce(p.tarjeta,0)::text AS tarjeta,coalesce(p.transferencia,0)::text AS transferencia,
  coalesce(m.retiros,0)::text AS retiros,(t.fondo_inicial+coalesce(m.neto,0))::text AS saldo,
  cierre.datos->>'fondo' AS fondo_retenido,cierre.datos->>'entrega' AS efectivo_entregado,
  cierre.datos->'pendientes' AS pendientes_relevo,
  arqueo.datos->>'total' AS ultimo_arqueo,arqueo.creado_en AS fecha_arqueo,
  COALESCE(arqueo.datos->>'movimientos'=m.cantidad, false) AS arqueo_vigente
  FROM turnos_caja t JOIN cajas c ON (c.empresa_id,c.sucursal_id,c.id)=(t.empresa_id,t.sucursal_id,t.caja_id)
  JOIN usuarios u ON (u.empresa_id,u.id)=(t.empresa_id,t.cajero_id)
  LEFT JOIN LATERAL (
    SELECT sum(pp.principal+pp.propina) total,
      sum(pp.principal+pp.propina) FILTER (WHERE mp.es_efectivo) efectivo,
      sum(pp.principal+pp.propina) FILTER (WHERE mp.codigo='card') tarjeta,
      sum(pp.principal+pp.propina) FILTER (WHERE mp.codigo='transfer') transferencia
    FROM pagos p JOIN pagos_partes pp ON (pp.empresa_id,pp.sucursal_id,pp.pago_id)=(p.empresa_id,p.sucursal_id,p.id)
    JOIN metodos_pago mp ON (mp.empresa_id,mp.id)=(pp.empresa_id,pp.metodo_id)
    WHERE (p.empresa_id,p.sucursal_id,p.turno_id)=(t.empresa_id,t.sucursal_id,t.id)
  ) p ON true
  LEFT JOIN LATERAL (
    SELECT count(*)::text cantidad,sum(importe_delta) neto,-sum(importe_delta) FILTER (WHERE importe_delta<0) retiros FROM movimientos_caja
    WHERE (empresa_id,sucursal_id,turno_id)=(t.empresa_id,t.sucursal_id,t.id)
  ) m ON true
  LEFT JOIN operaciones_turnos_caja cierre ON (cierre.empresa_id,cierre.sucursal_id,cierre.turno_id)=(t.empresa_id,t.sucursal_id,t.id)
    AND cierre.accion='cerrar'
  LEFT JOIN LATERAL (SELECT datos,creado_en FROM operaciones_turnos_caja
    WHERE (empresa_id,sucursal_id,turno_id)=(t.empresa_id,t.sucursal_id,t.id) AND accion='arqueo'
    ORDER BY creado_en DESC,clave LIMIT 1) arqueo ON true
  WHERE t.empresa_id=$1 AND t.sucursal_id=$2`;

/* Verifica el acceso a Caja y limita las operaciones de turnos a la base de pruebas. */
function requireTest(s) {
  assertCashierScope(s);
  if (!hasCapability('cashier')) fail(403,'Los turnos de caja están habilitados para este entorno.');
}

/* Consulta las cajas asignadas, los turnos propios, los cierres de la sucursal y los cobros recientes del turno. */
export async function readCashShifts(s) {
  requireTest(s);
  const scope = [s.empresa_id,s.sucursal_id];
  const {rows:boxes} = await pool.query(`SELECT c.id,c.nombre,
    NOT EXISTS (SELECT 1 FROM turnos_caja t WHERE (t.empresa_id,t.sucursal_id,t.caja_id)=(c.empresa_id,c.sucursal_id,c.id)
      AND t.estado IN ('abierto','cerrando')) AS disponible
    FROM cajas c JOIN cajas_usuarios cu ON (cu.empresa_id,cu.sucursal_id,cu.caja_id)=(c.empresa_id,c.sucursal_id,c.id)
    WHERE c.empresa_id=$1 AND c.sucursal_id=$2 AND cu.usuario_id=$3 AND cu.activo AND c.activa ORDER BY c.nombre`,
  [...scope,s.usuario_id]);
  const audit = canAuditCashier(s);
  const {rows:shifts} = await pool.query(`${summary} AND (t.cajero_id=$3 OR $4::boolean)
    ORDER BY t.cerrado_en DESC NULLS FIRST,t.abierto_en DESC,t.id`,[...scope,s.usuario_id,audit]);
  /* Busca pagos recientes solo para los turnos abiertos o en cierre del cajero. */
  const open = shifts.filter(shift=>shift.estado!=='cerrado' && shift.cajero_id===s.usuario_id);
  const {rows:recent} = open.length ? await pool.query(`
    WITH cobros AS (
      SELECT p.turno_id,coalesce(e.id,p.id) AS id,CASE WHEN e.id IS NOT NULL THEN raiz.id END AS cuenta_id,coalesce(b.resultado->>'folio',raiz.codigo) AS folio,
        max(p.pagado_en) AS pagado_en,sum(pp.principal+pp.propina)::text AS total,
        CASE WHEN count(DISTINCT mp.id)=1 THEN min(mp.nombre) ELSE 'Mixto' END AS metodo
      FROM pagos p
      JOIN turnos_caja t ON (t.empresa_id,t.sucursal_id,t.id)=(p.empresa_id,p.sucursal_id,p.turno_id)
      JOIN pagos_partes pp ON (pp.empresa_id,pp.sucursal_id,pp.pago_id)=(p.empresa_id,p.sucursal_id,p.id)
      JOIN metodos_pago mp ON (mp.empresa_id,mp.id)=(pp.empresa_id,pp.metodo_id)
      JOIN cuentas c ON (c.empresa_id,c.sucursal_id,c.id)=(p.empresa_id,p.sucursal_id,p.cuenta_id)
      JOIN pedidos o ON (o.empresa_id,o.sucursal_id,o.id)=(c.empresa_id,c.sucursal_id,c.pedido_id)
      JOIN pedidos raiz ON (raiz.empresa_id,raiz.sucursal_id,raiz.id)=(o.empresa_id,o.sucursal_id,coalesce(o.pedido_cuenta_id,o.id))
      LEFT JOIN borradores_pedido b ON (b.empresa_id,b.sucursal_id,b.usuario_id,b.operacion)
        =(raiz.empresa_id,raiz.sucursal_id,raiz.confirmado_por,raiz.clave_operacion)
      LEFT JOIN LATERAL (
        SELECT id FROM pedidos_eventos
        WHERE (empresa_id,sucursal_id,pedido_id)=(raiz.empresa_id,raiz.sucursal_id,raiz.id)
          AND accion='cobrar_cuenta_mesa' AND datos->'payments' ? p.id::text LIMIT 1
      ) e ON true
      WHERE p.empresa_id=$1 AND p.sucursal_id=$2 AND t.cajero_id=$3
        AND t.estado IN ('abierto','cerrando') AND p.turno_id=ANY($4::uuid[])
      GROUP BY p.turno_id,coalesce(e.id,p.id),CASE WHEN e.id IS NOT NULL THEN raiz.id END,coalesce(b.resultado->>'folio',raiz.codigo)
    ), recientes AS (
      SELECT *,row_number() OVER (PARTITION BY turno_id ORDER BY pagado_en DESC,id) AS posicion FROM cobros
    )
    SELECT turno_id,id,cuenta_id,folio,pagado_en,total,metodo FROM recientes
    WHERE posicion<=10 ORDER BY pagado_en DESC,id`,[...scope,s.usuario_id,open.map(shift=>shift.id)]) : {rows:[]};
  return {boxes,open,recent,history:shifts.filter(t=>t.estado==='cerrado'),openAudit:audit ? shifts.filter(t=>t.estado!=='cerrado') : [],now:new Date().toISOString()};
}

/* Guarda la apertura, el arqueo o el cierre en una transacción. La clave del intento evita guardar dos veces el mismo cambio. */
export async function writeCashShift(s,action,body) {
  requireTest(s);
  const {key,id} = body ?? {};
  if (!draftUuid(key) || !draftUuid(id)) fail(400,'Identificador de caja o turno inválido.');
  let data;
  if (action === 'abrir') {
    const note = body.note ?? '';
    if (typeof note !== 'string' || note.length>200) fail(400,'Observaciones inválidas.');
    data = {fondo:decimal(amount(body.fund)),nota:note.trim()};
  } else if (action === 'arqueo') {
    if (!Array.isArray(body.counts) || body.counts.length!==cashDenominations.length ||
      body.counts.some(n=>!Number.isSafeInteger(n)||n<0||n>99999)) fail(400,'Revisa las cantidades del arqueo.');
    const total = body.counts.reduce((sum,n,i)=>sum+n*cents(cashDenominations[i]),0);
    data = {total:decimal(amount(decimal(total))),denominaciones:cashDenominations.map((valor,i)=>({valor,cantidad:body.counts[i]}))};
  } else if (action === 'cerrar') {
    const counted = amount(body.counted);
    const retained = amount(body.retained);
    if (retained>counted) fail(400,'El fondo retenido no puede superar el efectivo contado.');
    data = {contado:decimal(counted),fondo:decimal(retained),entrega:decimal(counted-retained)};
  } else fail(400,'Operación de caja inválida.');
  const hash = createHash('sha256').update(JSON.stringify({action,id,data})).digest('hex');
  const scope = [s.empresa_id,s.sucursal_id];
  const actor = s.usuario_id;
  const db = await pool.connect();
  const query = (sql,params)=>db.query(sql,params);
  try {
    /* Inicia una transacción para que los cambios de esta operación se guarden juntos. */
    await query('BEGIN');
    await query("SELECT pg_advisory_xact_lock(hashtextextended('finanzas:'||$1::uuid::text,0)),set_config('app.usuario_id',$2,true),set_config('app.motivo','Operación de turno de caja',true)",[scope[0],actor]);
    /* Reconoce un reintento y comprueba que la clave no se use con otros datos. */
    const {rows:[existing]} = await query('SELECT turno_id,usuario_id,hash_solicitud FROM operaciones_turnos_caja WHERE empresa_id=$1 AND sucursal_id=$2 AND clave=$3',[...scope,key]);
    if (existing) {
      if (existing.usuario_id!==actor || existing.hash_solicitud!==hash) fail(409,'La clave ya pertenece a otra operación.');
      const {rows:[shift]} = await query(`${summary} AND t.id=$3`,[...scope,existing.turno_id]);
      await query('COMMIT');
      return {shift};
    }
    let shiftId = id;
    if (action==='abrir') {
      const {rowCount} = await query(`SELECT 1 FROM cajas c JOIN cajas_usuarios cu
        ON (cu.empresa_id,cu.sucursal_id,cu.caja_id)=(c.empresa_id,c.sucursal_id,c.id)
        WHERE c.empresa_id=$1 AND c.sucursal_id=$2 AND c.id=$3 AND cu.usuario_id=$4 AND cu.activo AND c.activa
        FOR UPDATE OF c FOR SHARE OF cu`,[...scope,id,actor]);
      if (!rowCount) fail(403,'La caja no está asignada a tu usuario.');
      const {rows:[shift]} = await query(`INSERT INTO turnos_caja(empresa_id,sucursal_id,caja_id,cajero_id,abierto_en,fondo_inicial,observaciones)
        SELECT $1,$2,$3,$4,clock_timestamp(),$5,nullif($6,'') WHERE NOT EXISTS
          (SELECT 1 FROM turnos_caja WHERE empresa_id=$1 AND sucursal_id=$2 AND caja_id=$3 AND estado IN ('abierto','cerrando'))
        RETURNING id`,[...scope,id,actor,data.fondo,data.nota]);
      if (!shift) fail(409,'La caja ya tiene un turno abierto o en cierre.');
      shiftId = shift.id;
    } else {
      const {rows:[locked]} = await query(`SELECT t.estado FROM turnos_caja t JOIN cajas_usuarios cu
        ON (cu.empresa_id,cu.sucursal_id,cu.caja_id,cu.usuario_id)=(t.empresa_id,t.sucursal_id,t.caja_id,t.cajero_id)
        WHERE t.empresa_id=$1 AND t.sucursal_id=$2 AND t.id=$3 AND t.cajero_id=$4 AND cu.activo FOR UPDATE OF t`,
      [...scope,id,actor]);
      if (locked?.estado!=='abierto') fail(409,'El turno no está abierto o no está asignado a tu usuario.');
      if (action==='arqueo') {
        /* El conteo deja de estar vigente si se agrega un movimiento de efectivo. */
        const {rows:[movement]} = await query(`SELECT count(*)::text AS cantidad FROM movimientos_caja
          WHERE empresa_id=$1 AND sucursal_id=$2 AND turno_id=$3`,[...scope,id]);
        data.movimientos = movement.cantidad;
      }
      if (action==='cerrar') {
        const {rows:[current]} = await query(`${summary} AND t.id=$3`,[...scope,id]);
        if (!current.arqueo_vigente || cents(data.contado)!==cents(current.ultimo_arqueo)) {
          fail(409,'Guarda un arqueo actualizado antes de confirmar el cierre.');
        }
        /* Detiene el cierre si el efectivo declarado difiere del saldo calculado a partir de los movimientos. */
        if (cents(data.contado)!==cents(current.saldo)) fail(409,'El efectivo contado difiere del esperado. Revisa el arqueo antes de cerrar.');
        const {rowCount:pending} = await query(`SELECT 1 FROM intentos_pago WHERE empresa_id=$1 AND sucursal_id=$2 AND turno_id=$3
          AND estado IN ('admitido','requiere_revision') LIMIT 1`,[...scope,id]);
        if (pending) fail(409,'Hay intentos de pago pendientes de resolver.');
        /* Guarda una foto de las cuentas pendientes. La cola sigue leyendo las cuentas vivas. */
        data.pendientes = (await listAccounts(s,true,db)).map(({id,folio,codigo,mesa,cliente,total,terminado_en}) =>
          ({id,folio:folio ?? codigo,mesa,cliente,total,terminado_en}));
        await query(`UPDATE turnos_caja SET estado='cerrando',inicio_cierre_en=clock_timestamp(),version=version+1
          WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3`,[...scope,id]);
        await query(`UPDATE turnos_caja SET estado='cerrado',cerrado_en=clock_timestamp(),cerrado_por=$4,
          efectivo_esperado=$5,efectivo_contado=$5,version=version+1 WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3`,
        [...scope,id,actor,current.saldo]);
      }
    }
    /* Guarda quién hizo la operación y los datos declarados para poder consultarlos después. */
    await query(`INSERT INTO operaciones_turnos_caja(empresa_id,sucursal_id,turno_id,usuario_id,clave,accion,hash_solicitud,datos)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[...scope,shiftId,actor,key,action,hash,data]);
    const {rows:[shift]} = await query(`${summary} AND t.id=$3`,[...scope,shiftId]);
    /* Confirma la transacción después de completar las comprobaciones y escrituras. */
    await query('COMMIT');
    return {shift};
  } catch (error) {
    /* Revierte los cambios pendientes cuando la operación falla. */
    await query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}
