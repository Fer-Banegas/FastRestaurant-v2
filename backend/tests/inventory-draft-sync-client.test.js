/* Este archivo reúne las pruebas de inventario borrador sync cliente. */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=(await readFile(new URL('../../frontend/app/composables/useReceiptDraftSync.js',import.meta.url),'utf8')).replace('export function','function');
/* Prepara los datos de cliente que usa esta operación. */
function client(api,initial=null,onEnded=()=>{}){
 let data=initial;const unmount=[];
 const context=vm.createContext({ref:value=>({value}),computed:fn=>({get value(){return fn()}}),onMounted:()=>{},window:{removeEventListener(){}},document:{removeEventListener(){}},toValue:v=>typeof v==='function'?v():v,onBeforeUnmount:fn=>unmount.push(fn),setTimeout,clearTimeout,$fetch:api,encodeURIComponent});
 vm.runInContext(source,context);
 const sync=context.useReceiptDraftSync({onEnded,location:()=> 'location',owner:()=> 'account',getData:()=>data,restore:d=>{data=d.data},hasLocal:()=>Boolean(data),clearLocal:()=>{data=null}});
 return {sync,get:()=>data,set:value=>{data=value;sync.change()},stop:()=>unmount.forEach(fn=>fn())};
}
function server(){
 let revision=null,data=null,requests=0;
 return {get requests(){return requests},api:async(_path,options)=>{
  if(options?.body){requests++;if(options.body.revision!==revision)throw Object.assign(Error('conflict'),{statusCode:409});revision=String(requests);data=options.body.data}
  return {revision,operation:'operation',draft:data?{data,updatedAt:1,expiresAt:Date.now()+2*60*60*1000}:null};
 }};
}
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Dos dispositivos recuperan la misma carga y no sobrescriben versiones nuevas',async()=>{
 const service=server(),a=client(service.api),b=client(service.api);
 try{
  await a.sync.load();a.set({rows:['one']});await a.sync.flush();
  await b.sync.load();assert.deepEqual(b.get(),{rows:['one']});
  assert.equal(service.requests,1); // Abrir no renueva el borrador.
  a.set({rows:['one','two']});await a.sync.flush();
  b.set({rows:['stale']});await assert.rejects(b.sync.flush());
  assert.equal(b.sync.conflict.value,true);assert.equal(b.sync.blocked.value,true);
  await b.sync.load();assert.deepEqual(b.get(),{rows:['one','two']});
  assert.equal(b.sync.conflict.value,false);
 }finally{a.stop();b.stop()}
});
test('Un borrador finalizado en el servidor no resucita desde una copia local',async()=>{
 const service=server(),a=client(service.api,{rows:['old']});
 try{
  await service.api('',{body:{revision:null,data:null}});
  await a.sync.load();assert.equal(a.get(),null);assert.equal(service.requests,1);
 }finally{a.stop()}
});
test('Una falla de conexión no informa guardado y permite reintentar la misma versión',async()=>{
 let fail=false;const service=server(),a=client((...args)=>{if(fail)throw Error('network');return service.api(...args)});
 try{
  await a.sync.load();a.set({rows:['one']});fail=true;await assert.rejects(a.sync.flush());
  assert.match(a.sync.message.value,/No se pudo guardar/);
  fail=false;await a.sync.flush();assert.equal(service.requests,1);
 }finally{a.stop()}
});

/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('La recuperación conserva identificadores y firmas de filas ya preparadas',async()=>{
 const component=await readFile(new URL('../../frontend/app/components/inventario/IngresoInventarioTabla.vue',import.meta.url),'utf8');
 const start=component.indexOf('function restoreSharedSupplier(supplier){');
 const end=component.indexOf('\nconst remoteDraft=',start);
 const template={id:1,productId:'',nombre:'',cantidad:'',ubicacion:'location',expanded:false,preparedSignature:'',newRegistered:false};
 const row={...template,id:3,productId:'product',nombre:'Harina',cantidad:'5'};
 const {expanded,preparedSignature,newRegistered,...signature}=row;
 row.preparedSignature=JSON.stringify(signature);
 const context=vm.createContext({dialog:{value:null},writingDraft:false,previouslyEnteredRows:new Set([99]),sharedSupplier:{enabled:false,name:''},sharedSupplierQuery:{value:''},fresh:()=>({...template}),rows:{value:[]},nextId:1,header:{},requestBody:null,snapshot:{value:null},errors:{value:{}},lastEdit:0,scheduleExpiry:()=>{},today:()=> '2026-11-22',horaLocal:()=> '12:00',nextTick:callback=>{callback();return Promise.resolve()}});
 vm.runInContext(component.slice(start,end),context);
 await context.applySharedDraft({data:{rows:[row],header:{fecha:'2026-11-22',hora:'12:00',documento:'',observaciones:''},sharedSupplier:{enabled:true,name:''}},updatedAt:1,expiresAt:Date.now()+2*60*60*1000});
 assert.equal(context.sharedSupplier.enabled,false);
 const restored=context.rows.value[0];
 assert.equal(restored.id,3);assert.equal(context.nextId,4);
 const {expanded:e,preparedSignature:p,newRegistered:n,...restoredSignature}=restored;
 assert.equal(restored.preparedSignature,JSON.stringify(restoredSignature));
 assert.equal(context.previouslyEnteredRows.size,0);
});

