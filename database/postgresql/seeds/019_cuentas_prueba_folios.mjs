import { fileURLToPath } from 'node:url';
process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env', import.meta.url)));
if(process.env.DB_NAME!=='fastrestaurant_v2_test'||process.env.DB_USER!=='fastrestaurant_v2_app')throw new Error('Destino no autorizado.');
const {pool}=await import('../../../backend/src/config/database.js');
const db=await pool.connect();
const folios=['26-11-2026-003','26-11-2026-002','26-11-2026-001','25-11-2026-005'];
try {
 await db.query('BEGIN');
 const {rows:[identity]}=await db.query('SELECT current_database() db,current_user actor');
 if(identity.db!=='fastrestaurant_v2_test'||identity.actor!=='fastrestaurant_v2_app')throw new Error('Destino no autorizado.');
 const {rows}=await db.query(`SELECT b.empresa_id,b.sucursal_id,b.usuario_id,b.operacion,b.resultado
   FROM borradores_pedido b JOIN usuarios u ON (u.empresa_id,u.id)=(b.empresa_id,b.usuario_id)
   JOIN sucursales s ON (s.empresa_id,s.id)=(b.empresa_id,b.sucursal_id)
   WHERE u.nombre_usuario='admin.prueba' AND u.activo AND s.codigo='PRUEBAS-CENTRO' AND s.activa
   AND b.estado='finalizado' AND b.resultado->>'real'='false' AND b.resultado->'impresion'->>'destinationLabel'='Mesa'
   AND b.resultado->>'folio'=ANY($1::text[]) FOR UPDATE OF b`,[folios]);
 if(rows.length!==folios.length||new Set(rows.map(row=>row.resultado.folio)).size!==folios.length)throw new Error('Los cuatro folios requieren revisión.');
 for(const row of rows){
  if(row.resultado.cuentaPrueba)continue;
  const items=[];
  for(const group of row.resultado.impresion.groups){
   const {rows:prices}=await db.query(`SELECT (s.precio*100)::bigint AS cents, lower(c.nombre)='extras' AS extra FROM productos_sucursales s
     JOIN productos_menu p ON (p.empresa_id,p.id)=(s.empresa_id,s.producto_id)
     JOIN categorias_menu c ON (c.empresa_id,c.id)=(p.empresa_id,p.categoria_id)
     WHERE s.empresa_id=$1 AND s.sucursal_id=$2 AND lower(trim(p.nombre))=lower(trim($3))`,[row.empresa_id,row.sucursal_id,group.name]);
   const dishes=prices.filter(price=>!price.extra);
   const matches=dishes.length?dishes:prices;
   if(matches.length!==1)throw new Error('Precio de prueba ambiguo o ausente: '+group.name);
   for(const unit of group.units)items.push({name:group.name,cents:Number(matches[0].cents),quantity:1,notes:[unit.options,unit.notes].filter(Boolean).join('\n')});
  }
  await db.query(`UPDATE borradores_pedido SET resultado=jsonb_set(resultado,'{cuentaPrueba}',$5::jsonb)
    WHERE empresa_id=$1 AND sucursal_id=$2 AND usuario_id=$3 AND operacion=$4`,[row.empresa_id,row.sucursal_id,row.usuario_id,row.operacion,JSON.stringify(items)]);
 }
 await db.query('COMMIT');
 console.log('Cuatro cuentas de prueba habilitadas.');
}catch(error){await db.query('ROLLBACK');throw error}finally{db.release();await pool.end()}
