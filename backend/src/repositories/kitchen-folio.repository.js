/* Este archivo reúne la numeración de las comandas de cocina. */
export async function nextKitchenFolio(client, session) {
  const { rows: [folio] } = await client.query(`
    INSERT INTO folios_diarios_comandas (empresa_id, sucursal_id, fecha, ultimo)
    SELECT empresa_id, id, (clock_timestamp() AT TIME ZONE zona_horaria)::date, 1
    FROM sucursales WHERE empresa_id = $1 AND id = $2
    ON CONFLICT (empresa_id, sucursal_id, fecha)
    DO UPDATE SET ultimo = folios_diarios_comandas.ultimo + 1
    RETURNING to_char(fecha, 'DD-MM-YYYY') AS fecha, ultimo
  `, [session.empresa_id, session.sucursal_id]);
  return `${folio.fecha}-${String(folio.ultimo).padStart(3, '0')}`;
}
