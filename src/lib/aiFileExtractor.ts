export type AiAttachmentKind = 'image' | 'pdf' | 'spreadsheet' | 'document' | 'text';

export interface AiExtractedAttachment {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  kind: AiAttachmentKind;
  summary: string;
  extractedText: string;
  base64Data?: string;
  previewUrl?: string;
}

export interface AiChatAttachmentMeta {
  name: string;
  kind: AiAttachmentKind;
  mimeType: string;
  size: number;
  summary: string;
}

const MAX_EXTRACTED_CHARS_PER_FILE = 60_000;
const MAX_INLINE_PDF_BYTES = 4_500_000;
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024;

let pdfJsPromise: Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')> | null = null;

async function getPdfJs() {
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

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function compressOrReadImage(
  file: File
): Promise<{ base64Data: string; mimeType: string; previewUrl: string }> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error(`Gagal membaca gambar ${file.name}`));
    reader.readAsDataURL(file);
  });

  // In non-DOM/test environments or small images <= 900KB, return directly
  if (typeof Image === 'undefined' || typeof document === 'undefined' || file.size <= 900_000) {
    const comma = rawUrl.indexOf(',');
    return {
      base64Data: comma >= 0 ? rawUrl.slice(comma + 1) : rawUrl,
      mimeType: file.type || 'image/png',
      previewUrl: rawUrl,
    };
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = rawUrl;
    });
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2d ctx');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const outMime = file.type === 'image/png' && file.size < 2_000_000 ? 'image/png' : 'image/jpeg';
    const dataUrl = canvas.toDataURL(outMime, 0.86);
    const comma = dataUrl.indexOf(',');
    return {
      base64Data: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl,
      mimeType: outMime,
      previewUrl: dataUrl,
    };
  } catch {
    const comma = rawUrl.indexOf(',');
    return {
      base64Data: comma >= 0 ? rawUrl.slice(comma + 1) : rawUrl,
      mimeType: file.type || 'image/png',
      previewUrl: rawUrl,
    };
  }
}

async function extractPdfContent(file: File, buffer: ArrayBuffer): Promise<{ text: string; pages: number }> {
  try {
    const pdfjs = await getPdfJs();
    const doc = await pdfjs.getDocument({
      data: new Uint8Array(buffer.slice(0)),
      disableAutoFetch: true,
      disableStream: true,
      verbosity: pdfjs.VerbosityLevel.ERRORS,
    }).promise;

    const totalPages = doc.numPages || 0;
    const maxPagesToParse = Math.min(totalPages, 60);
    const chunks: string[] = [];
    let totalChars = 0;

    for (let p = 1; p <= maxPagesToParse; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const pageText = (tc.items || [])
        .map((item: any) => (typeof item?.str === 'string' ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (pageText) {
        const block = `--- Halaman ${p} ---\n${pageText}`;
        chunks.push(block);
        totalChars += block.length;
        if (totalChars >= MAX_EXTRACTED_CHARS_PER_FILE) break;
      }
      page.cleanup();
    }
    const destroyableDoc = doc as unknown as { destroy?: () => Promise<void>; cleanup?: () => void };
    if (typeof destroyableDoc.destroy === 'function') {
      await destroyableDoc.destroy().catch(() => {});
    } else {
      destroyableDoc.cleanup?.();
    }

    return {
      text: chunks.join('\n\n').slice(0, MAX_EXTRACTED_CHARS_PER_FILE),
      pages: totalPages,
    };
  } catch (err) {
    console.warn(`[aiFileExtractor] PDF text extraction fallback for ${file.name}:`, err);
    return { text: '', pages: 0 };
  }
}

async function extractSpreadsheetContent(file: File, buffer: ArrayBuffer): Promise<{ text: string; sheets: number }> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || file.type === 'text/csv') {
    const raw = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
    return {
      text: raw.slice(0, MAX_EXTRACTED_CHARS_PER_FILE),
      sheets: 1,
    };
  }

  try {
    const ExcelJSModule = await import('exceljs');
    const ExcelJS = (ExcelJSModule as any).default || ExcelJSModule;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);

    const sections: string[] = [];
    let totalChars = 0;

    wb.eachSheet((sheet: any) => {
      if (totalChars >= MAX_EXTRACTED_CHARS_PER_FILE) return;
      const rows: string[] = [];
      const rowLimit = Math.min(sheet.rowCount || 0, 500);
      for (let r = 1; r <= rowLimit; r++) {
        const row = sheet.getRow(r);
        const vals: string[] = [];
        row.eachCell({ includeEmpty: false }, (cell: any, colNum: number) => {
          while (vals.length < colNum - 1) vals.push('');
          let v = cell.value;
          if (v && typeof v === 'object') {
            if ('result' in v) v = v.result;
            else if ('richText' in v && Array.isArray(v.richText)) {
              v = v.richText.map((rt: any) => rt?.text || '').join('');
            } else if ('text' in v) v = v.text;
          }
          vals.push(String(v ?? '').replace(/\s+/g, ' ').trim());
        });
        if (vals.some(Boolean)) {
          rows.push(`| ${vals.join(' | ')} |`);
        }
      }
      if (rows.length > 0) {
        const sec = `### Sheet: ${sheet.name} (${sheet.rowCount} baris)\n${rows.join('\n')}`;
        sections.push(sec);
        totalChars += sec.length;
      }
    });

    return {
      text: sections.join('\n\n').slice(0, MAX_EXTRACTED_CHARS_PER_FILE),
      sheets: wb.worksheets?.length || 1,
    };
  } catch (err) {
    console.warn(`[aiFileExtractor] Spreadsheet parse fallback for ${file.name}:`, err);
    return { text: '', sheets: 0 };
  }
}

