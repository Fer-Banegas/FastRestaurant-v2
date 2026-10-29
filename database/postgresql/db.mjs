import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const databases = ['fastrestaurant_v2_test', 'fastrestaurant_v2_dev'];
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { Client } = require('pg');
export const hash = value => createHash('sha256').update(value).digest('hex');

export async function connect(database) {
  if (!databases.includes(database)) throw new Error('Base de destino no autorizada.');
  process.loadEnvFile(new URL('../../backend/.env', import.meta.url));
  if (!databases.includes(process.env.DB_NAME) || process.env.DB_USER !== 'fastrestaurant_v2_app') {
    throw new Error('El entorno no corresponde a las bases y usuario autorizados.');
  }
  const client = new Client({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT), database,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD,
    connectionTimeoutMillis: 5000, application_name: 'fastrestaurant_v2_schema',
  });
  try {
    await client.connect();
    const { rows: [identity] } = await client.query(
      "SELECT current_database() AS base, current_user AS usuario, current_setting('server_version_num')::int AS version"
    );
    if (identity.base !== database || identity.usuario !== 'fastrestaurant_v2_app' || Math.floor(identity.version / 10000) !== 18) {
      throw new Error('Identidad o versión del destino incorrecta.');
    }
    await client.query("SET search_path=public,pg_catalog; SET lock_timeout='10s'; SET statement_timeout='90s'");
    return client;
  } catch (error) {
    await client.end();
    throw error;
  }
}

export async function inventory(client) {
  const { rows } = await client.query(`
    SELECT n.nspname AS esquema,c.relname AS nombre,c.relkind AS tipo
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname NOT IN ('pg_catalog','information_schema')
      AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp%'
      AND c.relkind IN ('r','p','v','m','S','f') ORDER BY 1,2`);
  return rows;
}

export async function catalog(client) {
  const queries = {
    tablas: `SELECT c.relname,c.relkind,c.relrowsecurity,c.relforcerowsecurity,pg_get_userbyid(c.relowner) AS propietario,c.relacl::text AS permisos
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S') ORDER BY 1`,
    columnas: `SELECT c.relname,a.attname,a.attnum,format_type(a.atttypid,a.atttypmod) AS tipo,a.attnotnull,a.attidentity,a.attgenerated,pg_get_expr(d.adbin,d.adrelid) AS defecto
      FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
      WHERE n.nspname='public' AND a.attnum>0 AND NOT a.attisdropped AND c.relkind IN ('r','p','v','m') ORDER BY c.relname,a.attnum`,
    restricciones: `SELECT c.relname,k.conname,k.contype,k.condeferrable,k.condeferred,k.convalidated,pg_get_constraintdef(k.oid,true) AS definicion
      FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' ORDER BY c.relname,k.conname`,
    indices: `SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname`,
    funciones: `SELECT p.proname,pg_get_function_identity_arguments(p.oid) AS argumentos,pg_get_functiondef(p.oid) AS definicion,pg_get_userbyid(p.proowner) AS propietario,p.proacl::text AS permisos
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' ORDER BY 1,2`,
    triggers: `SELECT c.relname,t.tgname,pg_get_triggerdef(t.oid,true) AS definicion,t.tgenabled FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT t.tgisinternal ORDER BY 1,2`,
    vistas: `SELECT viewname,definition FROM pg_views WHERE schemaname='public' ORDER BY viewname`,
    esquema: `SELECT nspname,pg_get_userbyid(nspowner) AS propietario,nspacl::text AS permisos FROM pg_namespace WHERE nspname='public'`,
  };
  const result = {};
  // Single connection and transaction snapshot: dependent reads stay sequential.
  for (const [name, sql] of Object.entries(queries)) result[name] = (await client.query(sql)).rows;
  return result;
}

export function safeError(error) {
  // Do not log connection strings, env, SQL parameters or PostgreSQL detail fields.
  return `${error.code ? `[${error.code}] ` : ''}${error.message}`;
}
