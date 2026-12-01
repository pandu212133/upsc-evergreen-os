/**
 * Clean PDF & Image Extraction with multi-column reading order reconstruction,
 * structural PDF chrome filtering, and Tesseract.js OCR fallback.
 */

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

/**
 * Reconstructs reading order for 1- or 2-column PDFs by sorting x/y coordinates.
 */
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

export async function extractTextFromFile(
  file: File,
  onProgress?: (status: string) => void
): Promise<{ text: string; usedOcr: boolean }> {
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
    return { text: cleaned, usedOcr: true };
  }

  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    onProgress?.('Reading PDF pages...');
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const maxPages = Math.min(pdf.numPages, 15);
    const pageTexts: string[] = [];

    for (let i = 1; i <= maxPages; i++) {
      onProgress?.(`Extracting page ${i} of ${maxPages}...`);
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items = content.items as unknown as PdfTextItem[];
      const ordered = reconstructReadingOrder(items, viewport.width);
      pageTexts.push(ordered);
    }

    const combined = filterStructuralChrome(pageTexts.join('\n').split('\n')).join('\n');
    if (combined.length >= 120) {
      return { text: combined.slice(0, 35_000), usedOcr: false };
    }

    // OCR fallback for scanned PDFs
    onProgress?.('Scanned PDF detected — running Tesseract OCR on first 3 pages...');
    const ocrPages: string[] = [];
    const { createWorker } = await import('tesseract.js');
    const ocrWorker = await createWorker('eng');
    const ocrLimit = Math.min(pdf.numPages, 3);
    for (let i = 1; i <= ocrLimit; i++) {
      onProgress?.(`OCR scanning page ${i} of ${ocrLimit}...`);
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1.8 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, canvas, viewport }).promise;
        const {
          data: { text },
        } = await ocrWorker.recognize(canvas);
        ocrPages.push(text);
      }
    }
    await ocrWorker.terminate();
    return {
      text: filterStructuralChrome(ocrPages.join('\n').split('\n')).join('\n').slice(0, 35_000),
      usedOcr: true,
    };
  }

  // Plain text / Markdown
  const plain = await file.text();
  return { text: filterStructuralChrome(plain.split('\n')).join('\n').slice(0, 35_000), usedOcr: false };
}