/**
 * Pure browser ZIP reader to extract `word/document.xml` from `.docx` files
 * using standard DecompressionStream (no external dependency or backend upload).
 */
async function extractDocxText(buffer: ArrayBuffer): Promise<string> {
  try {
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    let offset = 0;

    while (offset + 30 < bytes.length) {
      const sig = view.getUint32(offset, true);
      if (sig !== 0x04034b50) break; // ZIP local file header signature
      const compression = view.getUint16(offset + 8, true);
      const compSize = view.getUint32(offset + 18, true);
      const nameLen = view.getUint16(offset + 26, true);
      const extraLen = view.getUint16(offset + 28, true);
      const nameBytes = bytes.subarray(offset + 30, offset + 30 + nameLen);
      const entryName = new TextDecoder('utf-8').decode(nameBytes);
      const dataStart = offset + 30 + nameLen + extraLen;
      const dataEnd = Math.min(bytes.length, dataStart + compSize);

      if (entryName === 'word/document.xml') {
        const payload = bytes.subarray(dataStart, dataEnd);
        let xmlText = '';
        if (compression === 0) {
          xmlText = new TextDecoder('utf-8').decode(payload);
        } else if (compression === 8 && typeof DecompressionStream !== 'undefined') {
          const ds = new DecompressionStream('deflate-raw');
          const stream = new Blob([payload]).stream().pipeThrough(ds);
          xmlText = await new Response(stream).text();
        }
        if (xmlText) {
          return xmlText
            .replace(/<\/w:p>/g, '\n')
            .replace(/<\/w:tr>/g, '\n')
            .replace(/<w:tab\/>/g, '\t')
            .replace(/<[^>]+>/g, '')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
            .replace(/[ \t]+/g, ' ')
            .replace(/\n\s*\n+/g, '\n')
            .trim()
            .slice(0, MAX_EXTRACTED_CHARS_PER_FILE);
        }
        break;
      }

      if (compSize === 0 && (view.getUint16(offset + 6, true) & 0x08) !== 0) {
        break; // data descriptor ZIP not expected for small DOCX, bail cleanly
      }
      offset = dataEnd;
    }
  } catch {
    // ignore malformed zip
  }
  return '';
}

