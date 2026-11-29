/* Este archivo reúne las pruebas de la revisión del formato y el contenido de las fotos del menú. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateMenuPhoto} from '../src/services/menu-photo.validation.js';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXZkAAAAASUVORK5CYII=';
/* Comprueba el caso descrito y falla si el resultado no coincide. */
test('Foto opcional: JPG/PNG validados y ausencia explícita para quitarla',()=>{
 assert.equal(validateMenuPhoto(undefined),undefined);assert.equal(validateMenuPhoto(null),null);
 const photo={name:'foto.png',src:'data:image/png;base64,'+png};assert.deepEqual(validateMenuPhoto(photo),photo);
 for(const candidate of [{...photo,src:'data:image/svg+xml;base64,'+png},{...photo,src:'https://example.invalid/foto.jpg'},{...photo,src:'data:image/jpeg;base64,'+png},{...photo,name:''},{...photo,name:'foto\n.png'},{...photo,src:'data:image/png;base64,'+Buffer.alloc(3*1024*1024+1).toString('base64')}])assert.throws(()=>validateMenuPhoto(candidate),e=>e.status===400);
});
