import { fileURLToPath } from 'node:url';
import { isControlledMenuIngredient, menuIngredientName } from '../../../backend/src/services/menu-ingredients.js';

process.loadEnvFile(fileURLToPath(new URL('../../../backend/.env', import.meta.url)));
if (process.env.DB_NAME !== 'fastrestaurant_v2_test' || process.env.DB_USER !== 'fastrestaurant_v2_app') {
  throw Error('Destino no autorizado.');
}
const { pool } = await import('../../../backend/src/config/database.js');
const { readMenu, saveMenuProduct } = await import('../../../backend/src/repositories/menu.repository.js');
const apply = process.argv.includes('--aplicar');
const client = await pool.connect();
try {
  await client.query('BEGIN');
  const { rows: [identity] } = await client.query('SELECT current_database() db,current_user usuario');
  if (identity.db !== 'fastrestaurant_v2_test' || identity.usuario !== 'fastrestaurant_v2_app') {
    throw Error('Identidad PostgreSQL inesperada.');
  }
  const { rows: actors } = await client.query(`SELECT DISTINCT u.id usuario_id,e.id empresa_id,s.id sucursal_id
    FROM usuarios u JOIN empresas e ON e.id=u.empresa_id AND e.activa
    JOIN usuarios_sucursales_roles a ON (a.empresa_id,a.usuario_id)=(e.id,u.id) AND a.activo
    JOIN sucursales s ON (s.empresa_id,s.id)=(e.id,a.sucursal_id) AND s.activa
    WHERE u.nombre_usuario='admin.prueba' AND u.activo AND e.nombre='Restaurante de pruebas v2' AND s.codigo='PRUEBAS-CENTRO'`);
  if (actors.length !== 1) throw Error('Ámbito de pruebas ambiguo.');
  const session = actors[0];
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['menu:' + session.empresa_id]);
  const { products } = await readMenu(session, client);
  const changes = [];
  for (const product of products) {
    const allowed = ({ name, supplyCategory }) => isControlledMenuIngredient(name, supplyCategory, product.category);
    const ingredients = product.ingredients.filter(allowed);
    const removed = product.ingredients.filter(ingredient => !allowed(ingredient));
    let description = product.description;
    if (product.category !== 'bebidas') {
      description = description.replace(/\s*Jugo o café\./gi, '')
        .replace(/ y acompañado de frutas frescas(?=\.)/gi, '')
        .replace(/ y frutas(?=\.)/gi, '');
    }
    const name = product.category === 'extras' ? menuIngredientName(product.name) : product.name;
    if (!removed.length && name === product.name && description === product.description) continue;
    if (!ingredients.length && product.active && product.category !== 'extras') {
      throw Error('El platillo quedaría sin ingredientes principales: ' + product.name);
    }
    const active = product.active && ingredients.length > 0;
    const hasCaramelizedOnion = removed.some(ingredient => ingredient.code === 'RC-TEST-031') && product.category !== 'extras';
    const recipe = hasCaramelizedOnion
      ? [product.recipe.replace(/cebolla caramelizada/gi, 'cebolla'), 'Preparar con cebolla.'].filter(Boolean).join('\n')
      : product.recipe;
    await saveMenuProduct(session, {
      ...product,
      name,
      active,
      description: hasCaramelizedOnion ? description.replace(/cebolla caramelizada/gi, 'Cebolla') : description,
      ingredients: ingredients.map(({ supplyId, portions }) => ({ supplyId, portions })),
      recipe,
    }, client);
    changes.push({ producto: product.name, retirados: removed.map(({ name }) => name), activo: active });
  }
  const { products: updated } = await readMenu(session, client);
  if (updated.some(product => product.ingredients.some(({ name, supplyCategory }) => !isControlledMenuIngredient(name, supplyCategory, product.category)))) {
    throw Error('Quedaron ingredientes excluidos en el menú.');
  }
  await client.query(apply ? 'COMMIT' : 'ROLLBACK');
  console.log(JSON.stringify({ aplicado: apply, cambios: changes }, null, 2));
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