export async function extractAiAttachment(file: File): Promise<AiExtractedAttachment> {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(`Ukuran file "${file.name}" melebihi batas 15 MB.`);
  }

  const lower = file.name.toLowerCase();
  const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  // 1. Images (Vision multimodal)
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(lower)) {
    const img = await compressOrReadImage(file);
    return {
      id,
      name: file.name,
      size: file.size,
      mimeType: img.mimeType,
      kind: 'image',
      summary: `Gambar (${Math.max(1, Math.round(file.size / 1024))} KB)`,
      extractedText: '',
      base64Data: img.base64Data,
      previewUrl: img.previewUrl,
    };
  }

  const buffer = await file.arrayBuffer();

  // 2. PDF (skip redundant binary inlineData when dense text extraction succeeds to save 50-80% tokens & avoid double Gemini/DeepSeek billing)
  if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
    const { text, pages } = await extractPdfContent(file, buffer);
    const trimmedLen = text.trim().length;
    const minExpectedText = Math.max(120, pages * 40);
    const needsVisualFallback = trimmedLen < minExpectedText;
    const includeInlinePdf = needsVisualFallback && file.size <= MAX_INLINE_PDF_BYTES;
    return {
      id,
      name: file.name,
      size: file.size,
      mimeType: 'application/pdf',
      kind: 'pdf',
      summary: pages > 0 ? `PDF • ${pages} halaman` : 'PDF dokumen',
      extractedText: text,
      ...(includeInlinePdf ? { base64Data: arrayBufferToBase64(buffer) } : {}),
    };
  }

  // 3. Excel & CSV
  if (/\.(xlsx|xls|csv|tsv)$/i.test(lower) || file.type.includes('spreadsheet') || file.type === 'text/csv') {
    const { text, sheets } = await extractSpreadsheetContent(file, buffer);
    return {
      id,
      name: file.name,
      size: file.size,
      mimeType: file.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      kind: 'spreadsheet',
      summary: sheets > 1 ? `Spreadsheet • ${sheets} sheet` : 'Tabel / Spreadsheet',
      extractedText: text,
    };
  }

  // 4. Word DOCX
  if (lower.endsWith('.docx') || file.type.includes('wordprocessingml')) {
    const docText = await extractDocxText(buffer);
    return {
      id,
      name: file.name,
      size: file.size,
      mimeType: file.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      kind: 'document',
      summary: docText ? 'Dokumen Word' : 'Dokumen Word (biner)',
      extractedText: docText,
    };
  }

  // 5. Plain text, Markdown, JSON, Code, XML, HTML, Logs
  const text = new TextDecoder('utf-8', { fatal: false })
    .decode(buffer)
    .slice(0, MAX_EXTRACTED_CHARS_PER_FILE);

  return {
    id,
    name: file.name,
    size: file.size,
    mimeType: file.type || 'text/plain',
    kind: 'text',
    summary: `Teks • ${Math.max(1, Math.round(file.size / 1024))} KB`,
    extractedText: text,
  };
}

export function buildAttachedFilesContextBlock(attachments: AiExtractedAttachment[]): string {
  if (!attachments || attachments.length === 0) return '';
  const blocks: string[] = [
    `[USER ATTACHED FILES (${attachments.length} file${attachments.length > 1 ? 's' : ''}) — ANALYZE ALL OF THEM THOROUGHLY]:`,
  ];

  attachments.forEach((att, idx) => {
    blocks.push(`\n### File #${idx + 1}: ${att.name} (${att.kind.toUpperCase()} • ${att.summary})`);
    if (att.extractedText && att.extractedText.trim()) {
      blocks.push(att.extractedText.trim());
    } else if (att.kind === 'image') {
      blocks.push('(Gambar terlampir secara visual melalui multimodal attachment — periksa isi gambar ini dengan cermat).');
    } else if (att.kind === 'pdf') {
      blocks.push('(PDF terlampir secara visual/biner untuk dibaca langsung).');
    } else {
      blocks.push('(File terlampir namun konten teksnya kosong/biner).');
    }
  });

  return blocks.join('\n');
}
