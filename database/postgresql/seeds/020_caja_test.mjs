import { fileURLToPath } from 'node:url';
process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env', import.meta.url)));
if (process.env.DB_NAME !== 'fastrestaurant_v2_test' || process.env.DB_USER !== 'fastrestaurant_v2_app') throw Error('Destino no autorizado.');
const {pool} = await import('../../../backend/src/config/database.js');
const client = await pool.connect();
const query = (sql,params) => client.query(sql,params);
try {
  await query('BEGIN');
  const {rows:[identity]} = await query('SELECT current_database() db,current_user actor');
  if (identity.db !== 'fastrestaurant_v2_test' || identity.actor !== 'fastrestaurant_v2_app') throw Error('Destino no autorizado.');
  const {rows:users} = await query(`SELECT s.empresa_id,s.id sucursal_id,u.id,u.nombre_usuario FROM sucursales s
    JOIN empresas e ON e.id=s.empresa_id AND e.activa
    JOIN usuarios u ON u.empresa_id=e.id AND u.activo
    WHERE e.nombre='Restaurante de pruebas v2' AND s.codigo='PRUEBAS-CENTRO' AND s.activa
      AND u.nombre_usuario IN ('admin.prueba','cajero.prueba')
      AND EXISTS (SELECT 1 FROM usuarios_sucursales_roles r
        WHERE (r.empresa_id,r.sucursal_id,r.usuario_id)=(s.empresa_id,s.id,u.id) AND r.activo)`);
  if (users.length !== 2 || users[0].sucursal_id !== users[1].sucursal_id) throw Error('Usuarios de test inesperados.');
  const scope = [users[0].empresa_id,users[0].sucursal_id];
  await query("SELECT set_config('app.motivo','Configuración manual de caja exclusiva de test',true)");
  await query(`INSERT INTO metodos_pago(empresa_id,codigo,nombre,es_efectivo)
    VALUES($1,'cash','Efectivo',true),($1,'card','Tarjeta',false),($1,'transfer','Transferencia',false)
    ON CONFLICT (empresa_id,codigo) DO NOTHING`,scope.slice(0,1));
  for (const user of users) {
    const code = 'TEST-' + user.nombre_usuario;
    await query("SELECT set_config('app.usuario_id',$1,true)",[user.id]);
    await query(`INSERT INTO cajas(empresa_id,sucursal_id,codigo,nombre) VALUES($1,$2,$3,$4)
      ON CONFLICT (empresa_id,sucursal_id,codigo) DO NOTHING`,[...scope,code,'Caja de pruebas · '+user.nombre_usuario]);
    const {rows:[box]} = await query('SELECT id FROM cajas WHERE empresa_id=$1 AND sucursal_id=$2 AND codigo=$3 AND activa FOR UPDATE',[...scope,code]);
    if (!box) throw Error('Caja de test inactiva.');
    const {rowCount:unexpected} = await query(`SELECT 1 FROM cajas_usuarios WHERE empresa_id=$1 AND sucursal_id=$2 AND caja_id=$3 AND usuario_id<>$4
      UNION ALL SELECT 1 FROM turnos_caja WHERE empresa_id=$1 AND sucursal_id=$2 AND caja_id=$3 AND cajero_id<>$4`,[...scope,box.id,user.id]);
    if (unexpected) throw Error('Caja de test con asignaciones inesperadas.');
    await query(`INSERT INTO cajas_usuarios(empresa_id,sucursal_id,caja_id,usuario_id) VALUES($1,$2,$3,$4)
      ON CONFLICT (empresa_id,caja_id,usuario_id) DO NOTHING`,[...scope,box.id,user.id]);
    await query(`INSERT INTO cajas_metodos_pago(empresa_id,sucursal_id,caja_id,metodo_pago_id)
      SELECT $1,$2,$3,id FROM metodos_pago WHERE empresa_id=$1 AND codigo IN ('cash','card','transfer')
      ON CONFLICT (empresa_id,caja_id,metodo_pago_id) DO NOTHING`,[...scope,box.id]);
    await query(`INSERT INTO turnos_caja(empresa_id,sucursal_id,caja_id,cajero_id,abierto_en,fondo_inicial,observaciones)
      SELECT $1,$2,$3,$4,clock_timestamp(),0,'Turno de pruebas'
      WHERE NOT EXISTS (SELECT 1 FROM turnos_caja WHERE empresa_id=$1 AND sucursal_id=$2 AND caja_id=$3)`,[...scope,box.id,user.id]);
  }
  await query('COMMIT');
  console.log('Cajas y turnos iniciales habilitados en test.');
} catch (error) {
  await query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
