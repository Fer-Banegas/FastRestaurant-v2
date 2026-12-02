import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kitchenEscPos, kitchenTicketRows } from '../../shared/kitchen-esc-pos.mjs';

const order = {
  real: true,
  count: 2,
  groups: [{
    name: 'Bacon Burger',
    units: [
      { changes: [{ from: 'Cebolla', to: 'Chorizo', quantity: 1 }, {
        from: 'Tomate y lechuga para hamburguesa',
        to: 'Brócoli para guarnición',
        quantity: 2,
      }] },
      { options: 'Cambiar Tocino por Alitas', notes: 'Bien cocido' },
    ],
  }],
};

for (const [destination, title] of [['kitchen', 'ORDEN DE COCINA'], ['reception', 'ORDEN DE RECEPCIÓN']]) {
  test(`La comanda de ${destination} separa los cambios y resalta el reemplazo`, () => {
    const rows = kitchenTicketRows(order, destination);
    assert.ok(rows.some(row => typeof row === 'string' && row.trim() === title));
    assert.equal(rows.filter(row => row === 'Cambios').length, 1);
    assert.deepEqual(rows.filter(row => typeof row !== 'string').map(row => row.text.slice(row.boldFrom)), [
      'Chorizo', 'Brócoli para guarnición (2 porciones)', 'Alitas',
    ]);
    assert.ok(rows.includes('Tomate y lechuga para hamburguesa →'));
    assert.ok(rows.includes('Bien cocido'));
    const bytes = Buffer.from(kitchenEscPos(order, destination));
    assert.ok(bytes.includes(Buffer.from('Cebolla -> \x1bE\x01Chorizo\x1bE\x00\n')));
  });
}
