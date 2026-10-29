import { writeFile } from 'node:fs/promises';
import { connect, catalog, safeError } from './db.mjs';

const groups = {
  'Organización y seguridad': ['empresas','sucursales','usuarios','roles','permisos','roles_permisos','usuarios_sucursales_roles','sesiones_usuario','configuraciones'],
  'Catálogos compras y lotes': ['unidades_medida','categorias_insumos','insumos','equivalencias_unidad','proveedores','insumos_proveedores','compras','compras_detalle','recepciones','recepciones_detalle','lotes_insumos'],
  'Inventario y traslados': ['ubicaciones_inventario','existencias','politicas_stock','movimientos_inventario','traslados','traslados_detalle','traslados_despachos','traslados_recepciones'],
  'Conteos y ajustes': ['conteos_inventario','conteos_detalle','conteos_eventos','ajustes_inventario','ajustes_inventario_detalle'],
  'Menú recetas y producción': ['categorias_menu','productos_menu','productos_sucursales','recetas','recetas_ingredientes','producciones','producciones_detalle','porciones_preparadas','consumos_pedidos'],
  'Mesas y reservas': ['areas_mesas','mesas','sesiones_mesa','sesiones_mesa_mesas','reservas','reservas_mesas'],
  'Pedidos y cocina': ['pedidos','pedidos_detalle','pedidos_eventos','pedidos_revisiones','delivery_info','pickup_info','estaciones_cocina','productos_estaciones','comandas','comandas_detalle','cocina_eventos'],
  'Catering definido': ['eventos_catering','catering_planificacion'],
  'Autorizaciones y descuentos': ['autorizaciones_operativas','descuentos_solicitudes','descuentos_solicitudes_detalle','descuentos_aplicados','descuentos_asignaciones'],
  'Cuentas caja pagos y propinas': ['cuentas','cuentas_asignaciones','cuentas_eventos','metodos_pago','cajas','cajas_usuarios','cajas_metodos_pago','turnos_caja','intentos_pago','intentos_pago_eventos','pagos','pagos_partes','pagos_imputaciones','propinas','desembolsos_propinas','desembolsos_propinas_detalle','ajustes_cierre','traspasos_efectivo','movimientos_caja'],
  'Documentos e impresión': ['documentos','documentos_detalle','impresoras','rutas_impresion','trabajos_impresion','intentos_impresion'],
  'Auditoría': ['auditoria_eventos'],
  'Control técnico': ['schema_migrations'],
};
const escape = text => String(text ?? '—').replaceAll('|','\|').replaceAll('\n',' ');
const c = await connect('fastrestaurant_v2_test');
try {
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const schema = await catalog(c);
  const names = schema.tablas.filter(t=>t.relkind==='r').map(t=>t.relname);
  const grouped = Object.values(groups).flat();
  if(new Set(grouped).size!==grouped.length || grouped.length!==names.length || names.some(n=>!grouped.includes(n))) throw new Error('Agrupación documental incompleta o duplicada.');
  const foreign=(await c.query(`SELECT cl.relname AS tabla,co.conname,cf.relname AS destino,
    ARRAY(SELECT a.attname::text FROM unnest(co.conkey) WITH ORDINALITY k(num,ord) JOIN pg_attribute a ON a.attrelid=co.conrelid AND a.attnum=k.num ORDER BY k.ord) AS columnas
    FROM pg_constraint co JOIN pg_class cl ON cl.oid=co.conrelid JOIN pg_class cf ON cf.oid=co.confrelid JOIN pg_namespace n ON n.oid=cl.relnamespace
    WHERE n.nspname='public' AND co.contype='f' ORDER BY cl.relname,co.conname`)).rows;
  const lines=['# Modelo físico vigente de FastRestaurant v2','','Generado desde el catálogo PostgreSQL de `fastrestaurant_v2_test` después de las migraciones 001–005. Fecha de actualización: 28/10/2026. Estructura contrastada con desarrollo mediante `migrate.mjs verify`. No representa funcionalidades del backend implementadas.','',
    '**92 tablas de negocio + 1 técnica = 93 tablas; 2 vistas; 386 FK; 93 PK; 243 CHECK; 250 restricciones UNIQUE; 752 índices; 22 funciones de integridad; 430 triggers de usuario.** Los índices únicos parciales se cuentan entre índices y no entre restricciones UNIQUE. Las restricciones NOT NULL se describen por columna.','',
    'Fuente ejecutable: [migración inicial](../database/postgresql/migrations/001_estructura_inicial.sql), [corrección de validadores](../database/postgresql/migrations/002_correccion_validadores.sql) y [precisión de sanitización](../database/postgresql/migrations/003_precision_sanitizacion_auditoria.sql). Ampliaciones: [presentaciones y recepción](../database/postgresql/migrations/004_presentaciones_recepcion.sql), [integridad de presentación](../database/postgresql/migrations/005_integridad_presentacion.sql). Reglas: [v2](reglas_negocio_v2.md). Arquitectura y responsabilidades pendientes: [datos v2](arquitectura_datos_v2.md). Relaciones: [ER v2](diagrama_entidad_relacion_v2.md).','',
    '## Tablas por módulo','','| Módulo | Cantidad | Tablas |','|---|---:|---|'];
  for(const [module,tables] of Object.entries(groups)) lines.push(`| ${module} | ${tables.length} | ${tables.map(t=>'`'+t+'`').join(', ')} |`);
  lines.push('','## Convenciones e integridad','','Todas las tablas funcionales tienen UUID y fecha de creación. Las dependientes de empresa incluyen claves compuestas; las locales también validan sucursal. `schema_migrations` es infraestructura sin empresa. No hay cascadas de borrado. Los libros/eventos tienen protección append-only; las operaciones y la auditoría comparten transacción. Las reglas no expresadas por las restricciones siguientes siguen bajo responsabilidad del backend según las reglas v2.','');
  for(const [module,tables] of Object.entries(groups)) {
    lines.push(`## ${module}`,'');
    for(const name of tables) {
      lines.push(`### ${name}`,'','| Columna | Tipo PostgreSQL | Permite NULL | Predeterminado o cálculo |','|---|---|---|---|');
      for(const col of schema.columnas.filter(x=>x.relname===name)) lines.push(`| \`${col.attname}\` | ${escape(col.tipo)} | ${col.attnotnull?'No':'Sí'} | ${escape(col.defecto)}${col.attgenerated?' (generada)':''} |`);
      lines.push('','Restricciones declaradas:','');
      for(const k of schema.restricciones.filter(x=>x.relname===name && ['p','f','c','u','x'].includes(x.contype))) lines.push(`- \`${k.conname}\`: \`${k.definicion}\`${k.condeferrable?' (diferible)':''}.`);
      lines.push('');
    }
  }
  lines.push('## Vistas','','- `v_stock_bajo`: disponible por ubicación y política, excluye vencidos/bloqueados; alerta al nivel mínimo o por debajo.','- `v_saldos_cuentas`: exigible, pagado y pendiente derivados sin duplicar propinas ni descuentos.','','## Protecciones adicionales','','Los índices parciales protegen ocupación activa, turno abierto/cerrando, nombre de usuario normalizado, claves de operación y unicidad de movimientos por origen. Los triggers validan versiones, conciliación de saldos, aprobación y aplicación de ajustes, parejas de traslado, origen de producción, sumas financieras, superposición de reservas, integridad de auditoría y conservación histórica. Consultar la migración para sus definiciones completas y el informe de validación para los casos realmente probados.','');
  const er=['# Relaciones físicas de FastRestaurant v2','','Generado a partir de las 386 FK reales de la estructura 001–005. Cada bloque agrupa tablas hijas por módulo; los destinos externos se muestran como referencia. Las aristas representan FK, no toda la cardinalidad comercial: las unicidades parciales y claves compuestas se detallan en [modelo físico](modelo_fisico_v2.md). Se omiten en los gráficos las aristas repetitivas hacia empresa y sucursal; continúan presentes en el diccionario y en PostgreSQL.',''];
  for(const [module,tables] of Object.entries(groups)) {
    const edges=foreign.filter(f=>tables.includes(f.tabla)&&!['empresas','sucursales'].includes(f.destino));
    if(!edges.length)continue;
    er.push(`## ${module}`,'','```mermaid','flowchart LR');
    for(const f of edges) er.push(`  ${f.tabla} -->|${f.columnas.filter(x=>!['empresa_id','sucursal_id'].includes(x)).join(', ')}| ${f.destino}`);
    er.push('```','');
  }
  await c.query('COMMIT');
  await writeFile(new URL('../../docs/modelo_fisico_v2.md',import.meta.url),lines.join('\n'));
  await writeFile(new URL('../../docs/diagrama_entidad_relacion_v2.md',import.meta.url),er.join('\n'));
  console.log(JSON.stringify({tablas:names.length,relaciones:foreign.length,documentos:['docs/modelo_fisico_v2.md','docs/diagrama_entidad_relacion_v2.md']}));
} catch(error) {console.error(safeError(error));process.exitCode=1;} finally {await c.end();}
