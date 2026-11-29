/* Este archivo reúne la información del panel principal según los permisos del usuario. */
import { pool } from '../config/database.js';

export async function dashboard(session,filters,transactionClient){
  const client=transactionClient ?? await pool.connect();
  const ownsTransaction=!transactionClient;
  const canSeeBranch=session.branch.permisos.includes('pedidos.ver_sucursal');
  const canSeeMoney=session.branch.permisos.includes('dashboard.finanzas.ver');
  const scope=[session.empresa_id,session.sucursal_id,canSeeBranch,session.usuario_id];
  const scoped='p.empresa_id=$1 AND p.sucursal_id=$2 AND ($3::boolean OR p.tomado_por=$4)';
  try{
    if(ownsTransaction)await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const date=(await client.query(`SELECT clock_timestamp() AS now,
      (CURRENT_TIMESTAMP AT TIME ZONE $1)::date::text AS day,
      ((CURRENT_TIMESTAMP AT TIME ZONE $1)::date::timestamp AT TIME ZONE $1) AS start,
      (((CURRENT_TIMESTAMP AT TIME ZONE $1)::date+1)::timestamp AT TIME ZONE $1) AS finish`,[session.branch.zona_horaria])).rows[0];
    const stats=(await client.query(`SELECT
      count(*) FILTER(WHERE p.estado IN('confirmado','en_preparacion','listo','servido'))::integer AS activos,
      count(*) FILTER(WHERE p.estado='listo')::integer AS listos,
      count(*) FILTER(WHERE p.estado='finalizado' AND p.creado_en >= $5 AND p.creado_en < $6)::integer AS completados
      FROM pedidos p WHERE ${scoped}`,[...scope,date.start,date.finish])).rows[0];
    let finance=null;
    if(canSeeMoney){
      finance=(await client.query(`SELECT coalesce(sum(i.importe),0)::numeric(18,2)::text AS ventas,
        count(DISTINCT pa.id)::integer AS cobros,
        CASE WHEN count(DISTINCT pa.id)>0 THEN round(sum(i.importe)/count(DISTINCT pa.id),2)::text ELSE NULL END AS promedio
        FROM pagos_imputaciones i
        JOIN pagos_partes pp ON pp.id=i.pago_parte_id AND pp.empresa_id=i.empresa_id AND pp.sucursal_id=i.sucursal_id
        JOIN pagos pa ON pa.id=pp.pago_id AND pa.empresa_id=pp.empresa_id AND pa.sucursal_id=pp.sucursal_id
        WHERE pa.empresa_id=$1 AND pa.sucursal_id=$2 AND pa.pagado_en >= $3 AND pa.pagado_en < $4`,
        [session.empresa_id,session.sucursal_id,date.start,date.finish])).rows[0];
    }
    const params=[...scope,filters.search,filters.status,filters.type];
    const where=`${scoped}
      AND ($5='' OR p.codigo ILIKE '%' || $5 || '%' OR coalesce(p.cliente_nombre,'') ILIKE '%' || $5 || '%'
        OR EXISTS(SELECT 1 FROM sesiones_mesa_mesas sm JOIN mesas m ON m.id=sm.mesa_id AND m.empresa_id=sm.empresa_id AND m.sucursal_id=sm.sucursal_id
          WHERE sm.sesion_mesa_id=p.sesion_mesa_id AND sm.empresa_id=p.empresa_id AND sm.sucursal_id=p.sucursal_id AND m.numero ILIKE '%' || $5 || '%'))
      AND ($6='todos' OR ($6='activos' AND p.estado IN('confirmado','en_preparacion','listo','servido'))
        OR ($6='historial' AND p.estado IN('finalizado','cancelado')) OR p.estado=$6)
      AND ($7='todos' OR p.tipo=$7)`;
    const total=(await client.query(`SELECT count(*)::integer AS total FROM pedidos p WHERE ${where}`,params)).rows[0].total;
    const orders=(await client.query(`SELECT p.id,p.codigo,p.tipo,p.cliente_nombre,p.estado,p.creado_en,
      (SELECT string_agg(m.numero,', ' ORDER BY m.numero) FROM sesiones_mesa_mesas sm
       JOIN mesas m ON m.id=sm.mesa_id AND m.empresa_id=sm.empresa_id AND m.sucursal_id=sm.sucursal_id
       WHERE sm.sesion_mesa_id=p.sesion_mesa_id AND sm.empresa_id=p.empresa_id AND sm.sucursal_id=p.sucursal_id) AS mesa,
      CASE WHEN $8::boolean THEN (SELECT sum(v.exigible)::text FROM cuentas c
       JOIN v_saldos_cuentas v ON v.cuenta_id=c.id AND v.empresa_id=c.empresa_id AND v.sucursal_id=c.sucursal_id
       WHERE c.pedido_id=p.id AND c.empresa_id=p.empresa_id AND c.sucursal_id=p.sucursal_id) ELSE NULL END AS total
      FROM pedidos p WHERE ${where} ORDER BY p.creado_en DESC,p.id DESC LIMIT 10 OFFSET $9`,
      [...params,canSeeMoney,(filters.page-1)*10])).rows;
    if(ownsTransaction)await client.query('COMMIT');
    return {stats,finance,orders,total,page:filters.page,pageSize:10,fecha:date.day,actualizadoEn:date.now,alcance:canSeeBranch?'sucursal':'propios'};
  }catch(error){if(ownsTransaction)await client.query('ROLLBACK');throw error;}finally{if(ownsTransaction)client.release();}
}
