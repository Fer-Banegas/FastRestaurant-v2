import { hasCapability, matchesCapability } from '../config/database-profile.js';
/* Este archivo reúne las reservas de insumos necesarias para preparar los pedidos. */
import { ReceiptError } from '../services/inventory-receipt.validation.js';
import { pool } from '../config/database.js';

const scope = session => [session.empresa_id, session.sucursal_id, session.usuario_id];

// Las operaciones de apartado y el envío deben compartir esta transacción.
/* Prepara los datos de pedido, inventario que usa esta operación. */
export async function lockOrderInventory(client, session) {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
    ['inventario-recepcion:' + session.empresa_id]);
  const production = process.env.FASTRESTAURANT_DB_PROFILE === 'production';
  const branchFilter = production ? ' AND sucursal_id=$2' : '';
  await client.query(`UPDATE apartados_insumos_pedido SET cerrado_en=clock_timestamp(), motivo_cierre='vencido'
    WHERE empresa_id=$1 AND cerrado_en IS NULL AND vence_en<=clock_timestamp()${branchFilter}`,
  production ? [session.empresa_id, session.sucursal_id] : [session.empresa_id]);
}

/* Cierra los datos que corresponden a pedido. */
export async function closeOrderHold(client, session, selectionId, reason = 'liberado') {
  const { rows } = await client.query(`
    UPDATE apartados_insumos_pedido SET cerrado_en=clock_timestamp(), motivo_cierre=$5
    WHERE (empresa_id,sucursal_id,usuario_id,seleccion_id)=($1,$2,$3,$4) AND cerrado_en IS NULL
    RETURNING existencia_id, cantidad::text
  `, [...scope(session), selectionId, reason]);
  return rows;
}

// demand contiene cantidades canónicas, calculadas por el servidor con la receta y la selección validadas.
/* Prepara los datos de pedido que usa esta operación. */
export async function replaceOrderHold(client, session, selectionId, demand) {
  await closeOrderHold(client, session, selectionId, 'reemplazado');
  if (!demand.length) return [];

  const { rows: lots } = await client.query(`
    SELECT x.id,x.insumo_id,floor(x.cantidad-x.cantidad_reservada)::text AS libre
    FROM existencias x
    JOIN ubicaciones_inventario u ON (u.empresa_id,u.sucursal_id,u.id)=(x.empresa_id,x.sucursal_id,x.ubicacion_id)
    JOIN sucursales s ON (s.empresa_id,s.id)=(x.empresa_id,x.sucursal_id)
    JOIN lotes_insumos l ON (l.empresa_id,l.insumo_id,l.id)=(x.empresa_id,x.insumo_id,x.lote_id)
    JOIN insumos i ON (i.empresa_id,i.id)=(x.empresa_id,x.insumo_id)
    JOIN categorias_insumos cat ON (cat.empresa_id,cat.id)=(i.empresa_id,i.categoria_id) AND cat.activa
    JOIN unidades_medida m ON (m.empresa_id,m.id)=(i.empresa_id,i.unidad_base_id)
    WHERE x.empresa_id=$1 AND x.sucursal_id=$2 AND x.insumo_id=ANY($3::uuid[])
      AND s.activa AND u.activa AND u.es_hoja AND u.tipo<>'transito'
      AND u.modalidad_stock IN ('porcionado','mixto') AND i.activo AND m.activa AND m.codigo='PORCION'
      AND coalesce(i.modalidad_stock,'porcionado') IN ('porcionado','mixto')
      AND NOT l.bloqueado AND x.cantidad-x.cantidad_reservada>=1
      AND NOT lote_inventario_vencido(l.fecha_vencimiento,s.zona_horaria,statement_timestamp())
    ORDER BY x.insumo_id,l.fecha_vencimiento NULLS LAST,l.creado_en,x.id
    FOR UPDATE OF x
  `, [...scope(session).slice(0, 2), demand.map(item => item.id)]);

  const allocations = [];
  const missing = [];
  for (const item of demand) {
    let remaining = item.quantity;
    for (const lot of lots.filter(lot => lot.insumo_id === item.id)) {
      const amount = Math.min(remaining, Number(lot.libre));
      allocations.push({ id: lot.id, amount });
      remaining -= amount;
      if (!remaining) break;
    }
    if (remaining) missing.push(item);
  }
  if (missing.length) throw Object.assign(
    new ReceiptError(409, `Insumos insuficientes: ${missing.map(item => item.name).join(', ')}.`),
    { insufficientSupplyIds: missing.map(item => item.id) },
  );

  await client.query(`
    INSERT INTO apartados_insumos_pedido (empresa_id,sucursal_id,usuario_id,seleccion_id,existencia_id,cantidad,vence_en)
    SELECT $1,$2,$3,$4,lote.id,lote.cantidad,statement_timestamp()+interval '5 minutes'
    FROM unnest($5::uuid[],$6::numeric[]) lote(id,cantidad)
  `, [...scope(session), selectionId, allocations.map(item => item.id), allocations.map(item => item.amount)]);
  return allocations;
}

/* Prepara los datos de pedido que usa esta operación. */
export async function renewOrderHolds(client, session, selectionIds) {
  const { rows } = await client.query(`
    UPDATE apartados_insumos_pedido SET vence_en=statement_timestamp()+interval '5 minutes'
    WHERE (empresa_id,sucursal_id,usuario_id)=($1,$2,$3) AND seleccion_id=ANY($4::uuid[])
      AND cerrado_en IS NULL AND vence_en>statement_timestamp()
    RETURNING seleccion_id
  `, [...scope(session), selectionIds]);
  return [...new Set(rows.map(row => row.seleccion_id))];
}

/* Libera los datos que corresponden a pedido. */
export async function releaseExpiredOrderHolds() {
  if(!hasCapability('orders'))return;
  const client=await pool.connect();
  try{
    /* Inicia una transacción para que los cambios de esta operación se guarden juntos. */
    await client.query('BEGIN');
    const {rows:[identity]}=await client.query('SELECT current_database() db,current_user actor');
    if(!matchesCapability('orders', identity.db, identity.actor))throw new Error('Destino no autorizado.');
    const {rows:companies}=await client.query(`SELECT DISTINCT empresa_id FROM apartados_insumos_pedido
      WHERE cerrado_en IS NULL AND vence_en<=statement_timestamp() ORDER BY empresa_id`);
    await client.query("SELECT set_config('app.motivo','Vencimiento del apartado de pedido',true)");
    for(const company of companies){
      await lockOrderInventory(client,company);
    }
    /* Confirma la transacción después de completar las comprobaciones y escrituras. */
    await client.query('COMMIT');
  }catch(error){/* Revierte los cambios pendientes cuando la operación falla. */ await client.query('ROLLBACK');throw error}finally{client.release()}
}
