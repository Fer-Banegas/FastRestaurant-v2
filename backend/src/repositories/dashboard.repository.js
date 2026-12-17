/* Este archivo reúne la información del panel principal según los permisos del usuario. */
import { pool } from '../config/database.js';

export async function dashboard(session,filters,transactionClient){
  const client=transactionClient ?? await pool.connect();
  const ownsTransaction=!transactionClient;
  const canSeeBranch=session.branch.permisos.includes('pedidos.ver_sucursal');
  const canSeeMoney=session.branch.permisos.includes('dashboard.finanzas.ver');
  const scope=[session.empresa_id,session.sucursal_id,canSeeBranch,session.usuario_id];
  const scoped='p.empresa_id=$1 AND p.sucursal_id=$2 AND ($3::boolean OR p.tomado_por=$4)';
  const folioJoin=`LEFT JOIN borradores_pedido b ON (b.empresa_id,b.sucursal_id,b.usuario_id,b.operacion)
    =(p.empresa_id,p.sucursal_id,p.confirmado_por,p.clave_operacion)`;
  const workflowJoin=`LEFT JOIN LATERAL (
    SELECT max(e.ocurrido_en) FILTER (WHERE e.accion='terminar_servicio_mesa') AS servicio_terminado,
      max(e.ocurrido_en) FILTER (WHERE e.estado_nuevo='finalizado') AS finalizado_en
    FROM pedidos_eventos e WHERE (e.empresa_id,e.sucursal_id,e.pedido_id)
      =(p.empresa_id,p.sucursal_id,coalesce(p.pedido_cuenta_id,p.id))
  ) workflow ON true`;
  const openStates="p.estado IN('confirmado','en_preparacion','listo','servido')";
  const active=`${openStates} AND workflow.servicio_terminado IS NULL`;
  const displayedState=`CASE WHEN ${openStates} AND workflow.servicio_terminado IS NOT NULL THEN 'pendiente_cobro' ELSE p.estado END`;
  try{
    if(ownsTransaction)await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const date=(await client.query(`SELECT clock_timestamp() AS now,
      (CURRENT_TIMESTAMP AT TIME ZONE $1)::date::text AS day,
      ((CURRENT_TIMESTAMP AT TIME ZONE $1)::date::timestamp AT TIME ZONE $1) AS start,
      (((CURRENT_TIMESTAMP AT TIME ZONE $1)::date+1)::timestamp AT TIME ZONE $1) AS finish,
      active_day::text AS "ordersDay",
      (active_day::timestamp AT TIME ZONE $1) AS "ordersStart",
      ((active_day+1)::timestamp AT TIME ZONE $1) AS "ordersFinish"
      FROM (SELECT least($2::date,(CURRENT_TIMESTAMP AT TIME ZONE $1)::date) AS active_day) dates`,
      [session.branch.zona_horaria,filters.fecha??null])).rows[0];
    const stats=(await client.query(`SELECT
      count(*) FILTER(WHERE (${active}))::integer AS activos,
      count(*) FILTER(WHERE p.estado='listo' AND workflow.servicio_terminado IS NULL)::integer AS listos,
      count(*) FILTER(WHERE coalesce(p.confirmado_en,p.creado_en) >= $5 AND coalesce(p.confirmado_en,p.creado_en) < $6)::integer AS pedidos_hoy,
      count(*) FILTER(WHERE coalesce(p.confirmado_en,p.creado_en) >= $7 AND coalesce(p.confirmado_en,p.creado_en) < $8)::integer AS pedidos_dia,
      count(*) FILTER(WHERE p.estado='finalizado' AND workflow.finalizado_en >= $5 AND workflow.finalizado_en < $6)::integer AS completados
      FROM pedidos p ${workflowJoin} WHERE ${scoped}`,[...scope,date.start,date.finish,date.ordersStart,date.ordersFinish])).rows[0];
    let finance=null;
    if(canSeeMoney){
      finance=(await client.query(`WITH principal AS (
        SELECT (pa.pagado_en AT TIME ZONE $7)::date AS dia, pa.id, i.importe
        FROM pagos_imputaciones i
        JOIN pagos_partes pp ON pp.id=i.pago_parte_id AND pp.empresa_id=i.empresa_id AND pp.sucursal_id=i.sucursal_id
        JOIN pagos pa ON pa.id=pp.pago_id AND pa.empresa_id=pp.empresa_id AND pa.sucursal_id=pp.sucursal_id
        JOIN cuentas c ON (c.empresa_id,c.sucursal_id,c.id)=(pa.empresa_id,pa.sucursal_id,pa.cuenta_id)
        JOIN pedidos p ON (p.empresa_id,p.sucursal_id,p.id)=(c.empresa_id,c.sucursal_id,c.pedido_id)
        WHERE ($5::boolean OR p.tomado_por=$6) AND pa.empresa_id=$1 AND pa.sucursal_id=$2
          AND pa.pagado_en >= ((date_trunc('week',$3::timestamptz AT TIME ZONE $7) - interval '1 day') AT TIME ZONE $7)
          AND pa.pagado_en < $4
        ), diario AS (
        SELECT dia, sum(importe)::numeric(18,2) AS ventas, count(DISTINCT id)::int AS cobros
        FROM principal GROUP BY dia
        )
        SELECT coalesce(hoy.ventas,0.00)::text AS ventas, coalesce(hoy.cobros,0) AS cobros,
          round(hoy.ventas/nullif(hoy.cobros,0),2)::text AS promedio,
          coalesce((SELECT jsonb_object_agg(dia,ventas::text) FROM diario),'{}'::jsonb) AS ventas_semana
        FROM (SELECT ($3::timestamptz AT TIME ZONE $7)::date AS dia) actual
        LEFT JOIN diario hoy USING (dia)`,
        [session.empresa_id,session.sucursal_id,date.start,date.finish,canSeeBranch,session.usuario_id,session.branch.zona_horaria])).rows[0];
    }
    const params=[...scope,filters.search,filters.status,filters.type,date.ordersStart,date.ordersFinish];
    const where=`${scoped}
      AND coalesce(p.confirmado_en,p.creado_en) >= $8 AND coalesce(p.confirmado_en,p.creado_en) < $9
      AND ($5='' OR p.codigo ILIKE '%' || $5 || '%' OR b.resultado->>'folio' ILIKE '%' || $5 || '%' OR coalesce(p.cliente_nombre,'') ILIKE '%' || $5 || '%'
        OR EXISTS(SELECT 1 FROM sesiones_mesa_mesas sm JOIN mesas m ON m.id=sm.mesa_id AND m.empresa_id=sm.empresa_id AND m.sucursal_id=sm.sucursal_id
          WHERE sm.sesion_mesa_id=p.sesion_mesa_id AND sm.empresa_id=p.empresa_id AND sm.sucursal_id=p.sucursal_id AND m.numero ILIKE '%' || $5 || '%'))
      AND ($6='todos' OR ($6='activos' AND (${active}))
        OR ($6='historial' AND p.estado IN('finalizado','cancelado')) OR (${displayedState})=$6)
      AND ($7='todos' OR p.tipo=$7)`;
    const total=(await client.query(`SELECT count(*)::integer AS total FROM pedidos p ${folioJoin} ${workflowJoin} WHERE ${where}`,params)).rows[0].total;
    const orders=(await client.query(`SELECT p.id,p.codigo,b.resultado->>'folio' AS folio,p.tipo,p.cliente_nombre,
      ${displayedState} AS estado,
      coalesce(p.confirmado_en,p.creado_en) AS creado_en,
      CASE WHEN p.tipo='local' THEN floor(extract(epoch FROM (sesion.cerrada_en-sesion.abierta_en)))::int
        END AS servicio_segundos,
      (SELECT string_agg(m.numero,', ' ORDER BY m.numero) FROM sesiones_mesa_mesas sm
       JOIN mesas m ON m.id=sm.mesa_id AND m.empresa_id=sm.empresa_id AND m.sucursal_id=sm.sucursal_id
       WHERE sm.sesion_mesa_id=p.sesion_mesa_id AND sm.empresa_id=p.empresa_id AND sm.sucursal_id=p.sucursal_id) AS mesa,
      CASE WHEN $10::boolean THEN coalesce((SELECT sum(v.exigible)::text FROM cuentas c
       JOIN v_saldos_cuentas v ON v.cuenta_id=c.id AND v.empresa_id=c.empresa_id AND v.sucursal_id=c.sucursal_id
       WHERE c.pedido_id=p.id AND c.empresa_id=p.empresa_id AND c.sucursal_id=p.sucursal_id),
       (SELECT sum(d.importe_original)::text FROM pedidos_detalle d
        WHERE (d.empresa_id,d.sucursal_id,d.pedido_id)=(p.empresa_id,p.sucursal_id,p.id) AND d.estado<>'cancelado'))
       ELSE NULL END AS total
      FROM pedidos p ${folioJoin} ${workflowJoin}
      LEFT JOIN sesiones_mesa sesion ON (sesion.empresa_id,sesion.sucursal_id,sesion.id)=(p.empresa_id,p.sucursal_id,p.sesion_mesa_id)
      WHERE ${where} ORDER BY creado_en DESC,p.id DESC LIMIT 10 OFFSET $11`,
      [...params,canSeeMoney,(filters.page-1)*10])).rows;
    if(ownsTransaction)await client.query('COMMIT');
    return {stats,finance,orders,total,page:filters.page,pageSize:10,fecha:date.day,fechaPedidos:date.ordersDay,actualizadoEn:date.now,alcance:canSeeBranch?'sucursal':'propios'};
  }catch(error){if(ownsTransaction)await client.query('ROLLBACK');throw error;}finally{if(ownsTransaction)client.release();}
}
