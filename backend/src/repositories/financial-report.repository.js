import { pool } from '../config/database.js';

// El rango usa días de la sucursal. El SQL incluye el día final hasta la medianoche siguiente, excluida.
export async function financialReport(sesion, desde, hasta, cliente = pool) {
 const { rows: [reporte] } = await cliente.query(`
  WITH cobros AS (
   SELECT pa.id,p.id AS pedido_id,p.codigo,p.tipo,pa.pagado_en,
    (pa.pagado_en AT TIME ZONE $5)::date AS dia,sum(i.importe) AS total
   FROM pagos pa
   JOIN pagos_partes pp ON (pp.empresa_id,pp.sucursal_id,pp.pago_id)=(pa.empresa_id,pa.sucursal_id,pa.id)
   JOIN pagos_imputaciones i ON (i.empresa_id,i.sucursal_id,i.pago_parte_id)=(pp.empresa_id,pp.sucursal_id,pp.id)
   JOIN cuentas c ON (c.empresa_id,c.sucursal_id,c.id)=(pa.empresa_id,pa.sucursal_id,pa.cuenta_id)
   JOIN pedidos p ON (p.empresa_id,p.sucursal_id,p.id)=(c.empresa_id,c.sucursal_id,c.pedido_id)
   WHERE pa.empresa_id=$1 AND pa.sucursal_id=$2
    AND pa.pagado_en >= ($3::date::timestamp AT TIME ZONE $5)
    AND pa.pagado_en < (($4::date+1)::timestamp AT TIME ZONE $5)
   GROUP BY pa.id,p.id
  ), diario AS (
   SELECT dia, date_trunc('week',dia::timestamp)::date AS semana,sum(total)::text AS total FROM cobros GROUP BY dia
  ), canales AS (
   SELECT tipo,sum(total)::text AS total FROM cobros GROUP BY tipo
  )
  SELECT coalesce(sum(total),0)::text AS total,count(DISTINCT pedido_id)::int AS pedidos,count(*)::int AS pagos,
   round(avg(total),2)::text AS promedio,
   coalesce((SELECT jsonb_agg(diario ORDER BY dia) FROM diario),'[]') AS diario,
   coalesce((SELECT jsonb_agg(canales ORDER BY tipo) FROM canales),'[]') AS canales,
   coalesce(jsonb_agg(jsonb_build_object('id',id,'codigo',codigo,'tipo',tipo,'fecha',dia,'pagadoEn',pagado_en,'total',total::text)
    ORDER BY pagado_en DESC,id),'[]') AS cobros
  FROM cobros`, [sesion.empresa_id, sesion.sucursal_id, desde, hasta, sesion.branch.zona_horaria]);
 return reporte;
}
