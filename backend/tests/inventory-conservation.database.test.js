/* Este archivo reúne las pruebas de las reglas de conservación usadas para clasificar insumos. */
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
process.loadEnvFile(new URL('../.env',import.meta.url));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');
const {pool}=await import('../src/config/database.js');
after(()=>pool.end());
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('PostgreSQL permite tres tipos y rechaza selecciones vacías, repetidas o desconocidas',async()=>{
 const c=await pool.connect();
 try{
  const {rows:[identity]}=await c.query('select current_database() db,current_user usuario');assert.deepEqual(identity,{db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app'});
  await c.query('BEGIN');
  for(const table of ['insumos','configuracion_categorias_insumos']){
   const {rows:[row]}=await c.query(`select id from ${table} order by id limit 1`);assert.ok(row);
   for(const values of [['ambiente'],['ambiente','refrigerado'],['ambiente','refrigerado','congelado']]){
    await c.query('SAVEPOINT seleccion');
    await c.query(`update ${table} set tipos_conservacion=$2 where id=$1`,[row.id,values]);
    assert.deepEqual((await c.query(`select tipos_conservacion from ${table} where id=$1`,[row.id])).rows[0].tipos_conservacion,values);
    await c.query('ROLLBACK TO SAVEPOINT seleccion');
   }
   for(const values of [[],['ambiente','ambiente'],['ambiente','refrigerado','refrigerado'],['otro']]){
    await c.query('SAVEPOINT invalida');
    await assert.rejects(c.query(`update ${table} set tipos_conservacion=$2 where id=$1`,[row.id,values]),e=>e.code==='23514');
    await c.query('ROLLBACK TO SAVEPOINT invalida');
   }
  }
 }finally{await c.query('ROLLBACK');c.release()}
});
