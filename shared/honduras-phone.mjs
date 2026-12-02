export const hondurasPhonePattern = '[2389][0-9]{7}';
const hondurasPhone = new RegExp(`^${hondurasPhonePattern}$`);
export const hondurasPhoneError = 'Ingresa 8 dígitos. El número debe comenzar con 2, 3, 8 o 9.';

export function isHondurasPhone(value) {
  return typeof value === 'string' && value.length === 8 && hondurasPhone.test(value);
}

export function sanitizeHondurasPhone(value) {
  const digits = value.replace(/\D/g, '');
  return /^[2389]/.test(digits) ? digits.slice(0, 8) : '';
}
