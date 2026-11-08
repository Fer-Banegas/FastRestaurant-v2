// Solo valida el registro de instalación. No cambia red, servicios ni base de datos.
import {readFile} from 'node:fs/promises';import {isIP} from 'node:net';
const path=process.argv[2];if(!path){console.error('Uso: node ops/preflight.mjs <archivo-de-instalacion.json>');process.exit(1)}
try{
 const c=JSON.parse(await readFile(path,'utf8'));const errors=[];
 if(c.version!==1||typeof c.site!=='string'||!c.site.trim())errors.push('Falta identificación de la instalación.');
 if(!['macos','windows','linux'].includes(c.serverOS))errors.push('Falta definir y probar el sistema operativo.');
 if(!isIP(c.lan?.reservedAddress||'')||c.lan?.dhcpReservationConfirmed!==true)errors.push('Falta confirmar la reserva DHCP del servidor en el router.');
 try{const u=new URL(c.lan.url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||!u.hostname||u.pathname!=='/')throw Error()}catch{errors.push('Falta URL LAN válida, sin credenciales y sin rutas adicionales.');}
 if(c.remote?.enabled)errors.push('Acceso remoto pendiente de instalar y verificar con MFA, VPN y HTTPS; no habilitado por este validador.');
 if(c.updates?.enabled)errors.push('Despliegue automático pendiente de supervisor, respaldo, restauración y pruebas del destino; no habilitado por este validador.');
 if(errors.length){for(const error of errors)console.error(error);process.exitCode=1}else console.log('Registro LAN completo. Pendiente validación física. Soporte remoto y despliegue permanecen deshabilitados.');
}catch{console.error('No se pudo leer un registro de instalación válido.');process.exitCode=1}
