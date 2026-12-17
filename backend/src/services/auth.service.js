/* Este archivo reúne el acceso de usuarios, las sesiones y los permisos. */
import { randomBytes, createHash } from 'node:crypto';
import { hashPassword, verifyPassword } from '../security/password.js';
import * as repository from '../repositories/auth.repository.js';
/* Calcula el hash de la credencial para poder reconocer la sesión sin guardar el valor original. */
export const tokenHash = token => createHash('sha256').update(token).digest('hex');
/* Lee la duración de la sesión y aplica los valores admitidos. */
export const sessionHours = () => {
  const value=Number(process.env.SESSION_HOURS ?? 8);
  if(!Number.isInteger(value)||value<1||value>24) throw new Error('SESSION_HOURS debe ser un entero entre 1 y 24.');
  return value;
};
// Trabajo equivalente para identificadores inexistentes; nunca es una contraseña de acceso.
const dummyHash = hashPassword(randomBytes(32).toString('hex'));
let verifying=0;
/* Verifica la contraseña y la sucursal, y crea una sesión para el usuario. */
export async function login(identifier,password,branchId,ip,device) {
  if(verifying>=2) return {status:429,message:'Hay varios accesos en curso. Intenta nuevamente en unos segundos.'};
  verifying++;
  try {
    const users=await repository.findUsers(identifier);
    const user=users.length===1?users[0]:null;
    const valid=await verifyPassword(password,user?.hash_contrasena ?? await dummyHash);
    if(!user||!valid)return {status:401,message:'Usuario o contraseña incorrectos.'};
    const branches=(await repository.memberships(user.id,user.empresa_id)).filter(b=>b.permisos.includes('dashboard.ver'));
    if(!branches.length)return {status:403,message:'Tu usuario no tiene acceso a una sucursal activa.'};
    if(branches.length>1 && !branchId)return {status:409,message:'Selecciona la sucursal para continuar.',branches:branches.map(b=>({id:b.id,nombre:b.nombre}))};
    const branch=branches.find(b=>b.id===branchId) ?? (!branchId && branches.length===1?branches[0]:null);
    if(!branch)return {status:403,message:'No tienes acceso a esta sucursal.'};
    const token=randomBytes(32).toString('hex');
    if(!await repository.createSession(user,branch,tokenHash(token),sessionHours(),ip,device))return {status:403,message:'Tu acceso ha cambiado. Intenta nuevamente.'};
    return {status:200,token};
  }finally{verifying--;}
}
/* Cada solicitud autenticada vuelve a consultar los permisos de la sucursal de la sesión. */
export async function authenticate(token) {
  if(!/^[0-9a-f]{64}$/.test(token||''))return null;
  const session=await repository.findSession(tokenHash(token));
  if(!session)return null;
  const branches=await repository.memberships(session.usuario_id,session.empresa_id);
  const branch=branches.find(b=>b.id===session.sucursal_id);
  if(!branch)return null;
  return {...session,branch};
}
/* Prepara los datos de sesión que puede recibir la interfaz. */
export function publicSession(session) {
  return {usuario:{nombre:session.nombre_completo,identificador:session.nombre_usuario,roles:session.branch.roles},
    sucursal:{nombre:session.branch.nombre,zonaHoraria:session.branch.zona_horaria},empresa:session.branch.empresa,
    moneda:session.branch.moneda,permisos:session.branch.permisos,expiraEn:session.expira_en};
}
/* Revoca la sesión para que su credencial deje de dar acceso. */
export const logout = repository.revokeSession;
