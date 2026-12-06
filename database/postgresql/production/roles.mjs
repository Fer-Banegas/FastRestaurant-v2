import { pathToFileURL } from 'node:url';
import { clientFor, identity, requireEmpty, transaction } from './control.mjs';
import { database, migrator, owner } from './integrity.mjs';

export const app = 'fastrestaurant_v2_app';
export const backup = 'fastrestaurant_v2_backup';
export const auditor = 'fastrestaurant_v2_audit';
export const roles = [owner, migrator, app, backup, auditor];

export async function provisionRoles(client, profile) {
  if (profile.host !== '127.0.0.1' || profile.database !== database ||
      !Number.isInteger(profile.port) || profile.port < 1 || profile.port > 65535 ||
      !/^[1-9][0-9]{0,9}$/.test(profile.oid ?? '') || !profile.user || roles.includes(profile.user)) {
    throw new Error('Perfil de aprovisionamiento no autorizado.');
  }
  return transaction(client, async () => {
    const id = await identity(client);
    if (id.database !== database || id.address !== profile.host || id.port !== profile.port ||
        id.oid !== profile.oid || id.login !== profile.user || id.actor !== profile.user ||
        Math.floor(id.version / 10000) !== 18) throw new Error('Identidad de aprovisionamiento inesperada.');
    const {rows:[operator]} = await client.query('SELECT rolsuper FROM pg_roles WHERE rolname=current_user');
    if (!operator?.rolsuper) throw new Error('El aprovisionamiento inicial requiere un administrador del clúster.');
    await requireEmpty(client);
    const {rowCount} = await client.query('SELECT 1 FROM pg_roles WHERE rolname=ANY($1::text[])',[roles]);
    if (rowCount) throw new Error('Ya existen roles del producto en el clúster. No se modificaron.');
    await client.query(`
      CREATE ROLE ${owner} NOLOGIN;
      CREATE ROLE ${auditor} NOLOGIN;
      CREATE ROLE ${migrator} LOGIN NOINHERIT;
      CREATE ROLE ${app} LOGIN NOINHERIT;
      CREATE ROLE ${backup} LOGIN NOINHERIT;
      GRANT ${owner} TO ${migrator} WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
      GRANT ${auditor} TO ${owner} WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
      ALTER DATABASE ${database} OWNER TO ${owner};
      REVOKE ALL ON DATABASE ${database} FROM PUBLIC;
      GRANT CONNECT ON DATABASE ${database} TO ${migrator}, ${app}, ${backup};
      REVOKE ALL ON SCHEMA public FROM PUBLIC;
    `);
    return { database, roles };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3 || process.argv[2] !== '--approved-empty-production') {
      throw new Error('Se requiere --approved-empty-production y autorización explícita.');
    }
    const profile = { host:process.env.FR_SECURITY_HOST, port:Number(process.env.FR_SECURITY_PORT),
      database:process.env.FR_SECURITY_DATABASE, oid:process.env.FR_SECURITY_DATABASE_OID,
      user:process.env.FR_SECURITY_ADMIN, password:process.env.FR_SECURITY_PASSWORD };
    if (profile.host !== '127.0.0.1' || profile.database !== database || !profile.password ||
        !profile.user || roles.includes(profile.user) || !Number.isInteger(profile.port) ||
        profile.port < 1 || profile.port > 65535 || !/^[1-9][0-9]{0,9}$/.test(profile.oid ?? '')) {
      throw new Error('Perfil de aprovisionamiento no autorizado.');
    }
    const client = clientFor(profile);
    try {
      await client.connect();
      console.log(JSON.stringify(await provisionRoles(client,profile)));
    } finally { await client.end(); }
  } catch (error) {
    console.error(error.code ? 'Error de aprovisionamiento (' + String(error.code).replace(/[^A-Z0-9_]/gi,'') + ').' : error.message);
    process.exitCode = 1;
  }
}
