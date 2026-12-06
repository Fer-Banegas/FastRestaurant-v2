import { migrator, owner, sha256 } from './integrity.mjs';

const app = 'fastrestaurant_v2_app';
const backup = 'fastrestaurant_v2_backup';
const audit = 'fastrestaurant_v2_audit';
const managed = [app, backup, audit, owner, migrator];
export const securityMigration = '035_seguridad_productiva.sql';

export async function securitySnapshot(client) {
  const {rows:attributes} = await client.query(`SELECT rolname,rolcanlogin,rolinherit,rolsuper,rolcreaterole,
    rolcreatedb,rolreplication,rolbypassrls,rolconnlimit,rolvaliduntil
    FROM pg_roles WHERE rolname=ANY($1::text[]) ORDER BY rolname`, [managed]);
  const {rows:memberships} = await client.query(`SELECT r.rolname AS role,m.rolname AS member,
    a.admin_option,a.inherit_option,a.set_option,pg_get_userbyid(a.grantor) AS grantor
    FROM pg_auth_members a JOIN pg_roles r ON r.oid=a.roleid JOIN pg_roles m ON m.oid=a.member
    WHERE r.rolname=ANY($1::text[]) OR m.rolname=ANY($1::text[]) ORDER BY 1,2,6`, [managed]);
  const {rows:[db]} = await client.query(`SELECT pg_get_userbyid(datdba) AS owner,datacl::text AS acl,
    EXISTS(SELECT 1 FROM aclexplode(coalesce(datacl,acldefault('d',datdba))) a WHERE a.grantee=0) AS public_access
    FROM pg_database WHERE datname=current_database()`);
  const {rows:acl} = await client.query(`
    SELECT 'schema' AS kind,nspname AS name,coalesce(nspacl,acldefault('n',nspowner))::text AS acl,
      pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname='public'
    UNION ALL SELECT 'class',relname,coalesce(relacl,acldefault(CASE WHEN relkind='S' THEN 's' ELSE 'r' END::"char",relowner))::text,pg_get_userbyid(relowner)
      FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p','v','m','S','f')
    UNION ALL SELECT 'column',c.relname||'.'||a.attname,a.attacl::text,NULL
      FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
      WHERE c.relnamespace='public'::regnamespace AND a.attacl IS NOT NULL AND NOT a.attisdropped
    UNION ALL SELECT 'routine',p.oid::regprocedure::text,coalesce(p.proacl,acldefault('f',p.proowner))::text,pg_get_userbyid(p.proowner)
      FROM pg_proc p WHERE p.pronamespace='public'::regnamespace
    UNION ALL SELECT 'default',pg_get_userbyid(defaclrole)||'.'||coalesce(nspname,'')||'.'||defaclobjtype::text,
      defaclacl::text,pg_get_userbyid(defaclrole)
      FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace
      WHERE pg_get_userbyid(defaclrole)=ANY($1::text[]) ORDER BY 1,2`, [managed]);
  const {rows:[access]} = await client.query(`SELECT
    has_database_privilege($1,current_database(),'CREATE,TEMP') OR
    has_database_privilege($2,current_database(),'CREATE,TEMP') OR
    has_database_privilege($3,current_database(),'CREATE,TEMP') AS create_database_objects,
    has_table_privilege($3,'public.auditoria_eventos','UPDATE,DELETE,TRUNCATE,TRIGGER')
    OR has_any_column_privilege($3,'public.auditoria_eventos','UPDATE') AS audit_mutation,
    EXISTS(SELECT 1 FROM pg_class c WHERE c.relnamespace='public'::regnamespace
      AND c.relkind IN ('r','p','v','m','f') AND has_table_privilege($1,c.oid,'TRIGGER')) AS app_trigger,
    EXISTS(SELECT 1 FROM pg_namespace n WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
      AND (has_schema_privilege($1,n.oid,'CREATE') OR has_schema_privilege($2,n.oid,'CREATE')
        OR has_schema_privilege($3,n.oid,'CREATE'))) AS create_schema,
    has_function_privilege($1,'public.auditar_cambio()','EXECUTE')
      OR has_function_privilege($2,'public.auditar_cambio()','EXECUTE') AS audit_execute,
    EXISTS(SELECT 1 FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p','v','m','f')
      AND has_table_privilege($2,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER'))
    OR EXISTS(SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
      WHERE c.relnamespace='public'::regnamespace AND a.attnum>0 AND NOT a.attisdropped
        AND has_column_privilege($2,c.oid,a.attnum,'INSERT,UPDATE,REFERENCES')) AS backup_write,
    EXISTS(SELECT 1 FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p','m','S')
      AND CASE WHEN c.relkind='S' THEN NOT has_sequence_privilege($2,c.oid,'SELECT')
       OR has_sequence_privilege($2,c.oid,'USAGE,UPDATE') ELSE NOT has_table_privilege($2,c.oid,'SELECT')
       OR c.relrowsecurity END) AS incomplete_backup,
    EXISTS(SELECT 1 FROM pg_class c WHERE c.relnamespace='public'::regnamespace
       AND c.relname IN ('auditoria_eventos','schema_migrations','schema_baseline','movimientos_inventario')
       AND (has_table_privilege($1,c.oid,'UPDATE,DELETE,TRUNCATE,TRIGGER') OR
         (c.relname <> 'movimientos_inventario' AND has_table_privilege($1,c.oid,'INSERT'))))
    OR EXISTS(SELECT 1 FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
       WHERE c.relnamespace='public'::regnamespace AND a.attnum>0 AND NOT a.attisdropped
         AND c.relname IN ('auditoria_eventos','schema_migrations','schema_baseline','movimientos_inventario')
         AND (has_column_privilege($1,c.oid,a.attnum,'UPDATE') OR
          (c.relname <> 'movimientos_inventario' AND has_column_privilege($1,c.oid,a.attnum,'INSERT')))) AS protected_write,
    EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
      WHERE c.relnamespace='public'::regnamespace AND NOT t.tgisinternal AND t.tgenabled NOT IN ('O','A')) AS disabled_trigger,
    NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid='public.auditar_cambio()'::regprocedure
      AND p.prosecdef AND p.proconfig=ARRAY['search_path=pg_catalog, pg_temp']) AS audit_context`,
  [app,backup,audit]);
  const expected = [[owner,migrator],[audit,owner]];
  const {rows:[publicGrants]} = await client.query(
    'SELECT EXISTS(SELECT 1 FROM unnest($1::text[]) AS x, LATERAL aclexplode(x::aclitem[]) a WHERE a.grantee=0) AS present',
    [acl.filter(row=>row.acl).map(row=>row.acl)]);
  if (db.owner !== owner || db.public_access || publicGrants.present || Object.values(access).some(Boolean) ||
      acl.some(row => ['class','routine'].includes(row.kind) && row.owner !==
        (row.kind === 'routine' && row.name === 'auditar_cambio()' ? audit : owner)) ||
      attributes.length !== managed.length ||
      attributes.some(r => r.rolsuper || r.rolcreaterole || r.rolcreatedb || r.rolreplication || r.rolbypassrls ||
        r.rolcanlogin !== ![owner,audit].includes(r.rolname)) ||
      memberships.length !== expected.length || expected.some(([role,member]) =>
        !memberships.some(r => r.role === role && r.member === member && !r.admin_option && !r.inherit_option && r.set_option))) {
    throw new Error('Política de seguridad productiva incumplida.');
  }

  const {rows:settings} = await client.query(`SELECT coalesce(r.rolname,'') AS role,s.setdatabase=0 AS global,s.setconfig
    FROM pg_db_role_setting s LEFT JOIN pg_roles r ON r.oid=s.setrole
    WHERE (r.rolname=ANY($1::text[]) OR s.setrole=0)
      AND (s.setdatabase=0 OR s.setdatabase=(SELECT oid FROM pg_database WHERE datname=current_database()))
    ORDER BY 1,2`,[managed]);
  const ownershipSha256 = sha256(JSON.stringify({ database:db.owner, objects:acl.map(({kind,name,owner:actor})=>[kind,name,actor]) }));
  const privilegesSha256 = sha256(JSON.stringify({ database:db.acl, attributes, memberships, settings, acl }));
  return { ownershipSha256, privilegesSha256, sha256:sha256(ownershipSha256 + privilegesSha256) };
}
