// Bloquea la mesa m si una reserva confirmada sigue vigente y empieza dentro de la próxima hora.
export const tableReservationStart = `(
  SELECT r.inicio FROM reservas_mesas rm
  JOIN reservas r ON (r.empresa_id,r.sucursal_id,r.id)=(rm.empresa_id,rm.sucursal_id,rm.reserva_id)
  WHERE (rm.empresa_id,rm.sucursal_id,rm.mesa_id)=(m.empresa_id,m.sucursal_id,m.id)
    AND r.estado='confirmada'
    AND r.inicio <= statement_timestamp() + INTERVAL '1 hour'
    AND r.fin > statement_timestamp()
  ORDER BY r.inicio LIMIT 1
)`;

export const tableReservationBlocked = `${tableReservationStart} IS NOT NULL`;

// El parámetro $3 es el usuario actual. Solo cuentan borradores locales vigentes de otros usuarios, con consumo y sin cuenta vinculada.
export const tableHeldByOtherDraft = `EXISTS (
  SELECT 1 FROM borradores_pedido b
  WHERE (b.empresa_id,b.sucursal_id)=(m.empresa_id,m.sucursal_id)
    AND b.usuario_id<>$3 AND b.estado='activo' AND b.vence_en>statement_timestamp()
    AND b.contenido->>'channel'='local' AND b.contenido->>'accountId' IS NULL
    AND b.contenido#>>'{details,local,tableId}'=m.numero
    AND jsonb_array_length(b.contenido->'lines')>0
)`;
