/* Este archivo reúne la validación del tamaño y formato de los comprobantes de pago. */
import { ReceiptError } from './inventory-receipt.validation.js';

const maxBytes = 5 * 1024 * 1024;
const formats = {
  png: { type: 'image/png', signature: Buffer.from('89504e470d0a1a0a', 'hex') },
  jpg: { type: 'image/jpeg', signature: Buffer.from('ffd8ff', 'hex') },
  jpeg: { type: 'image/jpeg', signature: Buffer.from('ffd8ff', 'hex') },
  pdf: { type: 'application/pdf', signature: Buffer.from('%PDF-') },
};

/* Comprueba la extensión, el tamaño y la firma del archivo antes de guardarlo. */
export function validateTransferAttachment(attachment) {
  if (attachment === undefined) return null;
  const { name, data } = attachment ?? {};
  const extension = typeof name === 'string' ? /\.(png|jpe?g|pdf)$/i.exec(name)?.[1].toLowerCase() : null;
  if (!extension || name.length > 180 || /[\u0000-\u001f\u007f/\\]/u.test(name)
      || Buffer.from(name).toString() !== name || typeof data !== 'string'
      || data.length > Math.ceil(maxBytes / 3) * 4 || data.length % 4 !== 0
      || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
    throw new ReceiptError(400, 'Selecciona un comprobante PNG, JPG o PDF de hasta 5 MB.');
  }
  const { type, signature } = formats[extension];
  const content = Buffer.from(data, 'base64');
  if (content.length > maxBytes || content.toString('base64') !== data
      || !content.subarray(0, signature.length).equals(signature)) {
    throw new ReceiptError(400, 'El tamaño o el formato del comprobante no es válido.');
  }
  return { name, type, content };
}
