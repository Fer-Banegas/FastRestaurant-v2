import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { connect, safeError } from './db.mjs';

const results = [];
const uuid = () => randomUUID();
const digest = 'a'.repeat(64);
const candidate = process.argv.includes('--candidate') ? (await readFile(new URL('./migrations/002_correccion_validadores.sql',import.meta.url),'utf8'))+'\n'+(await readFile(new URL('./migrations/003_precision_sanitizacion_auditoria.sql',import.meta.url),'utf8')) : null;
async function insert(c, table, values) {
  const columns = Object.keys(values);
  const { rows: [row] } = await c.query(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map((_,i)=>`$${i+1}`).join(',')}) RETURNING *`, Object.values(values));
  return row;
}
async function rejects(c, fn, expected = '23514') {
  await c.query('SAVEPOINT rechazo_esperado');
  let failure;
  try { await fn(); await c.query('SET CONSTRAINTS ALL IMMEDIATE'); }
  catch (error) { failure = error; }
  await c.query('ROLLBACK TO SAVEPOINT rechazo_esperado');
  await c.query('RELEASE SAVEPOINT rechazo_esperado');
  await c.query('SET CONSTRAINTS ALL DEFERRED');
  assert.ok(failure, 'La escritura inválida debió fallar');
  assert.equal(failure.code, expected, failure.message);
}
async function fixture(c) {
  const empresa = await insert(c,'empresas',{nombre:'VALIDACION TRANSACCIONAL'});
  const company = {empresa_id:empresa.id};
  const sucursal = await insert(c,'sucursales',{...company,codigo:'PRUEBA',nombre:'No persistir'});
  const scope = {...company,sucursal_id:sucursal.id};
  const solicitado = await insert(c,'usuarios',{...company,nombre_usuario:'solicitante',nombre_completo:'Temporal',hash_contrasena:digest});
  const supervisor = await insert(c,'usuarios',{...company,nombre_usuario:'supervisor',nombre_completo:'Temporal',hash_contrasena:digest});
  const permiso = await insert(c,'permisos',{...company,codigo:'inventario.ajustes.aprobar',descripcion:'Prueba transaccional'});
  const rol = await insert(c,'roles',{...company,codigo:'supervisor',nombre:'Supervisor temporal'});
  await insert(c,'roles_permisos',{...company,rol_id:rol.id,permiso_id:permiso.id});
  await insert(c,'usuarios_sucursales_roles',{...scope,usuario_id:supervisor.id,rol_id:rol.id});
  await c.query("SELECT set_config('app.usuario_id',$1,true)",[solicitado.id]);
  const unidad = await insert(c,'unidades_medida',{...company,codigo:'u',nombre:'Unidad',dimension:'conteo'});
  const categoria = await insert(c,'categorias_insumos',{...company,nombre:'Temporal'});
  const insumo = await insert(c,'insumos',{...company,categoria_id:categoria.id,unidad_base_id:unidad.id,codigo:'I1',nombre:'Temporal',tipo:'materia_prima'});
  const ubicacion = await insert(c,'ubicaciones_inventario',{...scope,codigo:'U1',nombre:'Temporal',tipo:'almacen'});
  const existencia = await insert(c,'existencias',{...scope,insumo_id:insumo.id,ubicacion_id:ubicacion.id});
  return {c,company,scope,empresa,sucursal,solicitado,supervisor,permiso,rol,unidad,categoria,insumo,ubicacion,existencia};
}
async function move(f, delta, extra = {}, existencia = f.existencia.id) {
  const { rows: [balance] } = await f.c.query('SELECT * FROM existencias WHERE id=$1 FOR UPDATE',[existencia]);
  const row = await insert(f.c,'movimientos_inventario',{
    empresa_id:balance.empresa_id,sucursal_id:balance.sucursal_id,existencia_id:existencia,
    tipo:delta>0?'apertura':'consumo_manual',cantidad_delta:String(delta),version_saldo:String(BigInt(balance.version)+1n),
    usuario_id:f.solicitado.id,motivo:'Validación reversible',clave_operacion:uuid(),indice_operacion:1,hash_solicitud:digest,...extra,
  });
  await f.c.query('UPDATE existencias SET cantidad=cantidad+$1::numeric, version=version+1 WHERE id=$2',[String(delta),existencia]);
  return row;
}
async function adjustment(f, delta=-2) {
  const a = await insert(f.c,'ajustes_inventario',{...f.scope,codigo:uuid(),solicitado_por:f.solicitado.id,motivo:'Diferencia verificada temporal',clave_operacion:uuid()});
  const e = (await f.c.query('SELECT version FROM existencias WHERE id=$1',[f.existencia.id])).rows[0];
  const d = await insert(f.c,'ajustes_inventario_detalle',{...f.scope,ajuste_id:a.id,existencia_id:f.existencia.id,cantidad_delta:delta,version_esperada:e.version});
  await f.c.query("UPDATE ajustes_inventario SET estado='solicitado' WHERE id=$1",[a.id]);
  return {a,d};
}
async function approve(f,a) {
  await f.c.query("UPDATE ajustes_inventario SET estado='aprobado', revisado_por=$1 WHERE id=$2",[f.supervisor.id,a.id]);
}
async function sale(f) {
  const menu = await insert(f.c,'categorias_menu',{...f.company,nombre:'Temporal'});
  const product = await insert(f.c,'productos_menu',{...f.company,categoria_id:menu.id,codigo:'P1',nombre:'Temporal'});
  const branchProduct = await insert(f.c,'productos_sucursales',{...f.scope,producto_id:product.id,precio:'100.00',modalidad:'sin_control'});
  const session = await insert(f.c,'sesiones_mesa',{...f.scope,abierta_por:f.solicitado.id,personas:1});
  const order = await insert(f.c,'pedidos',{...f.scope,codigo:uuid(),tipo:'local',sesion_mesa_id:session.id,creado_por:f.solicitado.id,tomado_por:f.solicitado.id,modificado_por:f.solicitado.id,clave_operacion:uuid()});
  await f.c.query("UPDATE pedidos SET estado='confirmado',confirmado_por=$1,confirmado_en=clock_timestamp() WHERE id=$2",[f.solicitado.id,order.id]);
  const line = await insert(f.c,'pedidos_detalle',{...f.scope,pedido_id:order.id,producto_sucursal_id:branchProduct.id,nombre_producto:'Temporal',cantidad:1,precio_unitario:100,modalidad:'sin_control',importe_original:100,secuencia:1});
  const bill = await insert(f.c,'cuentas',{...f.scope,pedido_id:order.id,nombre:'Cuenta temporal'});
  const allocation = await insert(f.c,'cuentas_asignaciones',{...f.scope,pedido_id:order.id,cuenta_id:bill.id,pedido_detalle_id:line.id,importe_original:100,secuencia:1,creado_por:f.solicitado.id});
  return {menu,product,branchProduct,session,order,line,bill,allocation};
}
async function payment(f) {
  const s=await sale(f);
  const method=await insert(f.c,'metodos_pago',{...f.company,codigo:'efectivo',nombre:'Efectivo',es_efectivo:true});
  const register=await insert(f.c,'cajas',{...f.scope,codigo:'C1',nombre:'Temporal'});
  const shift=await insert(f.c,'turnos_caja',{...f.scope,caja_id:register.id,cajero_id:f.solicitado.id,abierto_en:new Date(),fondo_inicial:0});
  const attempt=await insert(f.c,'intentos_pago',{...f.scope,cuenta_id:s.bill.id,turno_id:shift.id,cajero_id:f.solicitado.id,clave_operacion:uuid(),hash_solicitud:digest});
  const pay=await insert(f.c,'pagos',{...f.scope,cuenta_id:s.bill.id,turno_id:shift.id,intento_id:attempt.id,registrado_por:f.solicitado.id,pagado_en:new Date(),importe_total:110,clave_operacion:uuid(),hash_solicitud:digest});
  const part=await insert(f.c,'pagos_partes',{...f.scope,pago_id:pay.id,metodo_id:method.id,principal:100,propina:10,recibido:120,cambio:10});
  await insert(f.c,'pagos_imputaciones',{...f.scope,pago_parte_id:part.id,asignacion_id:s.allocation.id,importe:100});
  const tip=await insert(f.c,'propinas',{...f.scope,pago_parte_id:part.id,beneficiario_id:f.solicitado.id,importe:10});
  await insert(f.c,'movimientos_caja',{...f.scope,turno_id:shift.id,tipo:'cobro',importe_delta:110,pago_parte_id:part.id,usuario_id:f.solicitado.id,motivo:'Prueba reversible',ocurrido_en:new Date(),clave_operacion:uuid(),indice_operacion:1});
  await f.c.query("UPDATE intentos_pago SET estado='confirmado',resuelto_en=clock_timestamp() WHERE id=$1",[attempt.id]);
  return {...s,method,register,shift,attempt,pay,part,tip};
}
async function run(name,fn) {
  const c=await connect('fastrestaurant_v2_test');
  try {
    await c.query('BEGIN');
    if(candidate) await c.query(candidate);
    const f=await fixture(c);
    await fn(f);
    await c.query('SET CONSTRAINTS ALL IMMEDIATE');
    results.push({prueba:name,resultado:'correcto'});
  } catch(error) {
    results.push({prueba:name,resultado:'fallo',error:safeError(error)});
    process.exitCode=1;
  } finally {await c.query('ROLLBACK');await c.end();}
}

await run('FK rechaza referencias entre empresas',async f=>{
  await f.c.query("SELECT set_config('app.usuario_id','',true)");
  const otra=await insert(f.c,'empresas',{nombre:'Otra temporal'});
  await rejects(f.c,()=>insert(f.c,'insumos',{empresa_id:otra.id,categoria_id:f.categoria.id,unidad_base_id:f.unidad.id,codigo:'X',nombre:'X',tipo:'materia_prima'}),'23503');
});
await run('FK rechaza ubicación de otra sucursal',async f=>{
  const s=await insert(f.c,'sucursales',{...f.company,codigo:'OTRA',nombre:'Temporal'});
  await rejects(f.c,()=>insert(f.c,'existencias',{empresa_id:f.empresa.id,sucursal_id:s.id,insumo_id:f.insumo.id,ubicacion_id:f.ubicacion.id}),'23503');
});
await run('Unicidad de existencia sin lote',async f=>{
  await rejects(f.c,()=>insert(f.c,'existencias',{...f.scope,insumo_id:f.insumo.id,ubicacion_id:f.ubicacion.id}),'23505');
});
await run('Saldo no puede cambiar sin libro',async f=>{
  await rejects(f.c,()=>f.c.query('UPDATE existencias SET cantidad=10 WHERE id=$1',[f.existencia.id]));
});
await run('Entrada y consumo concilian saldo y versiones',async f=>{
  await move(f,10);await move(f,-4);
  const e=(await f.c.query('SELECT cantidad,version FROM existencias WHERE id=$1',[f.existencia.id])).rows[0];
  assert.equal(e.cantidad,'6.000000');assert.equal(e.version,'3');
});
await run('Salida no permite saldo negativo',async f=>{
  await move(f,2);await rejects(f.c,()=>move(f,-3));
});
await run('Movimiento duplicado por clave se rechaza',async f=>{
  const first=await move(f,2);
  await rejects(f.c,()=>move(f,1,{clave_operacion:first.clave_operacion}),'23505');
});
await run('Versión obsoleta se rechaza',async f=>{
  await move(f,2);await rejects(f.c,()=>move(f,1,{version_saldo:2}));
});
await run('Libro y auditoría no admiten UPDATE',async f=>{
  const m=await move(f,2);
  await rejects(f.c,()=>f.c.query("UPDATE movimientos_inventario SET motivo='alterado' WHERE id=$1",[m.id]));
  await rejects(f.c,()=>f.c.query("UPDATE auditoria_eventos SET accion='alterada' WHERE empresa_id=$1",[f.empresa.id]));
});
await run('Auditoría limpia secretos JSON anidados',async f=>{
  const a=await insert(f.c,'auditoria_eventos',{...f.scope,usuario_id:f.solicitado.id,actor_tipo:'usuario',modulo:'prueba',entidad:'prueba',accion:'prueba',datos_nuevos:{nombre:'visible',propina:'10.00',hash_pin:'NO_REAL',password:'NO_REAL',nested:{hash_token:'NO_REAL',valor:1},array:[{contrasena:'NO_REAL',ok:true}]}});
  assert.deepEqual(a.datos_nuevos,{nombre:'visible',propina:'10.00',nested:{valor:1},array:[{ok:true}]});
  const leaks=(await f.c.query("SELECT count(*)::int n FROM auditoria_eventos WHERE empresa_id=$1 AND datos_nuevos::text LIKE '%hash_contrasena%'",[f.empresa.id])).rows[0].n;
  assert.equal(leaks,0);
});
await run('Ajuste no permite autoaprobación',async f=>{
  await move(f,10);const {a}=await adjustment(f);
  await insert(f.c,'usuarios_sucursales_roles',{...f.scope,usuario_id:f.solicitado.id,rol_id:f.rol.id});
  await rejects(f.c,()=>f.c.query("UPDATE ajustes_inventario SET estado='aprobado',revisado_por=$1 WHERE id=$2",[f.solicitado.id,a.id]));
});
await run('Supervisor sin permiso no puede aprobar',async f=>{
  await move(f,10);const {a}=await adjustment(f);
  await f.c.query('UPDATE usuarios_sucursales_roles SET activo=false WHERE usuario_id=$1',[f.supervisor.id]);
  await rejects(f.c,()=>approve(f,a));
});
await run('Ajuste pendiente no genera movimiento',async f=>{
  await move(f,10);const {d}=await adjustment(f);
  await rejects(f.c,()=>move(f,-2,{tipo:'ajuste',ajuste_detalle_id:d.id}));
});
await run('Detalle presentado queda sellado',async f=>{
  await move(f,10);const {d}=await adjustment(f);
  await rejects(f.c,()=>f.c.query('UPDATE ajustes_inventario_detalle SET cantidad_delta=-3 WHERE id=$1',[d.id]));
});
await run('Ajuste aplicado exige todos sus movimientos',async f=>{
  await move(f,10);const {a}=await adjustment(f);await approve(f,a);
  await rejects(f.c,()=>f.c.query("UPDATE ajustes_inventario SET estado='aplicado',aplicado_en=clock_timestamp() WHERE id=$1",[a.id]));
});
await run('Ajuste aprobado se aplica una sola vez y queda inmutable',async f=>{
  await move(f,10);const {a,d}=await adjustment(f);await approve(f,a);
  await move(f,-2,{tipo:'ajuste',ajuste_detalle_id:d.id});
  await f.c.query("UPDATE ajustes_inventario SET estado='aplicado',aplicado_en=clock_timestamp() WHERE id=$1",[a.id]);
  await f.c.query('SET CONSTRAINTS ALL IMMEDIATE');
  await f.c.query('SET CONSTRAINTS ALL DEFERRED');
  await rejects(f.c,()=>move(f,-2,{tipo:'ajuste',ajuste_detalle_id:d.id}));
  await rejects(f.c,()=>f.c.query("UPDATE ajustes_inventario SET motivo='otro' WHERE id=$1",[a.id]));
});
await run('Cambio de saldo invalida aplicación previamente aprobada',async f=>{
  await move(f,10);const {a,d}=await adjustment(f);await approve(f,a);await move(f,-1);
  await rejects(f.c,()=>move(f,-2,{tipo:'ajuste',ajuste_detalle_id:d.id}));
});
await run('Rechazo se conserva y no puede reabrirse',async f=>{
  await move(f,10);const {a}=await adjustment(f);
  await f.c.query("UPDATE ajustes_inventario SET estado='rechazado',revisado_por=$1,motivo_rechazo='No procede' WHERE id=$2",[f.supervisor.id,a.id]);
  await rejects(f.c,()=>f.c.query("UPDATE ajustes_inventario SET estado='solicitado' WHERE id=$1",[a.id]));
});
await run('Conteo reconcilia movimientos posteriores sin diferencia falsa',async f=>{
  await move(f,30);await move(f,-4);
  const past=new Date(Date.now()-60000),effective=new Date(Date.now()-30000);
  const count=await insert(f.c,'conteos_inventario',{...f.scope,codigo:uuid(),ubicacion_id:f.ubicacion.id,responsable_id:f.solicitado.id,supervisor_id:f.supervisor.id,iniciado_en:past,clave_operacion:uuid()});
  const d=await insert(f.c,'conteos_detalle',{...f.scope,conteo_id:count.id,existencia_id:f.existencia.id,cantidad_referencia:30,version_referencia:2,referencia_en:past,cantidad_fisica:30,contado_por:f.solicitado.id,conteo_efectivo_en:effective,registrado_en:new Date(),version_corte:2,cantidad_esperada_corte:30,verificacion:'verificado'});
  assert.equal(d.diferencia,'0.000000');
  await rejects(f.c,()=>f.c.query('UPDATE conteos_detalle SET cantidad_fisica=26 WHERE id=$1',[d.id]));
});
await run('Alerta incluye igualdad con mínimo y política sin existencia',async f=>{
  await move(f,5);
  await insert(f.c,'politicas_stock',{...f.scope,insumo_id:f.insumo.id,ubicacion_id:f.ubicacion.id,stock_minimo:5,stock_objetivo:10,creado_por:f.solicitado.id,modificado_por:f.solicitado.id});
  const rows=(await f.c.query('SELECT disponible,reposicion_sugerida FROM v_stock_bajo WHERE empresa_id=$1',[f.empresa.id])).rows;
  assert.equal(rows.length,1);assert.equal(rows[0].disponible,'5.000000');
});
await run('Jerarquía no admite padre hoja ni ciclo',async f=>{
  await rejects(f.c,()=>insert(f.c,'ubicaciones_inventario',{...f.scope,padre_id:f.ubicacion.id,codigo:'HIJO',nombre:'Temporal',tipo:'estante'}));
  const parent=await insert(f.c,'ubicaciones_inventario',{...f.scope,codigo:'PADRE',nombre:'Temporal',tipo:'almacen',es_hoja:false});
  const child=await insert(f.c,'ubicaciones_inventario',{...f.scope,padre_id:parent.id,codigo:'HIJO2',nombre:'Temporal',tipo:'almacen',es_hoja:false});
  await rejects(f.c,()=>f.c.query('UPDATE ubicaciones_inventario SET padre_id=$1 WHERE id=$2',[child.id,parent.id]));
});
await run('Pedido sin modalidad preparado no puede consumir porciones',async f=>{
  const s=await sale(f);
  await rejects(f.c,()=>insert(f.c,'consumos_pedidos',{...f.scope,pedido_detalle_id:s.line.id,existencia_id:f.existencia.id,cantidad_base:1,registrado_por:f.solicitado.id,ocurrido_en:new Date(),clave_operacion:uuid(),indice_operacion:1}));
});
await run('Pago, partes, imputaciones, propina y efectivo concilian',async f=>{
  await payment(f);
  const s=(await f.c.query('SELECT exigible,pagado,pendiente FROM v_saldos_cuentas WHERE empresa_id=$1',[f.empresa.id])).rows[0];
  assert.equal(s.exigible,'100.00');assert.equal(s.pagado,'100.00');assert.equal(s.pendiente,'0.00');
});
await run('Pago confirmado no admite modificación y cuenta no reduce pagado',async f=>{
  const p=await payment(f);await f.c.query('SET CONSTRAINTS ALL IMMEDIATE');await f.c.query('SET CONSTRAINTS ALL DEFERRED');
  await rejects(f.c,()=>f.c.query('UPDATE pagos SET importe_total=1 WHERE id=$1',[p.pay.id]));
  await rejects(f.c,()=>insert(f.c,'cuentas_eventos',{...f.scope,asignacion_id:p.allocation.id,tipo:'correccion_autorizada',importe_delta:-1,usuario_id:f.solicitado.id,motivo:'Temporal',clave_operacion:uuid(),indice_operacion:1}));
});
await run('Cierre bloquea nuevas admisiones y cierre confirmado es inmutable',async f=>{
  const p=await payment(f);
  await f.c.query("UPDATE turnos_caja SET estado='cerrando',inicio_cierre_en=clock_timestamp() WHERE id=$1",[p.shift.id]);
  await rejects(f.c,()=>insert(f.c,'intentos_pago',{...f.scope,cuenta_id:p.bill.id,turno_id:p.shift.id,cajero_id:f.solicitado.id,clave_operacion:uuid(),hash_solicitud:digest}));
  await f.c.query("UPDATE turnos_caja SET estado='cerrado',cerrado_en=clock_timestamp(),cerrado_por=$1,efectivo_esperado=110,efectivo_contado=110 WHERE id=$2",[f.solicitado.id,p.shift.id]);
  await rejects(f.c,()=>f.c.query('UPDATE turnos_caja SET efectivo_contado=111 WHERE id=$1',[p.shift.id]));
});
await run('Reserva confirmada no admite superposición de mesa',async f=>{
  const area=await insert(f.c,'areas_mesas',{...f.scope,nombre:'Temporal'});
  const mesa=await insert(f.c,'mesas',{...f.scope,area_id:area.id,numero:'1',capacidad:4});
  const values={...f.scope,nombre_cliente:'Temporal',inicio:new Date(Date.now()+60000),fin:new Date(Date.now()+3600000),personas:2,estado:'confirmada',creado_por:f.solicitado.id};
  const a=await insert(f.c,'reservas',values),b=await insert(f.c,'reservas',values);
  await insert(f.c,'reservas_mesas',{...f.scope,reserva_id:a.id,mesa_id:mesa.id});
  await rejects(f.c,()=>insert(f.c,'reservas_mesas',{...f.scope,reserva_id:b.id,mesa_id:mesa.id}));
});

await run('Recepción confirmada genera una sola entrada trazable',async f=>{
  const supplier=await insert(f.c,'proveedores',{...f.company,nombre:'Temporal'});
  const receipt=await insert(f.c,'recepciones',{...f.scope,codigo:uuid(),recibido_por:f.solicitado.id,recibido_en:new Date(),clave_operacion:uuid()});
  const detail=await insert(f.c,'recepciones_detalle',{...f.scope,recepcion_id:receipt.id,proveedor_id:supplier.id,existencia_id:f.existencia.id,unidad_id:f.unidad.id,cantidad:2,factor_a_base:3,costo_unitario:10});
  await f.c.query("UPDATE recepciones SET estado='confirmada' WHERE id=$1",[receipt.id]);
  await move(f,6,{tipo:'recepcion',recepcion_detalle_id:detail.id});
  await f.c.query('SET CONSTRAINTS ALL IMMEDIATE');await f.c.query('SET CONSTRAINTS ALL DEFERRED');
  await rejects(f.c,()=>move(f,6,{tipo:'recepcion',recepcion_detalle_id:detail.id}),'23505');
});
await run('Recepción confirmada sin entrada se rechaza',async f=>{
  const receipt=await insert(f.c,'recepciones',{...f.scope,codigo:uuid(),recibido_por:f.solicitado.id,recibido_en:new Date(),clave_operacion:uuid()});
  await rejects(f.c,()=>f.c.query("UPDATE recepciones SET estado='confirmada' WHERE id=$1",[receipt.id]));
});
await run('Producción anticipada y venta consumen materia prima una sola vez',async f=>{
  await move(f,10);
  const prepared=await insert(f.c,'insumos',{...f.company,categoria_id:f.categoria.id,unidad_base_id:f.unidad.id,codigo:'PREP',nombre:'Preparado',tipo:'preparado'});
  const lot=await insert(f.c,'lotes_insumos',{...f.company,insumo_id:prepared.id,codigo:'L1'});
  const balance=await insert(f.c,'existencias',{...f.scope,insumo_id:prepared.id,ubicacion_id:f.ubicacion.id,lote_id:lot.id});
  const recipe=await insert(f.c,'recetas',{...f.company,insumo_resultado_id:prepared.id,nombre:'Preparación temporal',version:1,rendimiento:5,unidad_rendimiento_id:f.unidad.id,creado_por:f.solicitado.id});
  const production=await insert(f.c,'producciones',{...f.scope,codigo:uuid(),receta_id:recipe.id,modalidad:'anticipada',cantidad_elaborada:5,unidad_id:f.unidad.id,receta_snapshot:{version:1},producido_por:f.solicitado.id,iniciado_en:new Date(),clave_operacion:uuid()});
  const input=await insert(f.c,'producciones_detalle',{...f.scope,produccion_id:production.id,existencia_id:f.existencia.id,cantidad_consumida_base:4,cantidad_merma_base:1});
  const output=await insert(f.c,'porciones_preparadas',{...f.scope,produccion_id:production.id,existencia_id:balance.id,cantidad_producida_base:5,numero_porciones:5,producido_en:new Date()});
  await f.c.query("UPDATE producciones SET estado='confirmada',finalizado_en=clock_timestamp() WHERE id=$1",[production.id]);
  await move(f,-4,{tipo:'consumo_produccion',produccion_detalle_id:input.id});
  await move(f,5,{tipo:'entrada_produccion',porcion_preparada_id:output.id},balance.id);
  const order=await sale(f);
  await f.c.query("UPDATE pedidos_detalle SET modalidad='preparado',insumo_preparado_id=$1 WHERE id=$2",[prepared.id,order.line.id]);
  const consumption=await insert(f.c,'consumos_pedidos',{...f.scope,pedido_detalle_id:order.line.id,existencia_id:balance.id,cantidad_base:1,registrado_por:f.solicitado.id,ocurrido_en:new Date(),clave_operacion:uuid(),indice_operacion:1});
  await move(f,-1,{tipo:'consumo_pedido',consumo_pedido_id:consumption.id},balance.id);
  const raw=(await f.c.query('SELECT cantidad FROM existencias WHERE id=$1',[f.existencia.id])).rows[0];
  const available=(await f.c.query('SELECT cantidad FROM existencias WHERE id=$1',[balance.id])).rows[0];
  assert.equal(raw.cantidad,'6.000000');assert.equal(available.cantidad,'4.000000');
  await rejects(f.c,()=>f.c.query('UPDATE producciones_detalle SET cantidad_consumida_base=5 WHERE id=$1',[input.id]));
});
await run('Preparación directa no puede consumir preparado del mismo pedido',async f=>{
  await move(f,10);const s=await sale(f);
  const recipe=await insert(f.c,'recetas',{...f.company,producto_id:s.product.id,nombre:'Directa',version:1,rendimiento:1,unidad_rendimiento_id:f.unidad.id,creado_por:f.solicitado.id});
  await f.c.query("UPDATE pedidos_detalle SET modalidad='directa',receta_id=$1 WHERE id=$2",[recipe.id,s.line.id]);
  const p=await insert(f.c,'producciones',{...f.scope,codigo:uuid(),receta_id:recipe.id,modalidad:'directa',pedido_detalle_id:s.line.id,cantidad_elaborada:1,unidad_id:f.unidad.id,receta_snapshot:{version:1},producido_por:f.solicitado.id,iniciado_en:new Date(),clave_operacion:uuid()});
  const d=await insert(f.c,'producciones_detalle',{...f.scope,produccion_id:p.id,existencia_id:f.existencia.id,cantidad_consumida_base:2});
  await f.c.query("UPDATE producciones SET estado='confirmada' WHERE id=$1",[p.id]);
  await move(f,-2,{tipo:'consumo_produccion',produccion_detalle_id:d.id});
  await rejects(f.c,()=>insert(f.c,'consumos_pedidos',{...f.scope,pedido_detalle_id:s.line.id,existencia_id:f.existencia.id,cantidad_base:1,registrado_por:f.solicitado.id,ocurrido_en:new Date(),clave_operacion:uuid(),indice_operacion:1}));
});
await run('Traslado parcial conserva total y deja remanente en tránsito',async f=>{
  await move(f,10);
  const transit=await insert(f.c,'ubicaciones_inventario',{...f.scope,codigo:'TRANS',nombre:'Tránsito',tipo:'transito'});
  const target=await insert(f.c,'ubicaciones_inventario',{...f.scope,codigo:'DEST',nombre:'Destino',tipo:'cocina'});
  const transitBalance=await insert(f.c,'existencias',{...f.scope,insumo_id:f.insumo.id,ubicacion_id:transit.id});
  const targetBalance=await insert(f.c,'existencias',{...f.scope,insumo_id:f.insumo.id,ubicacion_id:target.id});
  const transfer=await insert(f.c,'traslados',{...f.company,codigo:uuid(),solicitado_por:f.solicitado.id,clave_operacion:uuid()});
  const detail=await insert(f.c,'traslados_detalle',{...f.company,traslado_id:transfer.id,existencia_origen_id:f.existencia.id,existencia_transito_id:transitBalance.id,existencia_destino_id:targetBalance.id,cantidad_solicitada:4});
  const dispatch=await insert(f.c,'traslados_despachos',{...f.company,traslado_detalle_id:detail.id,cantidad_enviada:4,entregado_por:f.solicitado.id,enviado_en:new Date(),clave_operacion:uuid()});
  await move(f,-4,{tipo:'traslado_salida',traslado_despacho_id:dispatch.id});
  await move(f,4,{tipo:'traslado_transito_entrada',traslado_despacho_id:dispatch.id},transitBalance.id);
  const receipt=await insert(f.c,'traslados_recepciones',{...f.company,despacho_id:dispatch.id,cantidad_recibida:3,recibido_por:f.supervisor.id,recibido_en:new Date(),clave_operacion:uuid()});
  await move(f,-3,{tipo:'traslado_transito_salida',traslado_recepcion_id:receipt.id},transitBalance.id);
  await move(f,3,{tipo:'traslado_entrada',traslado_recepcion_id:receipt.id},targetBalance.id);
  const balances=(await f.c.query('SELECT cantidad FROM existencias WHERE id=ANY($1::uuid[]) ORDER BY cantidad',[ [f.existencia.id,transitBalance.id,targetBalance.id] ])).rows;
  assert.deepEqual(balances.map(x=>x.cantidad),['1.000000','3.000000','6.000000']);
  await f.c.query('SET CONSTRAINTS ALL IMMEDIATE');await f.c.query('SET CONSTRAINTS ALL DEFERRED');
  await rejects(f.c,()=>insert(f.c,'traslados_recepciones',{...f.company,despacho_id:dispatch.id,cantidad_recibida:2,recibido_por:f.supervisor.id,recibido_en:new Date(),clave_operacion:uuid()}));
});
await run('Catering planificado no crea movimientos ni reserva',async f=>{
  const event=await insert(f.c,'eventos_catering',{...f.scope,codigo:uuid(),nombre:'Temporal',creado_por:f.solicitado.id});
  await insert(f.c,'catering_planificacion',{...f.scope,evento_id:event.id,insumo_id:f.insumo.id,unidad_id:f.unidad.id,cantidad_estimada:100});
  const row=(await f.c.query('SELECT cantidad,cantidad_reservada FROM existencias WHERE id=$1',[f.existencia.id])).rows[0];
  assert.equal(row.cantidad,'0.000000');assert.equal(row.cantidad_reservada,'0.000000');
});

console.log(JSON.stringify({base:'fastrestaurant_v2_test',aprobadas:results.filter(r=>r.resultado==='correcto').length,fallidas:results.filter(r=>r.resultado==='fallo').length,pruebas:results},null,2));

const c=await connect('fastrestaurant_v2_test');
try {
  await c.query('BEGIN READ ONLY');
  const names=(await c.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'schema_migrations' ORDER BY tablename")).rows;
  for(const {tablename} of names) {
    const {rows:[{n}]}=await c.query(`SELECT count(*)::int AS n FROM public.${tablename}`);
    assert.equal(n,0,`Datos de negocio inesperados en ${tablename}`);
  }
  await c.query('COMMIT');
  console.log('Sin datos de negocio persistidos; todas las pruebas finalizaron en ROLLBACK.');
} catch(error) {console.error(safeError(error));process.exitCode=1;} finally {await c.end();}
