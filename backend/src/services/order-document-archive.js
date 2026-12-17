import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pdfFromImages } from '../../../shared/raster-pdf.mjs';

const localDirectory = fileURLToPath(new URL('../../../documentos-operativos/', import.meta.url));
const pdfHeader = Buffer.from('%PDF-1.4\n%FastRestaurant preview\n');
export const documentArchiveLimit = 15 * 1024 * 1024;
const orderPermissions = ['pedidos.ver_propios', 'pedidos.ver_sucursal'];
const cashierPermissions = ['dashboard.finanzas.ver'];
const inventoryPermissions = ['inventario.ver'];
export const documentArchiveSections = Object.freeze({
  comandas: orderPermissions,
  precuentas: orderPermissions,
  'comprobantes-internos-de-cobro': cashierPermissions,
  'cierres-de-caja': cashierPermissions,
  'inventario-ingresos': inventoryPermissions,
  'inventario-bajas': inventoryPermissions,
  'inventario-transferencias': inventoryPermissions,
  'inventario-salidas': inventoryPermissions,
  'inventario-proveedores': inventoryPermissions,
  'inventario-existencias': inventoryPermissions,
  'inventario-reportes': inventoryPermissions,
});

export function orderDocumentDirectory(configuredDirectory) {
  if (configuredDirectory && !isAbsolute(configuredDirectory)) {
    throw new Error('FASTRESTAURANT_DOCUMENT_ARCHIVE_DIR debe ser una ruta absoluta.');
  }
  return configuredDirectory || localDirectory;
}

export function isArchivePdf(pdf) {
  return Buffer.isBuffer(pdf) && pdf.length <= documentArchiveLimit
    && pdf.subarray(0, pdfHeader.length).equals(pdfHeader)
    && pdf.subarray(-6).equals(Buffer.from('%%EOF\n'));
}

export async function isGeneratedRasterPdf(pdf) {
  if (!isArchivePdf(pdf)) return false;
  // Reconstruye el PDF rasterizado y exige igualdad exacta. Los JPEG se copian;
  // el servidor no interpreta documentos arbitrarios ni incorpora acciones PDF.
  const source = pdf.toString('latin1');
  const descriptors = /<< \/Type \/Page \/Parent 2 0 R \/MediaBox \[0 0 (\d{1,5}) (\d{1,5})\] [^\n]+\nendobj\n\d+ 0 obj\n<< \/Type \/XObject \/Subtype \/Image \/Width (\d{1,5}) \/Height (\d{1,5}) \/ColorSpace \/DeviceRGB \/BitsPerComponent 8 \/Filter \/DCTDecode \/Length (\d{1,8}) >>\nstream\n/g;
  const images = [];
  let match;
  while ((match = descriptors.exec(source))) {
    if (images.length === 250) return false;
    const [, pageWidth, pageHeight, width, height, length] = match.map(Number);
    const start = descriptors.lastIndex;
    const end = start + length;
    if (!pageWidth || !pageHeight || !width || !height || length < 4 || end > pdf.length
      || pdf.readUInt16BE(start) !== 0xffd8 || pdf.readUInt16BE(end - 2) !== 0xffd9) return false;
    images.push({ width, height, pageSize: { width: pageWidth, height: pageHeight }, bytes: pdf.subarray(start, end) });
    descriptors.lastIndex = end;
  }
  return images.length > 0 && pdf.equals(Buffer.from(await pdfFromImages(images).arrayBuffer()));
}

export async function archiveOrderDocument(root, { section, companyId, branchId, date, timezone, pdf }) {
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (!Object.hasOwn(documentArchiveSections, section) || !uuid.test(companyId) || !uuid.test(branchId) || !isArchivePdf(pdf)) {
    throw new Error('Documento archivado inválido.');
  }
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const datePart = type => parts.find(part => part.type === type).value;
  const directory = join(root, section, `${datePart('year')}-${datePart('month')}`, datePart('day'), companyId, branchId);
  const digest = createHash('sha256').update(pdf).digest('hex');
  const name = `${digest}.pdf`;
  const temporary = join(directory, `.${randomUUID()}.partial`);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  try {
    await writeFile(temporary, pdf, { mode: 0o600, flag: 'wx' });
    // Publica bytes completos sin reemplazar la copia ni exponer escrituras parciales.
    await link(temporary, join(directory, name));
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
  return name;
}
