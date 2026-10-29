// Semilla manual autorizada, únicamente test. No representa existencias comerciales reales.
// Los porcionados se reciben como unidades ya fraccionadas; no simula producción interna.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';
const require=createRequire(new URL('../../../backend/package.json',import.meta.url));
const {Client}=require('pg');
process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env',import.meta.url)));
if(process.env.DB_NAME!=='fastrestaurant_v2_test'||process.env.DB_USER!=='fastrestaurant_v2_app')throw Error('Solo se admite test con el usuario autorizado.');
const client=new Client({host:process.env.DB_HOST,port:Number(process.env.DB_PORT),database:'fastrestaurant_v2_test',user:process.env.DB_USER,password:process.env.DB_PASSWORD,connectionTimeoutMillis:5000});
const marker='PRUEBA-INV-20261027';
const groups=[
 {code:'TEST-FREEZER-1',name:'Freezer 1',type:'freezer',unit:'kg',presentation:'Materia prima bruta congelada, medida en kilogramos.',expiry:90,supplier:'Congelados · proveedor ficticio de pruebas',items:[
 ['Pechuga de pollo bruta','Carnes','24.5','8','40','95.00'],['Res para bistec bruta','Carnes','2.5','6','25','220.00'],['Lomo de cerdo bruto','Carnes','18','5','30','125.00'],['Filete de tilapia bruto','Pescados','15.75','5','25','150.00'],['Camarón crudo bruto','Mariscos','1.5','4','15','280.00'],['Carne molida de res bruta','Carnes','20','6','30','175.00'],['Alitas de pollo brutas','Carnes','22.25','8','35','85.00'],['Costilla de cerdo bruta','Carnes','3','5','20','145.00'],['Calamar crudo bruto','Mariscos','12','4','20','190.00'],['Brócoli congelado a granel','Verduras','16','5','25','70.00'],['Pulpa de fresa a granel','Frutas','2','4','15','90.00'],['Yuca congelada a granel','Verduras','25','8','40','35.00']]},
 {code:'TEST-REFRIGERADOR-1',name:'Refrigerador 1',type:'otra',unit:'porcion',presentation:'Porción recibida ya fraccionada; no producida ni descontada del freezer en esta semilla.',expiry:7,supplier:'Porcionados refrigerados · proveedor ficticio de pruebas',items:[
 ['Pollo crudo porcionado 180 g','Carnes','60','20','100','18.00'],['Res para bistec porcionada 200 g','Carnes','8','15','60','45.00'],['Cerdo crudo porcionado 180 g','Carnes','45','15','80','24.00'],['Tilapia cruda porcionada 180 g','Pescados','40','12','70','29.00'],['Camarón crudo porcionado 120 g','Mariscos','6','10','50','36.00'],['Queso cheddar porcionado 30 g','Lácteos','100','30','150','7.00'],['Mozzarella porcionada 40 g','Lácteos','80','25','120','9.00'],['Lechuga porcionada 80 g','Verduras','12','20','80','4.00'],['Tomate porcionado 80 g','Verduras','70','20','110','5.00'],['Cebolla porcionada 50 g','Verduras','90','25','130','2.00'],['Fresa porcionada 100 g','Frutas','10','15','60','12.00'],['Piña porcionada 150 g','Frutas','55','15','90','7.00']]},
 {code:'TEST-ALMACEN-SECOS',name:'Almacén / Secos',type:'almacen',unit:'porcion',presentation:'Porción seca recibida sellada y prepesada; no producida en esta semilla.',expiry:180,supplier:'Secos porcionados · proveedor ficticio de pruebas',items:[
 ['Arroz crudo porcionado 100 g','Granos','180','50','250','3.20'],['Pasta seca porcionada 100 g','Granos','20','40','180','5.00'],['Frijol seco porcionado 100 g','Granos','160','45','220','4.50'],['Café molido porcionado 18 g','Bebidas','200','60','300','7.50'],['Azúcar porcionada 10 g','Condimentos','30','80','400','0.50'],['Avena porcionada 50 g','Granos','150','40','220','2.00'],['Harina de trigo porcionada 100 g','Panificación','120','35','180','2.80'],['Pan molido porcionado 50 g','Panificación','15','25','120','3.00'],['Sal porcionada 5 g','Condimentos','350','100','500','0.20'],['Té negro porcionado 2 g','Bebidas','220','60','300','1.50'],['Cacao en polvo porcionado 20 g','Panificación','18','30','150','4.00'],['Orégano seco porcionado 2 g','Condimentos','130','40','200','0.80']]}
];
const insert=async(table,data)=>{const keys=Object.keys(data);return(await client.query(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING id`,keys.map(k=>data[k]))).rows[0].id};
const inventoryTables=['unidades_medida','categorias_insumos','insumos','equivalencias_unidad','proveedores','insumos_proveedores','ubicaciones_inventario','lotes_insumos','existencias','politicas_stock','recepciones','recepciones_detalle','movimientos_inventario'];
let transaction=false;
try{
 await client.connect();
 const {rows:[identity]}=await client.query('SELECT current_database() AS base,current_user AS usuario');
 if(identity.base!=='fastrestaurant_v2_test'||identity.usuario!=='fastrestaurant_v2_app')throw Error('Identidad inesperada');
 await client.query('BEGIN');transaction=true;
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended('fastrestaurant-inventario-test-semilla',0))");
 await client.query(`LOCK TABLE ${inventoryTables.join(',')} IN SHARE ROW EXCLUSIVE MODE`);
 const repeated=(await client.query('SELECT codigo FROM recepciones WHERE codigo LIKE $1',[marker+'%'])).rows;
 if(repeated.length)throw Error('La semilla ya existe; no se duplica ni sobrescribe.');
 for(const table of inventoryTables){if((await client.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n!==0)throw Error('Inventario existente no esperado: '+table+'. Revisar antes de cargar.');}
 const actors=(await client.query(`SELECT u.id AS usuario_id,u.empresa_id,s.id AS sucursal_id
 FROM usuarios u JOIN empresas e ON e.id=u.empresa_id AND e.activa
 JOIN usuarios_sucursales_roles a ON a.usuario_id=u.id AND a.empresa_id=u.empresa_id AND a.activo
 JOIN sucursales s ON s.id=a.sucursal_id AND s.empresa_id=a.empresa_id AND s.activa
 WHERE u.nombre_usuario='admin.prueba' AND u.activo AND e.nombre='Restaurante de pruebas v2' AND s.codigo='PRUEBAS-CENTRO'`)).rows;
 if(actors.length!==1)throw Error('Administrador/sucursal de pruebas no inequívocos.');
 const actor=actors[0],company={empresa_id:actor.empresa_id},scope={...company,sucursal_id:actor.sucursal_id},operation=randomUUID();
 await client.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo',$2,true),set_config('app.clave_operacion',$3,true)",[actor.usuario_id,'Carga ficticia de inventario autorizada para pruebas, exclusivamente test',operation]);
 const {rows:[dates]}=await client.query("SELECT (clock_timestamp() AT TIME ZONE 'America/Tegucigalpa')::date::text AS fecha");
 const units={kg:await insert('unidades_medida',{...company,codigo:'KG',nombre:'Kilogramo',dimension:'masa'}),porcion:await insert('unidades_medida',{...company,codigo:'PORCION',nombre:'Porción individual especificada por insumo',dimension:'conteo'})};
 const categories={};let index=0;
 for(const name of new Set(groups.flatMap(g=>g.items.map(i=>i[1]))))categories[name]=await insert('categorias_insumos',{...company,nombre:name,descripcion:'Catálogo ficticio de pruebas · '+marker});
 for(const [groupIndex,g]of groups.entries()){
  const location=await insert('ubicaciones_inventario',{...scope,codigo:g.code,nombre:g.name,tipo:g.type,direccion_fisica:'Zona ficticia de pruebas; sin capacidad física configurada',es_hoja:true});
  const supplier=await insert('proveedores',{...company,nombre:g.supplier,contacto:'Proveedor ficticio sin datos de contacto reales'});
  const receipt=await insert('recepciones',{...scope,codigo:`${marker}-${groupIndex+1}`,recibido_por:actor.usuario_id,recibido_en:new Date(),estado:'borrador',clave_operacion:randomUUID(),observaciones:`Datos ficticios de pruebas. ${g.presentation}`});
  const expiry=(await client.query('SELECT ($1::date+$2::int)::text AS fecha',[dates.fecha,g.expiry])).rows[0].fecha;
  const pending=[];
  for(const[name,category,quantity,minimum,target,cost]of g.items){
   index++;const code='TEST-INV-'+String(index).padStart(3,'0');
   const supply=await insert('insumos',{...company,categoria_id:categories[category],unidad_base_id:units[g.unit],codigo:code,nombre:name,tipo:'materia_prima',descripcion:`DATOS DE PRUEBA. ${g.presentation} Gramajes/presentaciones no implican conversión automática ni receta.`,perecedero:groupIndex!==2});
   await insert('insumos_proveedores',{...company,insumo_id:supply,proveedor_id:supplier,codigo_proveedor:code});
   const lot=await insert('lotes_insumos',{...company,insumo_id:supply,codigo:`${marker}-LOTE-${index}`,proveedor_id:supplier,fecha_vencimiento:expiry,costo_unitario_base:cost,observaciones:'Lote ficticio; vencimiento ilustrativo de pruebas, no política de conservación real.'});
   const stock=await insert('existencias',{...scope,insumo_id:supply,ubicacion_id:location,lote_id:lot,cantidad:'0',cantidad_reservada:'0',version:1});
   await insert('politicas_stock',{...scope,insumo_id:supply,ubicacion_id:location,stock_minimo:minimum,stock_objetivo:target,creado_por:actor.usuario_id,modificado_por:actor.usuario_id});
   const detail=await insert('recepciones_detalle',{...scope,recepcion_id:receipt,proveedor_id:supplier,existencia_id:stock,unidad_id:units[g.unit],cantidad:quantity,factor_a_base:'1',costo_unitario:cost,observaciones:`Entrada ficticia a ${g.name}. ${g.presentation}`});
   pending.push({stock,detail,quantity,code,index});
  }
  await client.query("UPDATE recepciones SET estado='confirmada' WHERE id=$1",[receipt]);
  for(const p of pending){
   await insert('movimientos_inventario',{...scope,existencia_id:p.stock,tipo:'recepcion',cantidad_delta:p.quantity,version_saldo:2,usuario_id:actor.usuario_id,motivo:`Recepción ficticia ${marker}; ${p.code}`,recepcion_detalle_id:p.detail,clave_operacion:operation,indice_operacion:p.index,hash_solicitud:createHash('sha256').update(JSON.stringify({marker,code:p.code,quantity:p.quantity,location:g.code})).digest('hex')});
   await client.query('UPDATE existencias SET cantidad=$1,version=2 WHERE id=$2',[p.quantity,p.stock]);
  }
 }
 await client.query('SET CONSTRAINTS ALL IMMEDIATE');
 const summary=(await client.query(`SELECT u.nombre AS ubicacion,um.codigo AS unidad,count(*)::int AS insumos,
 count(*) FILTER(WHERE e.cantidad>p.stock_minimo)::int AS normal,
 count(*) FILTER(WHERE e.cantidad>0 AND e.cantidad<=p.stock_minimo)::int AS bajo,
 count(*) FILTER(WHERE e.cantidad=0)::int AS sin_stock
 FROM existencias e JOIN ubicaciones_inventario u ON u.id=e.ubicacion_id JOIN insumos i ON i.id=e.insumo_id
 JOIN unidades_medida um ON um.id=i.unidad_base_id JOIN politicas_stock p ON p.insumo_id=i.id AND p.ubicacion_id=u.id AND p.sucursal_id=e.sucursal_id
 GROUP BY u.nombre,um.codigo ORDER BY u.nombre`)).rows;
 if(summary.length!==3||summary.some(r=>r.insumos!==12||r.normal!==8||r.bajo!==4||r.sin_stock!==0))throw Error('Distribución de stock inesperada.');
 const {rows:[reconcile]}=await client.query(`SELECT count(*)::int AS inconsistencias FROM existencias e WHERE e.cantidad<>(SELECT coalesce(sum(m.cantidad_delta),0) FROM movimientos_inventario m WHERE m.existencia_id=e.id) OR e.version<>2`);
 if(reconcile.inconsistencias!==0)throw Error('No concilian saldos y movimientos.');
 const low=(await client.query('SELECT count(*)::int AS n FROM v_stock_bajo')).rows[0].n;
 if(low!==12)throw Error('Alertas de stock bajo inesperadas.');
 await client.query('COMMIT');transaction=false;
 console.log(JSON.stringify({base:identity.base,usuario:identity.usuario,semilla:marker,resumen:summary,recepciones:3,lotes:36,movimientos:36,stock_bajo:low,saldos_conciliados:true}));
}catch(error){if(transaction)await client.query('ROLLBACK').catch(()=>{});console.error('Carga cancelada:',error.code||error.message);process.exitCode=1;}finally{await client.end()}
