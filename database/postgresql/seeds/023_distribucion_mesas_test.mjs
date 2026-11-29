process.loadEnvFile(new URL('../../../backend/.env', import.meta.url));
if (process.env.DB_NAME !== 'fastrestaurant_v2_test' || process.env.DB_USER !== 'fastrestaurant_v2_app') {
  throw new Error('Esta carga solo admite fastrestaurant_v2_test con el usuario autorizado.');
}

const plan = [
  { name: 'Piscina', start: 1, end: 8 },
  { name: 'Bar', start: 9, end: 14 },
  { name: 'Piscina 2', start: 15, end: 24 },
  { name: 'Salón de eventos', start: 25, end: 36 },
];
const { pool } = await import('../../../backend/src/config/database.js');
try {
  const client = await pool.connect();
  try {
    const { rows: [identity] } = await client.query('SELECT current_database() AS db, current_user AS actor');
    if (identity.db !== 'fastrestaurant_v2_test' || identity.actor !== 'fastrestaurant_v2_app') {
      throw new Error('Destino no autorizado.');
    }

    await client.query('BEGIN');
    const { rows } = await client.query(`
      SELECT e.id AS empresa_id, s.id AS sucursal_id, u.id AS usuario_id
      FROM empresas e
      JOIN sucursales s ON s.empresa_id = e.id AND s.codigo = 'PRUEBAS-CENTRO' AND s.activa
      JOIN usuarios u ON u.empresa_id = e.id AND u.nombre_usuario = 'admin.prueba' AND u.activo
      WHERE e.nombre = 'Restaurante de pruebas v2' AND e.activa
      FOR UPDATE OF s
    `);
    if (rows.length !== 1) throw new Error('La sucursal de pruebas o la cuenta de auditoría requieren revisión.');
    const { empresa_id, sucursal_id, usuario_id } = rows[0];
    await client.query("SELECT set_config('app.usuario_id', $1, true), set_config('app.motivo', 'Distribuir mesas por ubicación en test', true)", [usuario_id]);
    const scope = [empresa_id, sucursal_id];
    const names = plan.map(area => area.name);
    const { rows: areas } = await client.query(`
      SELECT id, nombre FROM areas_mesas
      WHERE (empresa_id, sucursal_id) = ($1, $2) AND activa AND nombre = ANY($3::text[])
      FOR UPDATE
    `, [...scope, names]);
    if (areas.length !== plan.length) throw new Error('Falta una ubicación activa solicitada.');
    const areaIds = new Map(areas.map(area => [area.nombre, area.id]));

    const { rows: existing } = await client.query(`
      SELECT m.numero, m.activa, a.nombre AS area
      FROM mesas m JOIN areas_mesas a ON (a.empresa_id, a.sucursal_id, a.id)=(m.empresa_id,m.sucursal_id,m.area_id)
      WHERE (m.empresa_id,m.sucursal_id)=($1,$2) AND m.numero=ANY($3::text[])
      FOR UPDATE OF m
    `, [...scope, Array.from({ length: 36 }, (_, index) => String(index + 1))]);
    const original = existing.filter(table => Number(table.numero) <= 8);
    if (original.length !== 8 || original.some(table => !table.activa || !['Salón de pruebas', 'Piscina'].includes(table.area))) {
      throw new Error('Las mesas 1 a 8 tienen una ubicación o un estado inesperado.');
    }
    for (const table of existing.filter(item => Number(item.numero) > 8)) {
      const expected = plan.find(area => Number(table.numero) >= area.start && Number(table.numero) <= area.end);
      if (!table.activa || table.area !== expected.name) throw new Error(`La mesa ${table.numero} ya existe con otra configuración.`);
    }

    const moved = await client.query(`
      UPDATE mesas SET area_id=$3
      WHERE (empresa_id,sucursal_id)=($1,$2) AND numero=ANY($4::text[]) AND area_id<>$3
    `, [...scope, areaIds.get('Piscina'), original.map(table => table.numero)]);

    let created = 0;
    for (const area of plan.slice(1)) {
      const result = await client.query(`
        INSERT INTO mesas (empresa_id,sucursal_id,area_id,numero,capacidad)
        SELECT $1,$2,$3,number::text,4 FROM generate_series($4::int,$5::int) AS numbers(number)
        ON CONFLICT (empresa_id,sucursal_id,numero) DO NOTHING
      `, [...scope, areaIds.get(area.name), area.start, area.end]);
      created += result.rowCount;
    }

    const { rows: totals } = await client.query(`
      SELECT a.nombre, count(*)::int AS total
      FROM areas_mesas a JOIN mesas m ON (m.empresa_id,m.sucursal_id,m.area_id)=(a.empresa_id,a.sucursal_id,a.id)
      WHERE (a.empresa_id,a.sucursal_id)=($1,$2) AND a.nombre=ANY($3::text[]) AND m.activa
      GROUP BY a.nombre
    `, [...scope, names]);
    const counts = new Map(totals.map(row => [row.nombre, row.total]));
    if (plan.some(area => counts.get(area.name) !== area.end - area.start + 1)) {
      throw new Error('La cantidad de mesas activas no coincide con la distribución solicitada.');
    }
    await client.query('COMMIT');
    console.log(`Movidas: ${moved.rowCount}. Nuevas: ${created}. ${names.map(name => `${name}: ${counts.get(name)}`).join(' · ')}.`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
