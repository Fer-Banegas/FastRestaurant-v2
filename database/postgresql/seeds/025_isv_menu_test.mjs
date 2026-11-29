process.loadEnvFile(new URL('../../../backend/.env', import.meta.url));
if (process.env.DB_NAME !== 'fastrestaurant_v2_test' || process.env.DB_USER !== 'fastrestaurant_v2_app') {
  throw new Error('Esta semilla solo admite la base y el usuario de test.');
}

const { pool } = await import('../../../backend/src/config/database.js');
const client = await pool.connect();
try {
  await client.query('BEGIN');
  const { rows: [identity] } = await client.query('SELECT current_database() AS db, current_user AS actor');
  if (identity.db !== 'fastrestaurant_v2_test' || identity.actor !== 'fastrestaurant_v2_app') {
    throw new Error('Destino no autorizado.');
  }
  const { rows: scopes } = await client.query(`
    SELECT DISTINCT u.empresa_id,u.id AS usuario_id,s.id AS sucursal_id
    FROM usuarios u JOIN empresas e ON e.id=u.empresa_id AND e.activa
    JOIN usuarios_sucursales_roles ur ON (ur.empresa_id,ur.usuario_id)=(u.empresa_id,u.id) AND ur.activo
    JOIN sucursales s ON (s.empresa_id,s.id)=(ur.empresa_id,ur.sucursal_id) AND s.activa
    WHERE u.activo AND u.nombre_usuario='admin.prueba' AND e.nombre='Restaurante de pruebas v2'
      AND s.codigo='PRUEBAS-CENTRO'`);
  if (scopes.length !== 1) throw new Error('Sucursal de test no identificada.');
  const { empresa_id, sucursal_id, usuario_id } = scopes[0];
  const scope = [empresa_id,sucursal_id];
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, ['menu:'+empresa_id]);
  await client.query(`SELECT set_config('app.usuario_id',$1,true),
    set_config('app.motivo','Configurar ISV incluido en el catálogo de test',true)`, [usuario_id]);

  const { rows: products } = await client.query(`
    SELECT ps.id,ps.configuracion_impuestos,ps.impuesto_incluido,pm.nombre,pm.descripcion,cat.nombre AS categoria
    FROM productos_sucursales ps
    JOIN productos_menu pm ON (pm.empresa_id,pm.id)=(ps.empresa_id,ps.producto_id)
    JOIN categorias_menu cat ON (cat.empresa_id,cat.id)=(pm.empresa_id,pm.categoria_id)
    WHERE ps.empresa_id=$1 AND ps.sucursal_id=$2 FOR UPDATE OF ps`, scope);
  if (!products.length) throw new Error('No hay productos en la sucursal.');
  const alcoholic = new Set(['Botellas','Cervezas','Cócteles','Micheladas','Tragos']);
  const nonAlcoholic = new Set(['Gaseosas','Jugos naturales']);
  const totals = {15: 0, 18: 0, updated: 0};
  for (const product of products) {
    let tasa = 15;
    if (product.categoria === 'Bebidas' && product.nombre !== 'Mix michelada adicional') {
      if (!alcoholic.has(product.descripcion) && !nonAlcoholic.has(product.descripcion)) {
        throw new Error(`Clasificación pendiente para la bebida ${product.nombre}.`);
      }
      if (alcoholic.has(product.descripcion)) tasa = 18;
    }
    totals[tasa]++;
    const previous = product.configuracion_impuestos.filter(tax => tax?.codigo === 'ISV');
    if (previous.length === 1 && previous[0].tasa === tasa && product.impuesto_incluido) continue;
    const taxes = [...product.configuracion_impuestos.filter(tax => tax?.codigo !== 'ISV'), {codigo:'ISV',tasa}];
    await client.query(`
      UPDATE productos_sucursales
      SET configuracion_impuestos=$4::jsonb,impuesto_incluido=true,
        version=version+1,actualizado_en=clock_timestamp()
      WHERE empresa_id=$1 AND sucursal_id=$2 AND id=$3`, [...scope,product.id,JSON.stringify(taxes)]);
    totals.updated++;
  }
  await client.query('COMMIT');
  console.log(JSON.stringify(totals));
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
