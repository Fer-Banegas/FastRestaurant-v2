import assert from 'node:assert/strict';
import test from 'node:test';
import { databaseProfile, hasCapability, matchesCapability } from '../src/config/database-profile.js';

const env = { FASTRESTAURANT_DB_PROFILE: 'production', DB_NAME: 'fastrestaurant_v2_prod',
  DB_USER: 'fastrestaurant_v2_app', DB_HOST: '127.0.0.1', NODE_ENV: 'production' };

test('producción valida perfil, rol, host y puerto', () => {
  assert.equal(databaseProfile(env).port, 55433);
  assert.equal(databaseProfile({...env, DB_PORT:'55434'}).port, 55434);
  for (const patch of [{DB_PORT:'65536'}, {DB_PORT:'1e3'}, {NODE_ENV:'development'}, {DB_HOST:'localhost'},
    {HOST:'0.0.0.0'}, {DB_USER:'postgres'}, {DB_NAME:'fastrestaurant_v2_test'},
    {FASTRESTAURANT_DB_PROFILE:''}, {FASTRESTAURANT_PRODUCTION_CAPABILITIES:'piloto'}]) {
    assert.throws(() => databaseProfile({...env, ...patch}));
  }
});

test('las capacidades productivas se habilitan individualmente', () => {
  assert.equal(hasCapability('printing', env), false);
  const enabled = {...env, FASTRESTAURANT_PRODUCTION_CAPABILITIES:'orders, printing'};
  assert.equal(hasCapability('printing', enabled), true);
  assert.equal(hasCapability('cashier', enabled), false);
  assert.equal(matchesCapability('orders', env.DB_NAME, env.DB_USER, enabled), true);
  assert.equal(matchesCapability('orders', 'fastrestaurant_v2_test', env.DB_USER, enabled), false);
  assert.equal(matchesCapability('orders', env.DB_NAME, 'postgres', enabled), false);
});

test('test conserva las capacidades operativas históricas y dev sus límites', () => {
  assert.equal(hasCapability('orders', { DB_NAME:'fastrestaurant_v2_test' }), true);
  assert.equal(hasCapability('orders', { DB_NAME:'fastrestaurant_v2_dev' }), false);
});
