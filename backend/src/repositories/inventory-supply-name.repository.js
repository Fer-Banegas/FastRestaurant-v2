/* Este archivo reúne las reglas para comparar nombres de insumos. */
import { ReceiptError } from '../services/inventory-receipt.validation.js';

/* Prepara los datos de disponible, insumo, nombre que usa esta operación. */
export async function assertAvailableSupplyName(client, company, name, exceptId = null, stockMode = 'bruto') {
 const duplicate = await client.query(
  `SELECT 1 FROM insumos
   WHERE empresa_id = $1 AND ($3::uuid IS NULL OR id <> $3) AND modalidad_stock = $4
     AND lower(btrim(regexp_replace(nombre, '[[:space:]]+', ' ', 'g')))
       = lower(btrim(regexp_replace($2, '[[:space:]]+', ' ', 'g')))
   LIMIT 1`,
  [company, name, exceptId, stockMode]
 );
 if (duplicate.rowCount) throw new ReceiptError(409, 'Ya existe un insumo creado con este nombre.');
}
