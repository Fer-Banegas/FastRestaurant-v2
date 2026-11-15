import { randomInt } from 'node:crypto';

const tables = {
 ENT: 'recepciones',
 SAL: 'salidas_materia_prima',
 TRA: 'traslados'
};
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// The inventory writers hold the same company lock until the transaction ends.
export async function nextInventoryFolio(client, companyId, prefix) {
 const table = tables[prefix];
 if (!Object.hasOwn(tables, prefix)) throw new TypeError('Prefijo de inventario inválido.');

 for (;;) {
  const suffix = Array.from({length: 12}, () => alphabet[randomInt(alphabet.length)]).join('');
  const code = `${prefix}-${suffix.slice(0, 8)}-${suffix.slice(8)}`;
  const existing = await client.query(
   `SELECT 1 FROM ${table} WHERE empresa_id = $1 AND codigo = $2 LIMIT 1`,
   [companyId, code]
  );
  if (!existing.rowCount) return code;
 }
}
