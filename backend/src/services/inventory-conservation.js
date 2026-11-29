/* Este archivo reúne las reglas de conservación usadas para clasificar insumos. */
import { ReceiptError } from './inventory-receipt.validation.js';

export const conservationEnforced = () => process.env.INVENTORY_ENFORCE_CONSERVATION === 'true';

export function validConservationType(type) {
  return ['ambiente', 'refrigerado', 'congelado'].includes(type);
}

/* Valida los datos que corresponden a insumo. */
export function validateSupplyConservation(types) {
  if (!Array.isArray(types) || types.length < 1 || types.length > 3 ||
      new Set(types).size !== types.length || !types.every(validConservationType)) {
    throw new ReceiptError(400, 'Selecciona entre uno y tres tipos de conservación distintos.');
  }
  return [...types].sort();
}

export function compatibleConservation(locationType, supplyTypes) {
  return !conservationEnforced() || Boolean(locationType && supplyTypes?.includes(locationType));
}

/* Prepara los datos de error que usa esta operación. */
export function conservationError(product, location) {
  return !location.tipo_conservacion
    ? `Configura el tipo de conservación de «${location.nombre}».`
    : `«${product.nombre}» no tiene habilitado el tipo de conservación de «${location.nombre}».`;
}
