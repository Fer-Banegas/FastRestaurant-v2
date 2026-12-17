export const hondurasPhonePattern = '[2389][0-9]{7}';
const patronTelefonoCompleto = new RegExp(`^${hondurasPhonePattern}$`);
export const hondurasPhoneError = 'Ingresa 8 dígitos. El número debe comenzar con 2, 3, 8 o 9.';

export function isHondurasPhone(telefono) {
  if (typeof telefono !== 'string' || telefono.length !== 8) {
    return false;
  }
  return patronTelefonoCompleto.test(telefono);
}

export function sanitizeHondurasPhone(telefono) {
  const digitos = telefono.replace(/\D/g, '');
  if (!/^[2389]/.test(digitos)) {
    return '';
  }
  return digitos.slice(0, 8);
}
