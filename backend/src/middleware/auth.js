/* Este archivo reúne el acceso de usuarios, las sesiones y los permisos. */
import { authenticate } from '../services/auth.service.js';
export const cookieName='fr_session';
/* Lee la credencial de sesión que el navegador envía en la cookie. */
export function readToken(req) {
  return req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1);
}
/* Identifica al usuario antes de permitir que la solicitud llegue a una ruta privada. */
export async function requireSession(req,res,next) {
  const session=await authenticate(readToken(req));
  if(!session)return res.status(401).json({message:'Tu sesión no está disponible o ha expirado. Inicia sesión nuevamente.'});
  req.session=session;next();
}
/* Comprueba el permiso efectivo de la sucursal ya identificada por requireSession. */
export const requirePermission=permission=>(req,res,next)=>{
  if(!req.session.branch.permisos.includes(permission))return res.status(403).json({message:'No tienes permiso para esta operación.'});
  next();
};
/* Complementa la sesión y los permisos para las escrituras iniciadas desde el navegador. */
export function requireBrowserIntent(req,res,next){
  if(req.get('X-FastRestaurant-Request')!=='1' || !req.is('application/json') || req.get('Sec-Fetch-Site')==='cross-site') {
    return res.status(403).json({message:'Solicitud no permitida.'});
  }
  next();
}
// Limitación por IP en un proceso, con almacenamiento acotado. No sustituye control distribuido.
const attempts=new Map();
/* Limita los intentos de entrada para reducir el abuso de la pantalla de acceso. */
export function limitLogin(req,res,next){
  const now=Date.now();
  for(const [key,value] of attempts)if(value.until<=now)attempts.delete(key);
  let entry=attempts.get(req.ip);
  if(!entry){
    if(attempts.size>=1000)return res.status(429).json({message:'Demasiados accesos. Intenta más tarde.'});
    entry={count:0,until:now+15*60*1000};attempts.set(req.ip,entry);
  }
  if(++entry.count>30){res.set('Retry-After',String(Math.ceil((entry.until-now)/1000)));return res.status(429).json({message:'Demasiados intentos. Intenta de nuevo en unos minutos.'});}
  next();
}
