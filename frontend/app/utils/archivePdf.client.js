// Envía la misma copia que recibe la vista previa o la descarga.
export async function archiveGeneratedPdf(pdf, section) {
  if (!section || typeof window === 'undefined') return pdf;
  try {
    const response = await fetch('/api/documentos/pdf/' + encodeURIComponent(section), {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf', 'X-FastRestaurant-Request': '1' },
      body: pdf,
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('Archivo de PDF no disponible.');
  } catch {
    window.dispatchEvent(new Event('fastrestaurant:pdf-archive-failed'));
  }
  return pdf;
}
