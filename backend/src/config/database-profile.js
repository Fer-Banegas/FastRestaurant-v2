const appRole = 'fastrestaurant_v2_app';
const production = 'fastrestaurant_v2_prod';
const test = 'fastrestaurant_v2_test';
const development = 'fastrestaurant_v2_dev';
const capabilities = new Set(['orders', 'cashier', 'inventory', 'menu', 'printing', 'pdf-archive', 'reports']);

export function databaseProfile(env = process.env) {
  if (env.DB_USER !== appRole) throw new Error('Usuario PostgreSQL no autorizado.');
  const name = env.DB_NAME;
  if ((!env.FASTRESTAURANT_DB_PROFILE || env.FASTRESTAURANT_DB_PROFILE === 'legacy')
      && [test, development].includes(name)) return {name, production: false};
  if (name !== production || env.FASTRESTAURANT_DB_PROFILE !== 'production'
      || env.DB_HOST !== '127.0.0.1' || env.NODE_ENV !== 'production'
      || (env.HOST ?? '127.0.0.1') !== '127.0.0.1') throw new Error('Perfil PostgreSQL no autorizado.');
  const port = env.DB_PORT ?? '55433';
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error('Puerto PostgreSQL no válido.');
  const enabled = (env.FASTRESTAURANT_PRODUCTION_CAPABILITIES ?? '').split(',').map(value => value.trim()).filter(Boolean);
  if (enabled.some(value => !capabilities.has(value))) throw new Error('Capacidad productiva desconocida.');
  return {name, port: Number(port), production: true, enabled: new Set(enabled)};
}

export function hasCapability(capability, env = process.env) {
  if (!capabilities.has(capability)) return false;
  if (env.DB_NAME === test && (!env.FASTRESTAURANT_DB_PROFILE || env.FASTRESTAURANT_DB_PROFILE === 'legacy')) return true;
  try { return databaseProfile(env).enabled?.has(capability) === true; }
  catch { return false; }
}

export function matchesCapability(capability, name, role, env = process.env) {
  return name === env.DB_NAME && role === appRole && hasCapability(capability, env);
}
