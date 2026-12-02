/* Este archivo reúne el respaldo de la precuenta y las comandas al cobrar una mesa. */
import { prebillLines } from '../../../shared/prebill.mjs';
import { kitchenTicketLines } from '../../../shared/kitchen-esc-pos.mjs';

/* Reúne las comandas relacionadas con la cuenta y recupera sus líneas originales cuando están disponibles. */
export async function loadCashierCommands(client, scope, account, {includeRelated=true} = {}) {
  const {rows} = await client.query(`SELECT c.id,c.revision,c.enviado_en,p.codigo,
    b.resultado->>'folio' AS folio, b.resultado->'impresion' AS ticket,
    u.nombre_completo AS enviado_por, station.nombre AS estacion,
    COALESCE(items.detalle,'[]'::jsonb) AS detalle
    FROM comandas c
    JOIN pedidos p ON (p.empresa_id,p.sucursal_id,p.id)=(c.empresa_id,c.sucursal_id,c.pedido_id)
    JOIN usuarios u ON (u.empresa_id,u.id)=(c.empresa_id,c.enviado_por)
    JOIN estaciones_cocina station ON (station.empresa_id,station.sucursal_id,station.id)=(c.empresa_id,c.sucursal_id,c.estacion_id)
    LEFT JOIN borradores_pedido b ON (b.empresa_id,b.sucursal_id,b.usuario_id,b.operacion)
      =(c.empresa_id,c.sucursal_id,c.enviado_por,c.clave_operacion)
    LEFT JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object('producto',d.nombre_producto,'cantidad',cd.cantidad::text,
        'observaciones',d.observaciones,'estado',cd.estado) ORDER BY d.secuencia,d.id) AS detalle
      FROM comandas_detalle cd
      JOIN pedidos_detalle d ON (d.empresa_id,d.sucursal_id,d.id)=(cd.empresa_id,cd.sucursal_id,cd.pedido_detalle_id)
      WHERE (cd.empresa_id,cd.sucursal_id,cd.comanda_id)=(c.empresa_id,c.sucursal_id,c.id)
    ) items ON true
    WHERE c.empresa_id=$1 AND c.sucursal_id=$2 AND (p.id=$3 OR ($4::boolean AND p.pedido_cuenta_id=$3))
    ORDER BY c.enviado_en,c.revision,c.id`,[...scope,account.id,includeRelated]);
  const formatter = new Intl.DateTimeFormat('es-HN',{
    dateStyle:'short',timeStyle:'short',timeZone:account.zona_horaria,
  });
  return rows.map(({ticket,...command}) => ({
    ...command,
    lineas: Array.isArray(ticket?.groups) ? kitchenTicketLines(ticket) : [
      account.restaurante,
      'ORDEN DE COCINA',
      `No. ${command.folio || command.codigo}`,
      `Fecha: ${formatter.format(command.enviado_en)}`,
      `Mesa: ${account.numero_mesa ?? account.mesa ?? "—"}`,
      ...(account.ubicacion_mesa ? [`Ubicación: ${account.ubicacion_mesa}`] : []),
      `Enviada por: ${command.enviado_por}`,
      `Estación: ${command.estacion}`,
      `Revisión: ${command.revision}`,
      '',
      ...command.detalle.flatMap(item => [
        `${Number(item.cantidad)} x ${item.producto}`,
        ...(item.observaciones ? item.observaciones.split(/\r?\n/) : []),
      ]),
    ],
  }));
}

/* Guarda la copia de la precuenta y las comandas como parte del mismo cobro. */
export async function saveCashierDocuments(client, scope, eventId, account) {
  const commands = await loadCashierCommands(client,scope,account);
  await client.query(`INSERT INTO respaldos_cobro(empresa_id,sucursal_id,evento_cobro_id,precuenta,comandas)
    VALUES($1,$2,$3,$4,$5)`,[...scope,eventId,JSON.stringify(prebillLines(account,{includeEstimates:true})),JSON.stringify(commands)]);
}
