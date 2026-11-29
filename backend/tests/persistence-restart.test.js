/* Este archivo reúne las pruebas de persistence restart. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {promisify} from 'node:util';
const exec=promisify(execFile);
const root=new URL('../../',import.meta.url);
const audit=async()=>JSON.parse((await exec(process.execPath,['backend/scripts/audit-persistence.mjs'],{cwd:root,maxBuffer:2*1024*1024})).stdout);
async function freePort(){const server=net.createServer();server.listen(0,'127.0.0.1');await once(server,'listening');const {port}=server.address();await new Promise(resolve=>server.close(resolve));return port;}
async function start(){
 const port=await freePort();
 const child=spawn(process.execPath,['backend/src/server.js'],{cwd:root,env:{...process.env,HOST:'127.0.0.1',PORT:String(port)},stdio:['ignore','pipe','pipe']});
 try{
  await new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(Error('El backend de verificación no inició.')),10000);
   child.once('error',e=>{clearTimeout(timeout);reject(e)});
   child.once('exit',()=>{clearTimeout(timeout);reject(Error('El backend terminó antes de escuchar.'))});
   child.stdout.on('data',chunk=>{if(String(chunk).includes('Backend escuchando')){clearTimeout(timeout);resolve()}});
  });
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/menu`)).status,401);
  return child;
 }catch(e){child.kill('SIGKILL');throw e}
}
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Ingresos confirmados conservan huella tras reinicios y terminación abrupta de procesos backend aislados',async()=>{
 const before=await audit();assert.equal(before.identity.db,'fastrestaurant_v2_test');
 for(const signal of ['SIGTERM','SIGKILL','SIGTERM']){
  const child=await start();const ended=once(child,'exit');child.kill(signal);await ended;
  const after=await audit();assert.deepEqual(after.summary,before.summary);
  assert.deepEqual(after.reconciliation,[]);assert.deepEqual(after.orphanReceiptDetails,[]);
 }
});
