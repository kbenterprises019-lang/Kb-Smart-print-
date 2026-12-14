import { readSpreadsheetFile } from './spreadsheetXlsx';

let pdfjsPromise: Promise<typeof import('pdfjs-dist/legacy/build/pdf.mjs')> | null = null;

async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs').then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
        import.meta.url
      ).toString();
      return lib;
    });
  }
  return pdfjsPromise;
}

export interface InspectedDocument {
  kind: 'pdf' | 'image' | 'word' | 'excel' | 'powerpoint' | 'other';
  totalPages: number;
  detectedOrientation: 'portrait' | 'landscape';
  previewTextLines?: string[];
  previewTableRows?: string[][];
  previewSlides?: string[];
  imageUrl?: string;
}

const MAX_IN_MEMORY_INSPECT_BYTES = 50 * 1024 * 1024; // 50 MB browser RAM safety guard

export async function inspectUploadedFile(file: File): Promise<InspectedDocument> {
  const lower = file.name.toLowerCase();

  // For large files (50 MB – 1 GB), avoid loading the entire file into browser RAM for JS parsing.
  if (file.size > MAX_IN_MEMORY_INSPECT_BYTES) {
    const kind: InspectedDocument['kind'] =
      lower.endsWith('.pdf') || file.type === 'application/pdf'
        ? 'pdf'
        : file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/.test(lower)
          ? 'image'
          : lower.endsWith('.docx') || lower.endsWith('.doc')
            ? 'word'
            : lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')
              ? 'excel'
              : lower.endsWith('.pptx') || lower.endsWith('.ppt')
                ? 'powerpoint'
                : 'other';
    return {
      kind,
      totalPages: 1,
      detectedOrientation: kind === 'powerpoint' ? 'landscape' : 'portrait',
      previewTextLines: [
        `Large file (${(file.size / (1024 * 1024)).toFixed(1)} MB) ready for 1 GB chunked upload. Please verify page count before checkout.`,
      ],
    };
  }

  // 1. PDF inspection with exact page count and page-1 orientation
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    try {
      const [{ PDFDocument }, buf] = await Promise.all([import('pdf-lib'), file.arrayBuffer()]);
      const pdfDoc = await PDFDocument.load(buf, { ignoreEncryption: true });
      const pages = pdfDoc.getPages();
      const totalPages = Math.max(1, pages.length);
      let detectedOrientation: 'portrait' | 'landscape' = 'portrait';
      if (pages[0]) {
        const { width, height } = pages[0].getSize();
        const rot = pages[0].getRotation().angle % 360;
        const effectiveW = rot === 90 || rot === 270 ? height : width;
        const effectiveH = rot === 90 || rot === 270 ? width : height;
        detectedOrientation = effectiveW > effectiveH ? 'landscape' : 'portrait';
      }
      return { kind: 'pdf', totalPages, detectedOrientation };
    } catch {
      return { kind: 'pdf', totalPages: 1, detectedOrientation: 'portrait' };
    }
  }

  // 2. Image inspection with natural dimensions
  if (file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/.test(lower)) {
    const imageUrl = URL.createObjectURL(file);
    const detectedOrientation = await new Promise<'portrait' | 'landscape'>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img.naturalWidth > img.naturalHeight ? 'landscape' : 'portrait');
      img.onerror = () => resolve('portrait');
      img.src = imageUrl;
    });
    return { kind: 'image', totalPages: 1, detectedOrientation, imageUrl };
  }

  // 3. Word (.docx / .doc) inspection using mammoth safe text extraction
  if (lower.endsWith('.docx') || lower.endsWith('.doc')) {
    try {
      const [mammothMod, buf] = await Promise.all([import('mammoth'), file.arrayBuffer()]);
      const mammoth = mammothMod.default || mammothMod;
      const result = await mammoth.extractRawText({ arrayBuffer: buf });
      const rawText = result.value || '';
      const words = rawText.trim().split(/\s+/).filter(Boolean).length;
      const estimatedPages = Math.max(1, Math.ceil(words / 380));
      const lines = rawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 40);
      return {
        kind: 'word',
        totalPages: estimatedPages,
        detectedOrientation: 'portrait',
        previewTextLines:
          lines.length > 0
            ? lines
            : ['Word document loaded. Exact layout will be preserved during printing.'],
      };
    } catch {
      return {
        kind: 'word',
        totalPages: 1,
        detectedOrientation: 'portrait',
        previewTextLines: ['Legacy Word document (.doc) ready for print spooling.'],
      };
    }
  }

  // 4. Excel (.xlsx / .xls / .csv) inspection using safe OpenXML reader
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    try {
      const { rows, sheetCount } = await readSpreadsheetFile(file);
      const cleanRows = rows.slice(0, 20).map((r) => r.slice(0, 8));
      const maxCols = cleanRows.reduce((m, r) => Math.max(m, r.length), 1);
      const estimatedPages = Math.max(sheetCount, Math.ceil(rows.length / 45));
      return {
        kind: 'excel',
        totalPages: Math.max(1, estimatedPages),
        detectedOrientation: maxCols > 6 ? 'landscape' : 'portrait',
        previewTableRows: cleanRows,
      };
    } catch {
      return {
        kind: 'excel',
        totalPages: 1,
        detectedOrientation: 'landscape',
        previewTableRows: [['Spreadsheet ready for printing']],
      };
    }
  }

  // 5. PowerPoint (.pptx / .ppt) inspection using JSZip
  if (lower.endsWith('.pptx') || lower.endsWith('.ppt')) {
    try {
      const [jszipMod, buf] = await Promise.all([import('jszip'), file.arrayBuffer()]);
      const JSZip = jszipMod.default || jszipMod;
      const zip = await JSZip.loadAsync(buf);
      const slidePaths = Object.keys(zip.files)
        .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
        .sort((a, b) => {
          const na = Number(a.match(/slide(\d+)/)?.[1] || 0);
          const nb = Number(b.match(/slide(\d+)/)?.[1] || 0);
          return na - nb;
        });

      const slideSummaries: string[] = [];
      for (const sp of slidePaths.slice(0, 12)) {
        const xml = await zip.files[sp].async('text');
        const matches = Array.from(xml.matchAll(/<a:t>([^<]+)<\/a:t>/g)).map((m) => m[1]);
        slideSummaries.push(matches.join(' ').slice(0, 180) || 'Visual slide');
      }

      return {
        kind: 'powerpoint',
        totalPages: Math.max(1, slidePaths.length),
        detectedOrientation: 'landscape',
        previewSlides:
          slideSummaries.length > 0 ? slideSummaries : ['Presentation slides ready for printing.'],
      };
    } catch {
      return {
        kind: 'powerpoint',
        totalPages: 1,
        detectedOrientation: 'landscape',
        previewSlides: ['PowerPoint presentation ready for printing.'],
      };
    }
  }

  return { kind: 'other', totalPages: 1, detectedOrientation: 'portrait' };
}

export async function renderPdfPageToDataUrl(
  file: File,
  pageNumber: number,
  scale = 1.35
): Promise<{ dataUrl: string; numPages: number }> {
  const [pdfjsLib, buf] = await Promise.all([getPdfJs(), file.arrayBuffer()]);
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buf) });
  const pdf = await loadingTask.promise;
  const safePage = Math.max(1, Math.min(pdf.numPages, pageNumber));
  const page = await pdf.getPage(safePage);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');

  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.88), numPages: pdf.numPages };
}
