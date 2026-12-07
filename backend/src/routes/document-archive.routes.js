import { hasCapability } from '../config/database-profile.js';
import express from 'express';
import { requireSession } from '../middleware/auth.js';
import {
  archiveOrderDocument, documentArchiveLimit, documentArchiveSections, isArchivePdf, isGeneratedRasterPdf, orderDocumentDirectory,
} from '../services/order-document-archive.js';

const router = express.Router();
const pdfBody = express.raw({ type: 'application/pdf', limit: documentArchiveLimit, inflate: false });
let windowStart = 0;
let windowBytes = 0;
const windowUsers = new Map();

router.post('/:section', requireSession, (req, res, next) => {
  if (!hasCapability('pdf-archive')
    || req.get('X-FastRestaurant-Request') !== '1' || !req.is('application/pdf')
    || req.get('Sec-Fetch-Site') === 'cross-site') {
    return res.status(403).json({ message: 'El archivo de PDF no está disponible en esta sesión.' });
  }
  const { section } = req.params;
  const permissions = Object.hasOwn(documentArchiveSections, section) && documentArchiveSections[section];
  if (!permissions || !permissions.some(permission => req.session.branch.permisos.includes(permission))) {
    return res.status(403).json({ message: 'No tienes permiso para archivar este documento.' });
  }
  next();
}, pdfBody, async (req, res) => {
  if (!isArchivePdf(req.body)) return res.status(400).json({ message: 'PDF inválido.' });
  const date = new Date();
  if (date.getTime() - windowStart >= 60000) {
    windowStart = date.getTime();
    windowBytes = 0;
    windowUsers.clear();
  }
  const { empresa_id: companyId, sucursal_id: branchId, usuario_id: userId, branch } = req.session;
  const userCount = windowUsers.get(userId) ?? 0;
  if (userCount >= 20 || windowBytes + req.body.length > 60 * 1024 * 1024) {
    return res.status(429).json({ message: 'Se alcanzó el límite temporal de archivo de PDF.' });
  }
  windowUsers.set(userId, userCount + 1);
  windowBytes += req.body.length;
  if (!await isGeneratedRasterPdf(req.body)) return res.status(400).json({ message: 'El PDF no coincide con el formato de FastRestaurant.' });
  try {
    await archiveOrderDocument(orderDocumentDirectory(process.env.FASTRESTAURANT_DOCUMENT_ARCHIVE_DIR), {
      section: req.params.section, companyId, branchId, date, timezone: branch.zona_horaria, pdf: req.body,
    });
    res.status(204).end();
  } catch {
    console.error('No se pudo guardar una copia de PDF.');
    res.status(503).json({ message: 'No se pudo guardar la copia del PDF en el servidor.' });
  }
});

export default router;
