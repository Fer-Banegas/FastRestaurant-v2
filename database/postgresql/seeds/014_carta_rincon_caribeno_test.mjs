// Carga manual de existencias simuladas, exclusivamente para la sucursal de pruebas.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env', import.meta.url)));
if (process.env.DB_NAME !== 'fastrestaurant_v2_test' || process.env.DB_USER !== 'fastrestaurant_v2_app') {
  throw Error('La configuración no corresponde al destino autorizado.');
}
const { pool } = await import('../../../backend/src/config/database.js');
const { createSupply, hasSupplyPermission } = await import('../../../backend/src/repositories/inventory-supply.repository.js');
const { saveCategory } = await import('../../../backend/src/repositories/inventory-catalog.repository.js');
const { saveSupplyMinimum, supplyStockStateSql } = await import('../../../backend/src/repositories/inventory-supply-stock.repository.js');
const { receiveInventory } = await import('../../../backend/src/repositories/inventory-receipt.repository.js');
const { inventoryRecipeCatalog } = await import('../../../backend/src/repositories/inventory.repository.js');
const { validateReceipt } = await import('../../../backend/src/services/inventory-receipt.validation.js');
const { supplyUnitDefinitions } = await import('../../../backend/src/services/inventory-supply-units.js');

const marker = 'RC-PRUEBA-20261122';
const supplier = 'Rincón Caribeño · proveedor simulado para pruebas';
const { insumos } = JSON.parse(readFileSync(new URL('./014_carta_rincon_caribeno_test.json', import.meta.url), 'utf8'));
const apply = process.argv.includes('--aplicar');
const locations = { F: 'AS 03', R: 'AS 02', P: 'RF 01', S: 'AS 01' };
const expectedConservation = { F: 'congelado', R: 'refrigerado', P: 'refrigerado', S: 'ambiente' };
const stableId = value => createHash('sha256').update(marker + ':' + value).digest('hex').slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
const label = 'SIMULACIÓN TEST Rincón Caribeño. Cantidades, costos estimados y vencimientos de prueba.';
const client = await pool.connect();
const rows = async (sql, args) => (await client.query(sql, args)).rows;
try {
  await client.query('BEGIN');
  const [identity] = await rows('SELECT current_database() AS db, current_user AS usuario');
  if (identity.db !== 'fastrestaurant_v2_test' || identity.usuario !== 'fastrestaurant_v2_app') throw Error('Identidad PostgreSQL inesperada.');
  const actors = await rows(`SELECT DISTINCT u.id AS usuario_id,e.id AS empresa_id,s.id AS sucursal_id,s.zona_horaria
    FROM usuarios u JOIN empresas e ON e.id=u.empresa_id AND e.activa
    JOIN usuarios_sucursales_roles a ON (a.empresa_id,a.usuario_id)=(e.id,u.id) AND a.activo
    JOIN sucursales s ON (s.empresa_id,s.id)=(e.id,a.sucursal_id) AND s.activa
    WHERE u.nombre_usuario='admin.prueba' AND u.activo AND e.nombre='Restaurante de pruebas v2' AND s.codigo='PRUEBAS-CENTRO'`);
  if (actors.length !== 1) throw Error('Ámbito de pruebas ambiguo.');
  const session = actors[0];
  const { empresa_id: company, sucursal_id: branch, usuario_id: actor } = session;
  const scope = [company, branch];
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['inventario-recepcion:' + company]);
  for (const permission of ['inventario.recibir', 'inventario.insumos.editar']) {
    if (!await hasSupplyPermission(rows, session, permission)) throw Error('Falta permiso vigente: ' + permission);
  }
  const operations = [];
  for (let i = 0; i < insumos.length; i += 30) operations.push(stableId('recepcion-' + i));
  const previous = await rows('SELECT codigo FROM recepciones WHERE empresa_id=$1 AND sucursal_id=$2 AND clave_operacion=ANY($3::uuid[])', [...scope, operations]);
  if (previous.length) {
    if (previous.length !== operations.length) throw Error('Carga parcial inesperada; revisar antes de continuar.');
    console.log('Carga ya registrada:', previous.map(receipt => receipt.codigo).join(', '));
    await client.query('ROLLBACK');
  } else {
    const date = (await rows('SELECT (clock_timestamp() AT TIME ZONE $1)::date::text AS dia', [session.zona_horaria]))[0].dia;
    const activeLocations = await rows(`SELECT id,codigo,tipo_conservacion FROM ubicaciones_inventario
      WHERE empresa_id=$1 AND sucursal_id=$2 AND activa AND es_hoja AND modalidad_stock IN ('porcionado','mixto')`, scope);
    const byCode = new Map(activeLocations.map(location => [location.codigo, location]));
    const target = Object.fromEntries(Object.entries(locations).map(([key, code]) => [key, byCode.get(code)]));
    for (const [key, location] of Object.entries(target)) {
      if (location?.tipo_conservacion !== expectedConservation[key]) throw Error('Ubicación incompatible: ' + locations[key]);
    }
    await client.query("SELECT set_config('app.usuario_id',$1,true),set_config('app.motivo',$2,true),set_config('app.clave_operacion',$3,true)", [actor, label, operations[0]]);
    const initialRaw = await rows(`SELECT i.id,e.id AS existencia,e.cantidad,e.version FROM insumos i
      LEFT JOIN existencias e ON (e.empresa_id,e.insumo_id,e.sucursal_id)=(i.empresa_id,i.id,$2)
      WHERE i.empresa_id=$1 AND i.modalidad_stock='bruto' ORDER BY i.id,e.id`, scope);
    const categories = new Map();
    for (const item of insumos.filter(item => !item.existente)) {
      if (!categories.has(item.categoria)) categories.set(item.categoria, new Set());
      categories.get(item.categoria).add(target[item.ubicacion].tipo_conservacion);
    }
    for (const [category, conservation] of categories) {
      const found = await rows(`SELECT cfg.activa FROM configuracion_categorias_insumos cfg JOIN categorias_insumos cat ON (cat.empresa_id,cat.id)=(cfg.empresa_id,cfg.categoria_id)
        WHERE cfg.empresa_id=$1 AND lower(cat.nombre)=lower($2) AND cfg.modalidad_stock='porcionado'`, [company, category]);
      if (found.some(config => !config.activa)) throw Error('Categoría inactiva: ' + category);
      if (!found.length) await saveCategory(client, session, {
        name: category, mode: 'porcionado', unit: category === 'Bebidas' ? 'ML' : 'UNIDAD',
        conservation: [...conservation], comments: label,
      });
    }
    const items = [];
    for (const [index, item] of insumos.entries()) {
      try {
        let location = target[item.ubicacion];
        let minimum = item.minimo;
        let product;
        if (item.existente) {
          [product] = await rows(`SELECT i.id,i.modalidad_stock,i.tipos_conservacion,u.codigo AS unidad
            FROM insumos i JOIN unidades_medida u ON (u.empresa_id,u.id)=(i.empresa_id,i.unidad_base_id)
            WHERE i.empresa_id=$1 AND i.codigo=$2 AND i.activo`, [company, item.existente]);
          if (product?.modalidad_stock !== 'porcionado' || product.unidad !== 'PORCION') throw Error('Ficha porcionada incompatible.');
          const existingLocations = await rows(`SELECT DISTINCT ubicacion_id FROM existencias
            WHERE empresa_id=$1 AND sucursal_id=$2 AND insumo_id=$3 AND cantidad>0`, [...scope, product.id]);
          if (existingLocations.length > 1) throw Error('La ficha tiene saldos en varias ubicaciones; requiere revisión.');
          if (existingLocations.length === 1) location = activeLocations.find(row => row.id === existingLocations[0].ubicacion_id);
          if (!product.tipos_conservacion.includes(location?.tipo_conservacion)) {
            location = Object.values(target).find(row => product.tipos_conservacion.includes(row.tipo_conservacion));
          }
          if (!location) throw Error('No existe una ubicación con conservación compatible.');
          const [current] = await rows(supplyStockStateSql(), [...scope, product.id]);
          minimum = Number(current.stock_minimo ?? minimum);
          if (current.stock_minimo === null) {
            await client.query("SELECT set_config('app.motivo',$1,true)", [label]);
            await saveSupplyMinimum(client, session, product.id, String(minimum));
          }
        } else {
          product = await createSupply(session, {
            operation: stableId('ficha-' + index), stockMode: 'porcionado', category: item.categoria,
            unit: item.unidad, dimension: supplyUnitDefinitions[item.unidad].dimension, portionSize: item.contenido,
            name: item.nombre, description: `SIMULACIÓN TEST. ${item.presentacion}. Costo estimado, no factura de proveedor.`,
            prefix: 'RC-TEST-', perishable: location.tipo_conservacion !== 'ambiente',
            conservationTypes: [location.tipo_conservacion], minimum: String(minimum),
          }, client);
        }
        const days = { ambiente: 180, congelado: 90, refrigerado: item.categoria === 'Bebidas' && Number(item.contenido) >= 355 ? 30 : 7 };
        const expiry = (await rows('SELECT ($1::date+$2::integer)::text AS fecha', [date, days[location.tipo_conservacion]]))[0].fecha;
        const quantity = Math.max(minimum + 2, minimum * 2);
        items.push({ product, minimum, location, row: {
          productId: product.id, ubicacion: location.id, proveedor: supplier,
          lote: marker + '-' + String(index + 1).padStart(3, '0'), cantidad: String(quantity), costo: item.costo,
          perecedero: location.tipo_conservacion !== 'ambiente', sinVencimiento: false, motivoVencimiento: '',
          vencimiento: expiry, condicion: 'integro', temperatura: '', observaciones: 'Simulación TEST. Costo referencial y vencimiento ficticio.',
        }});
      } catch (error) {
        throw Error(item.nombre + ': ' + error.message, { cause: error });
      }
    }
    if (new Set(items.map(item => item.product.id)).size !== items.length) throw Error('La carga repetiría una ficha.');
    const receipts = [];
    for (const [batch, operation] of operations.entries()) {
      await client.query('SET CONSTRAINTS ALL DEFERRED');
      const input = validateReceipt({ operation, header: { fecha: date, documento: '', observaciones: label },
        rows: items.slice(batch * 30, (batch + 1) * 30).map(item => item.row) });
      receipts.push(await receiveInventory(session, input, client));
    }
    const catalog = new Map((await inventoryRecipeCatalog(session, client)).supplies.map(item => [item.id, item]));
    const verified = await rows(`SELECT d.existencia_id,e.insumo_id,e.ubicacion_id,e.cantidad,l.costo_unitario_base,m.minimo
      FROM recepciones r JOIN recepciones_detalle d ON d.recepcion_id=r.id
      JOIN existencias e ON e.id=d.existencia_id JOIN lotes_insumos l ON l.id=e.lote_id
      JOIN minimos_catalogo_insumos m ON (m.empresa_id,m.sucursal_id,m.insumo_id)=(e.empresa_id,e.sucursal_id,e.insumo_id)
      WHERE r.empresa_id=$1 AND r.sucursal_id=$2 AND r.clave_operacion=ANY($3::uuid[])`, [...scope, operations]);
    if (verified.length !== items.length || verified.some(row => {
      const supply = catalog.get(row.insumo_id);
      return Number(row.cantidad) <= Number(row.minimo) || Number(row.costo_unitario_base) <= 0 || !supply || Number(supply.cost) <= 0;
    })) throw Error('Faltan mínimos, costos o existencias disponibles en el selector de recetas.');
    const finalRaw = await rows(`SELECT i.id,e.id AS existencia,e.cantidad,e.version FROM insumos i
      LEFT JOIN existencias e ON (e.empresa_id,e.insumo_id,e.sucursal_id)=(i.empresa_id,i.id,$2)
      WHERE i.empresa_id=$1 AND i.modalidad_stock='bruto' ORDER BY i.id,e.id`, scope);
    if (JSON.stringify(initialRaw) !== JSON.stringify(finalRaw)) throw Error('Se detectaron cambios en inventario bruto.');
    await client.query(apply ? 'COMMIT' : 'ROLLBACK');
    console.log(JSON.stringify({ aplicado: apply, insumos: items.length, nuevos: insumos.filter(item => !item.existente).length,
      reutilizados: insumos.filter(item => item.existente).length,
      unidadesSimuladas: items.reduce((n, item) => n + Number(item.row.cantidad), 0),
      folios: apply ? receipts.map(receipt => receipt.codigo) : [], brutoIntacto: true }, null, 2));
  }
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
