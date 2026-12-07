import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pdfFromImages } from '../../shared/raster-pdf.mjs';
import { archiveOrderDocument, isGeneratedRasterPdf, orderDocumentDirectory } from '../src/services/order-document-archive.js';

test('guarda exactamente el PDF original por apartado, mes y día local', async t => {
  const root = await mkdtemp(join(tmpdir(), 'fastrestaurant-documents-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const pages = [
    { width: 1, height: 1, bytes: new Uint8Array([255, 216, 255, 217]) },
    { width: 1, height: 1, pageSize: { width: 227, height: 90 }, bytes: new Uint8Array([255, 216, 255, 217]) },
  ];
  const pdf = Buffer.from(await pdfFromImages(pages).arrayBuffer());
  assert.equal(await isGeneratedRasterPdf(pdf), true);
  assert.equal(await isGeneratedRasterPdf(Buffer.from(pdf.toString('latin1').replace('/Type /Catalog', '/Type /Catalog /OpenAction 3 0 R'), 'latin1')), false);
  assert.equal(await isGeneratedRasterPdf(Buffer.from('texto')), false);

  const input = {
    companyId: 'c955202a-285f-4326-aef1-8879407251bf',
    branchId: '7c103f70-9ccd-4d4e-902c-2336006a23ff',
    date: new Date('2026-12-01T05:30:00Z'),
    timezone: 'America/Tegucigalpa',
    pdf,
  };
  for (const section of ['comandas', 'precuentas', 'comprobantes-internos-de-cobro',
    'cierres-de-caja', 'inventario-ingresos', 'inventario-bajas', 'inventario-transferencias',
    'inventario-salidas', 'inventario-proveedores', 'inventario-existencias', 'inventario-reportes']) {
    const folder = join(root, section, '2026-11', '30', input.companyId, input.branchId);
    const [first, repeated] = await Promise.all([
      archiveOrderDocument(root, { ...input, section }),
      archiveOrderDocument(root, { ...input, section }),
    ]);
    assert.equal(first, repeated);
    assert.match(first, /^[a-f0-9]{64}\.pdf$/);
    assert.deepEqual(await readFile(join(folder, first)), pdf);
    assert.deepEqual(await readdir(folder), [first]);
  }
  await assert.rejects(archiveOrderDocument(root, { ...input, section: '../otro' }), /inválido/);
  assert.throws(() => orderDocumentDirectory('carpeta-relativa'), /ruta absoluta/);
});
