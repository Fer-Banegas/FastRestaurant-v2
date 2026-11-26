// Carga manual de menú para las pruebas de Rincón Caribeño.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env', import.meta.url)));
if (process.env.DB_NAME !== 'fastrestaurant_v2_test' || process.env.DB_USER !== 'fastrestaurant_v2_app') throw Error('Destino no autorizado.');
const { pool } = await import('../../../backend/src/config/database.js');
const { readMenu, saveMenuProduct, readCustomizationSupplies } = await import('../../../backend/src/repositories/menu.repository.js');
const { inventoryRecipeCatalog } = await import('../../../backend/src/repositories/inventory.repository.js');
const { receiveInventory } = await import('../../../backend/src/repositories/inventory-receipt.repository.js');
const { validateReceipt } = await import('../../../backend/src/services/inventory-receipt.validation.js');
const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const source = read('./015_carta_menu_rincon_caribeno_test.json');
const inventory = read('./014_carta_rincon_caribeno_test.json');
const apply = process.argv.includes('--aplicar');
const reportFile = process.argv.find(arg => arg.startsWith('--informe='))?.slice('--informe='.length);
const uid = text => createHash('sha256').update('RC-MENU-20261122:' + text).digest('hex').slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
const inventoryCode = ref => ref.startsWith('I') ? 'INS-' + ref.slice(1) : 'RC-TEST-' + ref;
const excludeFromFoodExtras = new Set(['INS-060','INS-061','INS-062', ...Array.from({length:6}, (_,i) => 'RC-TEST-' + (108+i))]);
const historicalCostsWithoutStock = { 'INS-042': 42, 'INS-044': 195, 'INS-048': 145 };
const client = await pool.connect();
const rows = async (sql, params) => (await client.query(sql, params)).rows;
try {
  await client.query('BEGIN');
  const [identity] = await rows('select current_database() db,current_user usuario');
  if (identity.db !== 'fastrestaurant_v2_test' || identity.usuario !== 'fastrestaurant_v2_app') throw Error('Identidad PostgreSQL inesperada.');
  const actors = await rows(`select distinct u.id usuario_id,e.id empresa_id,s.id sucursal_id
    from usuarios u join empresas e on e.id=u.empresa_id and e.activa
    join usuarios_sucursales_roles a on (a.empresa_id,a.usuario_id)=(e.id,u.id) and a.activo
    join sucursales s on (s.empresa_id,s.id)=(e.id,a.sucursal_id) and s.activa
    where u.nombre_usuario='admin.prueba' and u.activo and e.nombre='Restaurante de pruebas v2' and s.codigo='PRUEBAS-CENTRO'`);
  if (actors.length !== 1) throw Error('Ámbito de pruebas ambiguo.');
  const session = actors[0];
  await client.query('select pg_advisory_xact_lock(hashtextextended($1,0))', ['menu:' + session.empresa_id]);
  const current = (await readMenu(session,client)).products;
  const supplies = await rows(`select i.id,i.codigo,i.nombre,c.nombre categoria from insumos i
    join categorias_insumos c on (c.empresa_id,c.id)=(i.empresa_id,i.categoria_id) and c.activa
    join unidades_medida u on (u.empresa_id,u.id)=(i.empresa_id,i.unidad_base_id) and u.activa and u.codigo='PORCION'
    where i.empresa_id=$1 and i.activo and i.modalidad_stock in ('porcionado','mixto') order by i.codigo`, [session.empresa_id]);
  const byCode = new Map(supplies.map(item => [item.codigo,item]));
  let next = 0;
  const referenceCost = new Map(inventory.insumos.map(item => [item.existente || 'RC-TEST-' + String(++next).padStart(3,'0'),Number(item.costo)]));
  const foodSupplies = supplies.filter(item => !['Bebidas','Jugos','Refrescos','Bebidas alcohólicas'].includes(item.categoria) && !excludeFromFoodExtras.has(item.codigo));
  const available = new Map((await inventoryRecipeCatalog(session,client)).supplies.map(item => [item.id, Number(item.cost)]));
  const withoutStock = foodSupplies.filter(item => !available.has(item.id));
  let receipt = null;
  if (withoutStock.length) {
    if (withoutStock.some(item => !Object.hasOwn(historicalCostsWithoutStock,item.codigo))) throw Error('Se detectó una falta de stock inesperada.');
    const [freezer] = await rows(`select u.id, (clock_timestamp() at time zone s.zona_horaria)::date::text as fecha,
      ((clock_timestamp() at time zone s.zona_horaria)::date+90)::text as vence
      from ubicaciones_inventario u join sucursales s on (s.empresa_id,s.id)=(u.empresa_id,u.sucursal_id)
      where u.empresa_id=$1 and u.sucursal_id=$2 and u.codigo='AS 03' and u.activa and u.es_hoja
      and u.modalidad_stock='porcionado' and u.tipo_conservacion='congelado'`,[session.empresa_id,session.sucursal_id]);
    if (!freezer) throw Error('Freezer de pruebas no disponible.');
    const stockRows = [];
    for (const item of withoutStock) {
      const [minimum] = await rows(`select minimo from minimos_catalogo_insumos where empresa_id=$1 and sucursal_id=$2 and insumo_id=$3`,
        [session.empresa_id,session.sucursal_id,item.id]);
      if (!minimum || !Number.isSafeInteger(Number(minimum.minimo))) throw Error('Mínimo inesperado de ' + item.nombre);
      stockRows.push({productId:item.id,ubicacion:freezer.id,proveedor:'Rincón Caribeño · proveedor simulado para pruebas',
        lote:'RC-MENU-PRUEBA-' + item.codigo,cantidad:String(Math.max(Number(minimum.minimo)*2,2)),
        costo:String(historicalCostsWithoutStock[item.codigo]),perecedero:true,sinVencimiento:false,motivoVencimiento:'',
        vencimiento:freezer.vence,condicion:'integro',temperatura:'',observaciones:'Simulación TEST para extras. Costo y vencimiento ilustrativos.'});
    }
    receipt = await receiveInventory(session,validateReceipt({operation:uid('reabastecimiento-extras'),
      header:{fecha:freezer.fecha, documento:'',observaciones:'Simulación TEST Rincón Caribeño. Complemento para extras de las fichas porcionales existentes.'},
      rows:stockRows}),client);
    for (const item of (await inventoryRecipeCatalog(session,client)).supplies) available.set(item.id,Number(item.cost));
  }
  const ingredientRows = encoded => {
    const totals = new Map();
    for (const reference of encoded.split(',')) {
      const [code, portions = '1'] = reference.split(':');
      const supply = byCode.get(inventoryCode(code));
      if (!supply || !/^\d+$/.test(portions) || Number(portions) <= 0) throw Error('Componente desconocido: ' + reference);
      totals.set(supply.id,(totals.get(supply.id) ?? 0) + Number(portions));
    }
    return [...totals].map(([supplyId,portions]) => ({supplyId,portions}));
  };
  const build = (key, category, name, price, description, ingredients, recipe = '', active = true) => ({
    id: uid(key), category, name, price, description, ingredients, recipe, active, version: null,
  });
  const planned = source.comida.map(([category,name,price,description,encoded,notes]) => (
    build('comida:' + name,category,name,price*100,description,ingredientRows(encoded),notes || '')
  ));
  for(const entry of inventory.preciosVentaCartaBebidas){
    const key = entry.seccion === 'Micheladas' && entry.nombre === 'Maracuyá' ? 'Micheladas/Maracuyá' : entry.nombre;
    const direct = key !== 'Micheladas/Maracuyá' && source.bebidasDirectas[key];
    const encoded = direct || source.bebidasPropuestas[key];
    if (!encoded) throw Error('Bebida sin equivalencia: ' + key);
    const name = entry.seccion === 'Micheladas' ? 'Michelada · ' + entry.nombre : entry.nombre;
    planned.push(build('bebida:' + entry.seccion + ':' + entry.nombre,'bebidas',name,entry.precioHNL*100,entry.seccion,
      ingredientRows(encoded),source.preparacionBebidas[key] || 'Servir la presentación indicada en los insumos.'));
  }
  const directExtras = new Set();
  for(const [name,price,encoded,note] of source.extrasCarta){
    const ingredients = ingredientRows(encoded);
    const active = !note;
    if (active && ingredients.length === 1 && ingredients[0].portions === 1) {
      if (directExtras.has(ingredients[0].supplyId)) throw Error('Dos extras activos para la misma porción: ' + name);
      directExtras.add(ingredients[0].supplyId);
    }
    planned.push(build('extra-carta:' + name,'extras',name,price*100,'Porción adicional de la carta',ingredients,note || '',active));
  }
  for (const supply of foodSupplies) {
    if (directExtras.has(supply.id)) continue;
    const known = available.get(supply.id);
    const cost = known > 0 ? known / 100 : referenceCost.get(supply.codigo) ?? historicalCostsWithoutStock[supply.codigo];
    if (!Number.isFinite(cost) || cost <= 0) throw Error('Falta referencia de costo para ' + supply.nombre);
    const price = supply.codigo === 'INS-056' ? 15 : Math.max(5,Math.ceil(cost * 1.6 / 5) * 5);
    planned.push(build('extra-porcion:' + supply.codigo,'extras',supply.nombre,price*100,'Una porción · precio de prueba estimado',
      [{supplyId:supply.id,portions:1}],''));
  }
  if (new Set(planned.map(item=>item.id)).size !== planned.length) throw Error('La carta repite identificadores.');
  let created=0;
  for (const item of planned) {
    const old = current.find(product=>product.id===item.id);
    if (old) continue;
    if (current.some(product=>product.category===item.category&&normalize(product.name)===normalize(item.name))) throw Error('Nombre ya ocupado: ' + item.name);
    try { await saveMenuProduct(session,item,client); }
    catch (error) { throw Error(item.name + ': ' + error.message,{cause:error}); }
    created++;
  }
  const final = (await readMenu(session,client)).products;
  const imported = new Map(final.map(item=>[item.id,item]));
  const report = planned.map(item=>{
    const saved=imported.get(item.id);
    if (!saved || saved.price!==item.price || saved.active!==item.active ||
      JSON.stringify(saved.ingredients.map(({supplyId,portions})=>[supplyId,portions]).sort()) !==
      JSON.stringify(item.ingredients.map(({supplyId,portions})=>[supplyId,portions]).sort())) throw Error('Verificación incompleta o edición posterior: '+item.name);
    const costs=saved.ingredients.map(({supplyId,portions})=>available.has(supplyId)?available.get(supplyId)*portions:null);
    const cost=costs.includes(null)?null:costs.reduce((a,b)=>a+b,0);
    return { codigo:saved.code, seccion:saved.category, nombre:saved.name, activo:saved.active, precioHNL:saved.price/100,
      costoHNL:cost===null?null:cost/100, margenPct:cost===null||!saved.price?null:Number(((saved.price-cost)*100/saved.price).toFixed(2)),
      ingredientes:saved.ingredients.map(({name,portions})=>({name,portions})),
    };
  });
  const { extras } = await readCustomizationSupplies(session,client);
  const allExtraIngredients = new Set(extras.map(extra=>extra.ingredients[0].supplyId));
  if (foodSupplies.some(item=>!allExtraIngredients.has(item.id)) || extras.some(extra=>!foodSupplies.some(item=>item.id===extra.ingredients[0].supplyId))) throw Error('Cobertura de Extras incorrecta.');
  await client.query(apply ? 'COMMIT' : 'ROLLBACK');
  if(reportFile)writeFileSync(reportFile,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({aplicado:apply,creados:created,comida:source.comida.length,bebidas:inventory.preciosVentaCartaBebidas.length,
    extras:planned.filter(item=>item.category==='extras').length,insumosComida:foodSupplies.length,
    extrasSinStock:extras.filter(item=>!item.available).map(item=>item.name),folioReposicion:apply ? receipt?.codigo : undefined,
    folioAnteriorConservado:current.some(item=>item.code==='MEN-001')},null,2));
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
