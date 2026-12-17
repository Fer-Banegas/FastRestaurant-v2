export const customerNameLimit = 70;
export const customerNameError = 'El nombre admite hasta 70 caracteres y debe ingresarse sin números.';

export function isCustomerName(nombre) {
  if (typeof nombre !== 'string' || nombre.length > customerNameLimit) {
    return false;
  }
  // La categoría Unicode N también detecta números escritos con otros alfabetos.
  return !/\p{N}/u.test(nombre);
}

export function sanitizeCustomerName(nombre) {
  const nombreSinNumeros = nombre.replace(/\p{N}/gu, '');
  return nombreSinNumeros.slice(0, customerNameLimit);
}
