import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {after,test} from 'node:test';
import {emptyOrderDetails,validateOrderDetails} from '../../frontend/app/data/orderFlowPreview.js';
import {prebillLines} from '../../shared/prebill.mjs';
import {kitchenTicketLines} from '../../shared/kitchen-esc-pos.mjs';

process.loadEnvFile(new URL('../.env',import.meta.url));
assert.equal(process.env.DB_NAME,'fastrestaurant_v2_test');
assert.equal(process.env.DB_USER,'fastrestaurant_v2_app');

const {pool}=await import('../src/config/database.js');
const {getOrderDraft,listOrderTables,saveOrderDraft}=await import('../src/repositories/order-draft.repository.js');
const {sendOrder}=await import('../src/repositories/order-kitchen.repository.js');
const {assertAccountAcceptsConsumption,countActiveAccounts,finishAccountService,getActiveAccount,listAccounts}=await import('../src/repositories/active-accounts.repository.js');
const {validateOrderDraft}=await import('../src/services/order-draft.validation.js');

after(()=>pool.end());

test('Pedidos distingue mesas con el mismo número por ubicación y bloquea la mesa seleccionada',async()=>{
 const client=await pool.connect();
 const rows=async(sql,params)=>(await client.query(sql,params)).rows;
 let inTransaction=false;
 try{
  assert.deepEqual((await rows('SELECT current_database() db,current_user usuario'))[0],{
   db:'fastrestaurant_v2_test',usuario:'fastrestaurant_v2_app',
  });
  await client.query('BEGIN');
  inTransaction=true;
  const [actor]=await rows(`SELECT u.id usuario_id,u.empresa_id,a.sucursal_id
   FROM usuarios u JOIN usuarios_sucursales_roles a ON (a.empresa_id,a.usuario_id)=(u.empresa_id,u.id)
   WHERE u.nombre_usuario='mesero.prueba' AND u.activo AND a.activo LIMIT 1`);
  assert.ok(actor,'Hace falta la cuenta autorizada mesero.prueba');
  const scope=[actor.empresa_id,actor.sucursal_id];
  const permisos=(await rows(`SELECT DISTINCT p.codigo
   FROM usuarios_sucursales_roles a JOIN roles r ON (r.empresa_id,r.id)=(a.empresa_id,a.rol_id) AND r.activo
   JOIN roles_permisos rp ON (rp.empresa_id,rp.rol_id)=(r.empresa_id,r.id)
   JOIN permisos p ON (p.empresa_id,p.id)=(rp.empresa_id,rp.permiso_id)
   WHERE (a.empresa_id,a.sucursal_id,a.usuario_id)=($1,$2,$3) AND a.activo`,[...scope,actor.usuario_id])).map(row=>row.codigo);
  assert.ok(permisos.includes('pedidos.enviar_cocina'));
  actor.branch={permisos};
  await client.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo','Prueba de mesas con reversión',true)",[actor.usuario_id]);
  const [peer]=await rows(`INSERT INTO usuarios(empresa_id,nombre_usuario,nombre_completo,hash_contrasena)
    VALUES($1,$2,'Mesero temporal para prueba','!sin-acceso-de-inicio-de-sesion-qa!') RETURNING id`,
   [scope[0],'qa-mesa-'+randomUUID()]);
  await client.query(`INSERT INTO usuarios_sucursales_roles(empresa_id,sucursal_id,usuario_id,rol_id)
    SELECT empresa_id,sucursal_id,$4,rol_id FROM usuarios_sucursales_roles
    WHERE (empresa_id,sucursal_id,usuario_id)=($1,$2,$3) AND activo`,[...scope,actor.usuario_id,peer.id]);
  const other={...actor,usuario_id:peer.id};

  // La captura anterior del mesero se restaura al revertir la prueba.
  const previous=await getOrderDraft(actor,null,client);
  if(previous.draft)await saveOrderDraft(actor,{revision:previous.revision,operation:previous.operation,data:null},client);
  const initial=await getOrderDraft(actor,null,client);
  const {tables:catalog}=await listOrderTables(other,client);
  const table=catalog.find(item=>item.status==='available' && item.locationName==='Bar' &&
   catalog.some(other=>other.number===item.number && other.locationName==='Piscina' && other.status==='available'));
  assert.ok(table,'Hace falta un número de mesa disponible tanto en Bar como en Piscina');
  const poolTable=catalog.find(item=>item.number===table.number && item.locationName==='Piscina');
  assert.equal(table.name,`Mesa ${table.number}`);
  assert.equal(poolTable.name,table.name);
  assert.notEqual(table.id,poolTable.id);
  const [category]=await rows('SELECT id FROM categorias_menu WHERE empresa_id=$1 AND activa LIMIT 1',[scope[0]]);
  assert.ok(category,'Hace falta una categoría del menú en test');
  const [product]=await rows(`INSERT INTO productos_menu(empresa_id,categoria_id,codigo,nombre)
    VALUES($1,$2,$3,'Producto temporal para prueba de mesas') RETURNING id,nombre AS name`,
   [scope[0],category.id,'QA-'+randomUUID()]);
  product.price=100;
  await client.query(`INSERT INTO productos_sucursales(empresa_id,sucursal_id,producto_id,precio,modalidad,impuesto_incluido,configuracion_impuestos)
    VALUES($1,$2,$3,$4,'sin_control',true,'[{"codigo":"ISV","tasa":15}]')`,[...scope,product.id,product.price/100]);
  const details=emptyOrderDetails();
  details.local.tableId=table.id;
  const data={
   channel:'local',step:3,details,
   lines:[{id:1,productId:product.id,quantity:1,optionIds:[],notes:'',basePrice:product.price,unitPrice:product.price}],
   products:[{...product,category:'bebidas',options:[],ingredients:[]}],
  };
  const command=(draft={})=>validateOrderDraft({
   revision:draft.revision??null,operation:draft.operation??null,data,
  });
  const assertBlocked=async(hasOrder)=>{
   const {tables}=await listOrderTables(other,client);
   assert.equal(tables.find(item=>item.id===poolTable.id)?.status,'available');
   const blocked=tables.find(item=>item.id===table.id);
   assert.equal(blocked?.status,'occupied');
   assert.equal(blocked.apartada,!hasOrder);
   assert.equal(blocked.hasOrder,hasOrder);
   const selectable=tables.filter(item=>item.status==='available');
   assert.ok(validateOrderDetails('local',details,'America/Tegucigalpa',selectable).tableId);
   await assert.rejects(saveOrderDraft(other,command(),client),error=>error.status===422 && /mesa ya no está disponible/.test(error.message));
  };

  const draft=await saveOrderDraft(actor,command(initial),client);
  assert.equal((await listOrderTables(actor,client)).tables.find(item=>item.id===table.id)?.status,'available');
  await assertBlocked(false);

  const beforeOrderCount=(await countActiveAccounts(actor,client)).count;
  const order=await sendOrder(actor,{operation:draft.operation,revision:draft.revision,selection:randomUUID()},client);
  assert.equal(order.real,true);
  assert.equal((await listOrderTables(actor,client)).tables.find(item=>item.id===table.id).accountId,order.accountId);
  const peerTable=(await listOrderTables(other,client)).tables.find(item=>item.id===table.id);
  assert.equal(peerTable.accountId,permisos.includes('pedidos.ver_sucursal') ? order.accountId : null);

  assert.equal((await countActiveAccounts(actor,client)).count,beforeOrderCount+1);
  assert.equal((await getOrderDraft(actor,draft.operation,client)).completed,true);
  assert.ok((await listOrderTables(other,client)).tables.find(item=>item.id===table.id)?.openedAt);
  await assertBlocked(true);

  const storedTable=async operation=>(await rows(`
   SELECT m.numero::int AS id,m.numero_area AS number,a.nombre AS "locationName"
   FROM pedidos p
   JOIN sesiones_mesa_mesas mm ON (mm.empresa_id,mm.sucursal_id,mm.sesion_mesa_id)=(p.empresa_id,p.sucursal_id,p.sesion_mesa_id)
   JOIN mesas m ON (m.empresa_id,m.sucursal_id,m.id)=(mm.empresa_id,mm.sucursal_id,mm.mesa_id)
   JOIN areas_mesas a ON (a.empresa_id,a.sucursal_id,a.id)=(m.empresa_id,m.sucursal_id,m.area_id)
   WHERE (p.empresa_id,p.sucursal_id,p.clave_operacion)=($1,$2,$3) AND mm.hasta IS NULL
  `,[...scope,operation]))[0];
  assert.deepEqual(await storedTable(draft.operation),{id:table.id,number:table.number,locationName:'Bar'});
  const account=await getActiveAccount(actor,order.accountId,client);
  assert.equal(account.numero_mesa,String(table.number));
  assert.equal(account.ubicacion_mesa,'Bar');
  assert.equal(account.items[0].tasa_isv,15);
  assert.equal(account.items[0].importe_isv,'0.13');
  assert.equal(account.items[0].subtotal_sin_isv,'0.87');
  const bill=prebillLines(account);
  assert.ok(bill.some(line=>/^ISV\(15%\) +L 0\.13$/.test(line)));
  assert.ok(bill.some(line=>/^SUBTOTAL +L 0\.87$/.test(line)));
  assert.ok(bill.some(line=>/^TOTAL A PAGAR +L 1\.00$/.test(line)));
  assert.ok(bill.every(line=>line.length<=36));
  await client.query(`UPDATE productos_sucursales SET configuracion_impuestos='[{"codigo":"ISV","tasa":18}]'
    WHERE empresa_id=$1 AND sucursal_id=$2 AND producto_id=$3`,[...scope,product.id]);
  assert.deepEqual(prebillLines(await getActiveAccount(actor,order.accountId,client)),bill);

  assert.ok(prebillLines(account).some(line=>line.normalize('NFD').replace(/\p{Diacritic}/gu,'')==='Ubicacion: Bar'));
  const [snapshot]=await rows("SELECT resultado->'impresion' AS ticket FROM borradores_pedido WHERE operacion=$1",[draft.operation]);
  const lines=kitchenTicketLines(snapshot.ticket);
  // El formato de impresora puede normalizar tildes.
  assert.ok(lines.includes(`Mesa: ${table.number}`));
  assert.ok(lines.some(line=>line.normalize('NFD').replace(/\p{Diacritic}/gu,'')==='Ubicacion: Bar'));

  const printConfig=process.env.FASTRESTAURANT_PRINT_AGENTS;
  try {
   const finish=()=>finishAccountService(actor,account.id,{revision:account.revision},client);
   process.env.FASTRESTAURANT_PRINT_AGENTS='[]';
   assert.deepEqual(await finish(),{servicio_terminado:true,queued:false});
   assert.equal((await countActiveAccounts(actor,client)).count,beforeOrderCount);
   assert.equal((await listOrderTables(other,client)).tables.find(item=>item.id===table.id)?.status,'available');
   const payable=(await listAccounts(actor,true,client)).find(item=>item.id===account.id);
   assert.equal(payable.ubicacion_mesa,'Bar');
   assert.equal(payable.numero_mesa,String(table.number));
   assert.equal(payable.total,account.total);
   await assert.rejects(assertAccountAcceptsConsumption(client,actor,account.id),{status:409});

   process.env.FASTRESTAURANT_PRINT_AGENTS=JSON.stringify([{
    company:actor.empresa_id,branch:actor.sucursal_id,destination:'prebill',sha256:'0'.repeat(64),
   }]);
   assert.deepEqual(await finish(),{servicio_terminado:true,queued:true});
   assert.deepEqual(await finish(),{servicio_terminado:true,queued:true});
   const [copies]=await rows(`SELECT count(*)::int AS count FROM cola_comandas_lan
    WHERE empresa_id=$1 AND sucursal_id=$2 AND pedido_cuenta_id=$3 AND destino='prebill'`,[...scope,account.id]);
   assert.equal(copies.count,1);
  } finally {
   if(printConfig===undefined)delete process.env.FASTRESTAURANT_PRINT_AGENTS;
   else process.env.FASTRESTAURANT_PRINT_AGENTS=printConfig;
  }

  details.local.tableId=poolTable.id;
  const afterBar=await getOrderDraft(actor,null,client);
  const poolDraft=await saveOrderDraft(actor,command({revision:afterBar.revision}),client);
  const poolOrder=await sendOrder(actor,{operation:poolDraft.operation,revision:poolDraft.revision,selection:randomUUID()},client);
  assert.equal(poolOrder.real,true);
  const poolAccount=await getActiveAccount(actor,poolOrder.accountId,client);
  assert.equal(poolAccount.items[0].tasa_isv,18);
  assert.equal(poolAccount.items[0].importe_isv,'0.15');
  assert.equal(poolAccount.items[0].subtotal_sin_isv,'0.85');

  assert.deepEqual(await storedTable(poolDraft.operation),{id:poolTable.id,number:table.number,locationName:'Piscina'});

  details.local.tableId=table.id;
  const afterPool=await getOrderDraft(actor,null,client);
  const reusedDraft=await saveOrderDraft(actor,command({revision:afterPool.revision}),client);
  const reusedOrder=await sendOrder(actor,{operation:reusedDraft.operation,revision:reusedDraft.revision,selection:randomUUID()},client);
  assert.notEqual(reusedOrder.accountId,account.id);
  const original=await getActiveAccount(actor,account.id,client);
  assert.equal(original.sesion,account.sesion);
  assert.equal(original.servicio_terminado,true);
  assert.notEqual((await getActiveAccount(actor,reusedOrder.accountId,client)).sesion,original.sesion);

 }finally{
  if(inTransaction)await client.query('ROLLBACK');
  client.release();
 }
});
