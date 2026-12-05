import type { PDFDocumentProxy } from 'pdfjs-dist';

type PdfJsModule = typeof import('pdfjs-dist/legacy/build/pdf.mjs');

let pdfJsPromise: Promise<PdfJsModule> | null = null;
const thumbnailCache = new Map<string, Promise<string | null>>();
const MAX_CACHE_ENTRIES = 100;

async function getPdfJs(): Promise<PdfJsModule> {
  if (!pdfJsPromise) {
    pdfJsPromise = Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ]).then(([pdfjs, workerModule]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;
      return pdfjs;
    });
  }
  return pdfJsPromise;
}

async function renderFirstPageToCanvas(
  source: { data: ArrayBuffer } | { url: string },
  maxDimension: number,
): Promise<HTMLCanvasElement> {
  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({
    ...source,
    disableAutoFetch: true,
    disableStream: true,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  });

  let pdfDoc: PDFDocumentProxy | null = null;
  try {
    pdfDoc = await loadingTask.promise;
    const page = await pdfDoc.getPage(1);
    try {
      const baseViewport = page.getViewport({ scale: 1 });
      const longestSide = Math.max(baseViewport.width, baseViewport.height, 1);
      const scale = Math.min(Math.max(maxDimension / longestSide, 0.25), 2.5);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));

      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) {
        throw new Error('Canvas 2D context unavailable');
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvas,
        canvasContext: ctx,
        viewport,
        background: '#ffffff',
      }).promise;

      return canvas;
    } finally {
      page.cleanup();
    }
  } finally {
    if (pdfDoc) {
      await pdfDoc.cleanup().catch(() => {});
    }
    await loadingTask.destroy().catch(() => {});
  }
}

/**
 * Generates a lightweight JPEG thumbnail File from page 1 of a local PDF File
 * before uploading, so stored task attachments carry a persistent thumbnail_url.
 */
export async function renderPdfFileThumbnailFile(file: File, maxDimension = 420): Promise<File | null> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) return null;

  try {
    const buffer = await file.arrayBuffer();
    const canvas = await renderFirstPageToCanvas({ data: buffer }, maxDimension);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/jpeg', 0.85);
    });
    if (!blob) return null;

    const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
    return new File([blob], `${baseName}_thumb.jpg`, { type: 'image/jpeg' });
  } catch (err) {
    console.warn('Failed to generate local PDF thumbnail:', err);
    return null;
  }
}

function normalizePdfCacheKey(rawUrl: string): string {
  try {
    const base =
      typeof window !== 'undefined' && window.location.origin && window.location.origin !== 'null'
        ? window.location.origin
        : 'https://media.jtrends.web.id';
    const parsed = new URL(rawUrl, base);
    if (parsed.hostname.endsWith('.supabase.co')) {
      return `${parsed.origin}${parsed.pathname}`;
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

/**
 * Renders page 1 of a remote PDF URL into a cached JPEG data URL.
 * Returns null gracefully if CORS blocks fetching or the PDF cannot be rendered.
 */
export function renderPdfUrlThumbnailDataUrl(url: string, maxDimension = 420): Promise<string | null> {
  if (!url) return Promise.resolve(null);

  const cacheKey = `${maxDimension}:${normalizePdfCacheKey(url)}`;
  const cached = thumbnailCache.get(cacheKey);
  if (cached) return cached;

  const task = (async () => {
    try {
      const canvas = await renderFirstPageToCanvas({ url }, maxDimension);
      return canvas.toDataURL('image/jpeg', 0.82);
    } catch {
      return null;
    }
  })();

  if (thumbnailCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = thumbnailCache.keys().next().value;
    if (oldestKey) thumbnailCache.delete(oldestKey);
  }
  thumbnailCache.set(cacheKey, task);
  return task;
}
