/* Este archivo reúne el acceso de usuarios, las sesiones y los permisos. */
import { pool } from '../config/database.js';

export async function findUsers(identifier) {
  return (await pool.query(`SELECT u.id,u.empresa_id,u.hash_contrasena FROM usuarios u
    JOIN empresas e ON e.id=u.empresa_id AND e.activa
    WHERE u.activo AND (lower(u.nombre_usuario)=lower($1) OR lower(u.correo)=lower($1)) LIMIT 2`, [identifier])).rows;
}
// Un usuario puede acumular permisos de varios roles activos en la misma sucursal.
export async function memberships(userId, companyId, client = pool) {
  return (await client.query(`SELECT s.id,s.nombre,s.zona_horaria,e.nombre AS empresa,e.moneda,
      array_agg(DISTINCT r.nombre ORDER BY r.nombre) AS roles,
      coalesce(array_agg(DISTINCT p.codigo) FILTER (WHERE p.codigo IS NOT NULL),'{}') AS permisos
    FROM usuarios_sucursales_roles a
    JOIN usuarios u ON u.id=a.usuario_id AND u.empresa_id=a.empresa_id AND u.activo
    JOIN empresas e ON e.id=a.empresa_id AND e.activa
    JOIN sucursales s ON s.id=a.sucursal_id AND s.empresa_id=a.empresa_id AND s.activa
    JOIN roles r ON r.id=a.rol_id AND r.empresa_id=a.empresa_id AND r.activo
    LEFT JOIN roles_permisos rp ON rp.rol_id=r.id AND rp.empresa_id=a.empresa_id
    LEFT JOIN permisos p ON p.id=rp.permiso_id AND p.empresa_id=a.empresa_id
    WHERE a.usuario_id=$1 AND a.empresa_id=$2 AND a.activo
    GROUP BY s.id,e.id ORDER BY s.nombre,s.id`, [userId,companyId])).rows;
}
/* Busca los datos que corresponden a sesión. */
export async function findSession(hash) {
  return (await pool.query(`SELECT se.id,se.empresa_id,se.sucursal_id,se.usuario_id,se.expira_en,
      u.nombre_usuario,u.nombre_completo
    FROM sesiones_usuario se JOIN usuarios u ON u.id=se.usuario_id AND u.empresa_id=se.empresa_id AND u.activo
    WHERE se.hash_token=$1 AND se.revocada_en IS NULL AND se.expira_en>clock_timestamp()`,[hash])).rows[0];
}
/* Crea los datos que corresponden a sesión. */
export async function createSession(user,branch,hash,hours,ip,device) {
  const client=await pool.connect();
  try {
    /* Inicia una transacción para que los cambios de esta operación se guarden juntos. */
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo','Inicio de sesión',true),set_config('app.ip',$2,true)",[user.id,ip]);
    const active=await memberships(user.id,user.empresa_id,client);
    if(!active.some(b=>b.id===branch.id && b.permisos.includes('dashboard.ver'))) { await client.query('ROLLBACK'); return null; }
    const row=(await client.query(`INSERT INTO sesiones_usuario(empresa_id,sucursal_id,usuario_id,hash_token,expira_en,ip,dispositivo)
      VALUES($1,$2,$3,$4,clock_timestamp()+make_interval(hours=>$5),$6,$7) RETURNING id`,
      [user.empresa_id,branch.id,user.id,hash,hours,ip,device])).rows[0];
    /* Confirma la transacción después de completar las comprobaciones y escrituras. */
    await client.query('COMMIT');return row;
  } catch (error) {
    await client.query('ROLLBACK');
    // El retiro concurrente de la 038 usa la misma respuesta que un cambio de acceso detectado antes del INSERT.
    if (error?.code === 'P0039') {
      return null;
    }
    throw error;
  } finally {
    client.release();
  }
}
/* Prepara los datos de sesión que usa esta operación. */
export async function revokeSession(session) {
  const client=await pool.connect();
  try {
    /* Inicia una transacción para que los cambios de esta operación se guarden juntos. */
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.sesion_id',$2,true),set_config('app.motivo','Cierre de sesión',true)",[session.usuario_id,session.id]);
    await client.query('UPDATE sesiones_usuario SET revocada_en=clock_timestamp() WHERE id=$1 AND empresa_id=$2 AND revocada_en IS NULL',[session.id,session.empresa_id]);
    /* Confirma la transacción después de completar las comprobaciones y escrituras. */
    await client.query('COMMIT');
  }catch(error){/* Revierte los cambios pendientes cuando la operación falla. */ await client.query('ROLLBACK');throw error;}finally{client.release();}
}
