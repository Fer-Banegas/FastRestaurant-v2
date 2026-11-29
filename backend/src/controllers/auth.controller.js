/* Este archivo reúne el acceso de usuarios, las sesiones y los permisos. */
import * as auth from '../services/auth.service.js';
import { cookieName } from '../middleware/auth.js';
/* Prepara los datos de opciones que usa esta operación. */
const cookieOptions=()=>({httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/'});
/* Verifica la contraseña y la sucursal, y crea una sesión para el usuario. */
export async function login(req,res){
  const {identifier,password,branchId}=req.body ?? {};
  if(typeof identifier!=='string'||!identifier.trim()||identifier.length>254||typeof password!=='string'||!password||password.length>256||
     (branchId!==undefined && (typeof branchId!=='string'||!/^[0-9a-f-]{36}$/i.test(branchId))))return res.status(400).json({message:'Revisa el usuario y la contraseña.'});
  const result=await auth.login(identifier.trim(),password,branchId,req.ip,req.get('user-agent')?.slice(0,300) ?? null);
  if(result.status!==200)return res.status(result.status).json({message:result.message,...(result.branches?{branches:result.branches}:{})});
  res.cookie(cookieName,result.token,{...cookieOptions(),maxAge:auth.sessionHours()*3600000});
  res.json({message:'Sesión iniciada.'});
}
export function me(req,res){res.json(auth.publicSession(req.session));}
/* Revoca la sesión para que su credencial deje de dar acceso. */
export async function logout(req,res){
  await auth.logout(req.session);
  res.clearCookie(cookieName,cookieOptions());res.status(204).end();
}
