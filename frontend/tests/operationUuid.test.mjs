/* Este archivo reúne las comprobaciones de operation identificador único. */
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {webcrypto} from 'node:crypto'
import {operationUuid} from '../app/utils/operationUuid.js'
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Claves de operación sin randomUUID, como en HTTP LAN, son UUID v4 distintos',()=>{
 const api={getRandomValues:values=>webcrypto.getRandomValues(values)}
 const values=Array.from({length:1000},()=>operationUuid(api))
 for(const value of values)assert.match(value,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
 assert.equal(new Set(values).size,values.length)
})
test('Utiliza API nativa si existe y rechaza ausencia de aleatoriedad segura',()=>{
 assert.equal(operationUuid({randomUUID:()=> 'uuid-nativo'}),'uuid-nativo')
 assert.throws(()=>operationUuid({}),/identificadores seguros/)
})
