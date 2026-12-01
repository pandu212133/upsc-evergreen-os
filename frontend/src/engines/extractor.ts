/**
 * Full-PDF & Image Extraction Engine:
 * - Processes 100% of pages (no silent 15-page or 3-page cap)
 * - Per-page text extraction with automatic Tesseract.js OCR fallback on scanned pages
 * - Multi-column reading order reconstruction & structural chrome filtering
 * - Page-referenced chunking for complete AI synthesis & explicit coverage reporting
 */

export interface PageExtractionResult {
  pageNumber: number;
  text: string;
  method: 'text' | 'ocr' | 'failed';
  error?: string;
}

export interface DocumentChunk {
  index: number;
  startPage: number;
  endPage: number;
  text: string;
}

export interface CoverageReport {
  totalPages: number;
  textPages: number;
  ocrPages: number;
  failedPages: number[];
  totalChars: number;
  coveragePct: number;
}

export function filterStructuralChrome(lines: string[]): string[] {
  return lines
    .map((l) => l.replace(/[\u0000-\u001F\u007F]/g, '').trim())
    .filter((l) => {
      if (l.length < 3) return false;
      if (/^page\s+\d+(\s+of\s+\d+)?$/i.test(l)) return false;
      if (/^\d{1,4}$/.test(l)) return false;
      if (/^https?:\/\/\S+$/i.test(l)) return false;
      if (/^(copyright|all rights reserved|www\.)/i.test(l)) return false;
      return true;
    });
}

interface PdfTextItem {
  str: string;
  transform: number[];
}

export function reconstructReadingOrder(items: PdfTextItem[], pageWidth: number): string {
  const midpoint = pageWidth / 2;
  const leftCol: Array<{ x: number; y: number; text: string }> = [];
  const rightCol: Array<{ x: number; y: number; text: string }> = [];
  let hasTwoColumns = false;

  for (const item of items) {
    const text = item.str.trim();
    if (!text) continue;
    const x = item.transform[4];
    const y = item.transform[5];
    if (x > midpoint + 20) {
      rightCol.push({ x, y, text });
      hasTwoColumns = true;
    } else {
      leftCol.push({ x, y, text });
    }
  }

  const sortCol = (col: Array<{ x: number; y: number; text: string }>) =>
    col.sort((a, b) => (Math.abs(b.y - a.y) > 4 ? b.y - a.y : a.x - b.x)).map((c) => c.text);

  if (!hasTwoColumns || rightCol.length < 5) {
    return sortCol([...leftCol, ...rightCol]).join(' ');
  }

  return [...sortCol(leftCol), '\n', ...sortCol(rightCol)].join(' ');
}

export function chunkDocumentPages(
  pages: PageExtractionResult[],
  maxCharsPerChunk = 10_000
): DocumentChunk[] {
  const chunks: DocumentChunk[] = [];
  let currentText = '';
  let startPage = 1;
  let endPage = 1;

  for (const page of pages) {
    if (page.method === 'failed' || !page.text.trim()) continue;
    const labeled = `[Page ${page.pageNumber} (${page.method.toUpperCase()})]\n${page.text.trim()}\n\n`;

    if (currentText.length > 0 && currentText.length + labeled.length > maxCharsPerChunk) {
      chunks.push({
        index: chunks.length,
        startPage,
        endPage,
        text: currentText.trim(),
      });
      currentText = labeled;
      startPage = page.pageNumber;
      endPage = page.pageNumber;
    } else {
      if (currentText.length === 0) {
        startPage = page.pageNumber;
      }
      currentText += labeled;
      endPage = page.pageNumber;
    }
  }

  if (currentText.trim().length > 0) {
    chunks.push({
      index: chunks.length,
      startPage,
      endPage,
      text: currentText.trim(),
    });
  }

  return chunks;
}

export function buildCoverageReport(pages: PageExtractionResult[]): CoverageReport {
  const totalPages = pages.length;
  const textPages = pages.filter((p) => p.method === 'text').length;
  const ocrPages = pages.filter((p) => p.method === 'ocr').length;
  const failedPages = pages.filter((p) => p.method === 'failed').map((p) => p.pageNumber);
  const totalChars = pages.reduce((sum, p) => sum + p.text.length, 0);
  const succeeded = textPages + ocrPages;
  const coveragePct = totalPages > 0 ? Math.round((succeeded / totalPages) * 100) : 0;

  return { totalPages, textPages, ocrPages, failedPages, totalChars, coveragePct };
}

export async function extractFullDocument(
  file: File,
  onProgress?: (status: string) => void
): Promise<{
  pages: PageExtractionResult[];
  chunks: DocumentChunk[];
  coverage: CoverageReport;
  fullText: string;
}> {
  const isImage = file.type.startsWith('image/');
  if (isImage) {
    onProgress?.('Running Tesseract OCR on image...');
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker('eng');
    const {
      data: { text },
    } = await worker.recognize(file);
    await worker.terminate();
    const cleaned = filterStructuralChrome(text.split('\n')).join('\n');
    const pages: PageExtractionResult[] = [{ pageNumber: 1, text: cleaned, method: 'ocr' }];
    return {
      pages,
      chunks: chunkDocumentPages(pages),
      coverage: buildCoverageReport(pages),
      fullText: cleaned,
    };
  }

  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    onProgress?.('Loading PDF document...');
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const totalPages = pdf.numPages;
    const pages: PageExtractionResult[] = [];
    let ocrWorker: Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>> | null = null;

    for (let i = 1; i <= totalPages; i++) {
      onProgress?.(`Processing page ${i} of ${totalPages}...`);
      try {
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent();
        const items = content.items as unknown as PdfTextItem[];
        const ordered = filterStructuralChrome(reconstructReadingOrder(items, viewport.width).split('\n')).join('\n');

        if (ordered.length >= 40) {
          pages.push({ pageNumber: i, text: ordered, method: 'text' });
        } else {
          onProgress?.(`Scanned page ${i}/${totalPages} — running OCR...`);
          if (!ocrWorker) {
            const { createWorker } = await import('tesseract.js');
            ocrWorker = await createWorker('eng');
          }
          const renderViewport = page.getViewport({ scale: 1.75 });
          const canvas = document.createElement('canvas');
          canvas.width = renderViewport.width;
          canvas.height = renderViewport.height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({ canvasContext: ctx, canvas, viewport: renderViewport }).promise;
            const {
              data: { text },
            } = await ocrWorker.recognize(canvas);
            const ocrClean = filterStructuralChrome(text.split('\n')).join('\n');
            pages.push({ pageNumber: i, text: ocrClean, method: 'ocr' });
          } else {
            pages.push({ pageNumber: i, text: ordered, method: 'failed', error: 'Canvas context unavailable' });
          }
        }
      } catch (err) {
        pages.push({
          pageNumber: i,
          text: '',
          method: 'failed',
          error: (err as Error).message,
        });
      }
    }

    if (ocrWorker) {
      await ocrWorker.terminate();
    }

    const chunks = chunkDocumentPages(pages);
    return {
      pages,
      chunks,
      coverage: buildCoverageReport(pages),
      fullText: pages.map((p) => `[Page ${p.pageNumber}]\n${p.text}`).join('\n\n'),
    };
  }

  // Plain text / Markdown
  const plain = filterStructuralChrome((await file.text()).split('\n')).join('\n');
  const pages: PageExtractionResult[] = [{ pageNumber: 1, text: plain, method: 'text' }];
  return {
    pages,
    chunks: chunkDocumentPages(pages),
    coverage: buildCoverageReport(pages),
    fullText: plain,
  };
}
