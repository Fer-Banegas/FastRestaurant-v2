import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertDatabaseDurability} from '../src/services/database-durability.js';
test('El arranque rechaza almacenamiento sin garantías mínimas de confirmación durable',()=>{
 const good={fsync:'on',full_page_writes:'on',synchronous_commit:'on'};
 assert.doesNotThrow(()=>assertDatabaseDurability(good));
 for(const key of Object.keys(good))assert.throws(()=>assertDatabaseDurability({...good,[key]:'off'}),new RegExp(key));
 assert.throws(()=>assertDatabaseDurability({}));
});