test('Las ediciones durante un guardado se envían después con la nueva versión',async()=>{
 const service=server();let release,entered;
 const started=new Promise(resolve=>{entered=resolve});
 const gate=new Promise(resolve=>{release=resolve});let first=true;
 const a=client(async(...args)=>{if(args[1]&&first){first=false;entered();await gate}return service.api(...args)});
 try{
  await a.sync.load();a.set({rows:['one']});const saving=a.sync.flush();await started;
  a.set({rows:['one','two']});release();await saving;
  assert.equal(service.requests,2);
  const result=await service.api('');assert.deepEqual(result.draft.data,{rows:['one','two']});
  assert.match(a.sync.message.value,/Borrador guardado/);
 }finally{a.stop()}
});


test('Una carga terminada se detecta antes de revisar y bloquea nuevos guardados',async()=>{
 const service=server();let complete=false,notices=0;
 const a=client(async(...args)=>({...await service.api(...args),completed:complete}),null,()=>notices++);
 try{
  await a.sync.load();a.set({rows:['one']});await a.sync.flush();
  assert.equal(await a.sync.checkCurrent(),true);
  complete=true;
  assert.equal(await a.sync.checkCurrent(),false);
  assert.equal(a.sync.ended.value,true);assert.equal(a.sync.blocked.value,true);assert.equal(notices,1);
  await assert.rejects(a.sync.flush());assert.equal(service.requests,1);
 }finally{a.stop()}
});
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('La restauración del proveedor deja habilitada la validación de revisión en tablet',async()=>{
 const component=await readFile(new URL('../../frontend/app/components/inventario/IngresoInventarioTabla.vue',import.meta.url),'utf8');
 const start=component.indexOf('function restoreSharedSupplier(supplier){'),end=component.indexOf('\nconst remoteDraft=',start);
 const context=vm.createContext({dialog:{value:null},writingDraft:false,previouslyEnteredRows:new Set(),sharedSupplier:{enabled:false,name:''},sharedSupplierQuery:{value:''},fresh:()=>({id:1,productId:'',nombre:'',cantidad:'',proveedor:'',preparedSignature:''}),rows:{value:[]},nextId:1,header:{},requestBody:null,snapshot:{value:null},errors:{value:{}},lastEdit:0,scheduleExpiry:()=>{},today:()=> '2026-11-22',horaLocal:()=> '12:00',nextTick:callback=>{callback();return Promise.resolve()},validateRows:()=>({}),supplierOptions:{value:[{nombre:'Proveedor QA'}]},minReceiptDate:{value:'2026-11-19'}});
 vm.runInContext(component.slice(start,end),context);
 await context.applySharedDraft({data:{rows:[{id:1,productId:'product',nombre:'Harina',cantidad:'5',proveedor:'Proveedor QA'}],header:{fecha:'2026-11-22',hora:'12:00',documento:'',observaciones:''},sharedSupplier:{enabled:true,name:'Proveedor QA'}},updatedAt:1,expiresAt:Date.now()+2*60*60*1000});
 const checkStart=component.indexOf('function erroresRevision('),checkEnd=component.indexOf('const reviewing=',checkStart);
 vm.runInContext(component.slice(checkStart,checkEnd),context);
 assert.equal(context.sharedSupplierQuery.value,'Proveedor QA');
 assert.equal(Object.keys(context.erroresRevision(context.rows.value,'2026-11-22')).length,0);
 context.sharedSupplierQuery.value='';
 assert.match(context.erroresRevision(context.rows.value,'2026-11-22').header,/proveedor/);
});

test('La sincronización de pedidos usa su API y el aviso específico de pedido finalizado',async()=>{
 const calls=[];let complete=false,notice=0,data={lines:[{id:1}]};
 const context=vm.createContext({ref:value=>({value}),computed:fn=>({get value(){return fn()}}),onMounted:()=>{},window:{removeEventListener(){}},document:{removeEventListener(){}},toValue:v=>typeof v==='function'?v():v,onBeforeUnmount:()=>{},setTimeout,clearTimeout,encodeURIComponent,$fetch:async(path,options)=>{calls.push({path,options});return {revision:'one',operation:'order-op',completed:complete,draft:{data,updatedAt:1,expiresAt:Date.now()+2*60*60*1000}}}});
 vm.runInContext(source,context);
 const sync=context.useReceiptDraftSync({endpoint:'/api/pedidos/borradores',subject:'pedido',location:()=> 'actual',owner:()=> 'account',getData:()=>data,restore:d=>{data=d.data},hasLocal:()=>false,clearLocal:()=>{},onEnded:()=>notice++});
 await sync.load();assert.equal(await sync.checkCurrent(),true);
 complete=true;assert.equal(await sync.checkCurrent(),false);
 assert.equal(notice,1);assert.match(sync.message.value,/Este pedido ya terminó/);
 assert.ok(calls.every(call=>call.path==='/api/pedidos/borradores/actual'));
 assert.equal(calls.at(-1).options.query.operation,'order-op');
});
