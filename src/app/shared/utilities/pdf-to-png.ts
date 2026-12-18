/**
 * Turns a generated PDF into one PNG image (pages stacked top to bottom) with pdf.js.
 * Loaded on demand; the worker file is served from /pdfjs/ and cached by the service worker,
 * so it also works offline.
 */
export async function pdfToPng(pdfBlob: Blob, scale = 2.5): Promise<Blob> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
  const data = new Uint8Array(await pdfBlob.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  try {
    const pages: HTMLCanvasElement[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      pages.push(canvas);
    }
    const gap = pages.length > 1 ? Math.round(12 * scale) : 0;
    const out = document.createElement('canvas');
    out.width = Math.max(...pages.map((c) => c.width));
    out.height = pages.reduce((s, c) => s + c.height, 0) + gap * (pages.length - 1);
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = '#e5e9ef';
    ctx.fillRect(0, 0, out.width, out.height);
    let y = 0;
    for (const c of pages) {
      ctx.drawImage(c, 0, y);
      y += c.height + gap;
    }
    return await new Promise<Blob>((resolve, reject) =>
      out.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png'),
    );
  } finally {
    await pdf.destroy();
  }
}
