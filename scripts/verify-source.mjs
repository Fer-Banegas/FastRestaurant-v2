// Verificación sintáctica sin ejecutar código del backend ni abrir conexiones.
import {readdir} from 'node:fs/promises';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
async function check(dir){for(const entry of await readdir(dir,{withFileTypes:true})){const path=new URL(entry.name+(entry.isDirectory()?'/':''),dir);if(entry.isDirectory())await check(path);else if(entry.name.endsWith('.js')){const result=spawnSync(process.execPath,['--check',fileURLToPath(path)],{stdio:'inherit'});if(result.status!==0)process.exitCode=1}}}
await check(new URL('../backend/src/',import.meta.url));
