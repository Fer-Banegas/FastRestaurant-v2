export const customerNameLimit = 70;
export const customerNameError = 'El nombre admite hasta 70 caracteres y debe ingresarse sin números.';

export function isCustomerName(value) {
  return typeof value === 'string' && value.length <= customerNameLimit && !/\p{N}/u.test(value);
}

export function sanitizeCustomerName(value) {
  return value.replace(/\p{N}/gu, '').slice(0, customerNameLimit);
}
