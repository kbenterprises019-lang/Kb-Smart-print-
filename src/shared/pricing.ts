import type {
  DuplexEdge,
  PageOrientation,
  PagesPerSheet,
  PricingRule,
  PrintDocumentSettings,
  PrinterModelId,
} from './types';

export interface ParsedPageRangeResult {
  valid: boolean;
  pages: number[];
  error?: string;
}

export function parsePageRange(rangeStr: string, totalPages: number): ParsedPageRangeResult {
  const safeTotal = Math.max(1, Math.floor(totalPages || 1));
  const trimmed = (rangeStr || 'all').trim().toLowerCase();

  if (!trimmed || trimmed === 'all') {
    const allPages: number[] = [];
    for (let i = 1; i <= safeTotal; i++) allPages.push(i);
    return { valid: true, pages: allPages };
  }

  const pageSet = new Set<number>();
  const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) {
    return { valid: false, pages: [], error: 'Enter "all" or a range like 1-5, 8' };
  }

  for (const part of parts) {
    if (/^\d+$/.test(part)) {
      const p = Number(part);
      if (p < 1 || p > safeTotal) {
        return { valid: false, pages: [], error: `Page ${p} is outside 1–${safeTotal}` };
      }
      pageSet.add(p);
    } else if (/^\d+\s*-\s*\d+$/.test(part)) {
      const [startStr, endStr] = part.split('-').map((s) => s.trim());
      const start = Number(startStr);
      const end = Number(endStr);
      if (start < 1 || end > safeTotal || start > end) {
        return {
          valid: false,
          pages: [],
          error: `Range ${start}-${end} must stay within 1–${safeTotal}`,
        };
      }
      for (let i = start; i <= end; i++) pageSet.add(i);
    } else {
      return {
        valid: false,
        pages: [],
        error: `Invalid page expression "${part}". Use e.g. 1-4, 7`,
      };
    }
  }

  const sorted = Array.from(pageSet).sort((a, b) => a - b);
  return { valid: true, pages: sorted };
}

export function resolveOrientation(
  selected: PageOrientation,
  detected: 'portrait' | 'landscape'
): 'portrait' | 'landscape' {
  if (selected === 'auto') {
    return detected === 'landscape' ? 'landscape' : 'portrait';
  }
  return selected;
}

export function resolveDuplexEdge(
  sides: 'single' | 'double',
  selectedEdge: DuplexEdge,
  resolvedOrientation: 'portrait' | 'landscape'
): 'long-edge' | 'short-edge' | 'none' {
  if (sides === 'single') return 'none';
  if (selectedEdge === 'auto') {
    // Standard book/document flip: Portrait -> long-edge, Landscape -> short-edge
    return resolvedOrientation === 'landscape' ? 'short-edge' : 'long-edge';
  }
  return selectedEdge;
}

export function routePrinterForDocument(settings: PrintDocumentSettings): {
  printerModelId: PrinterModelId;
  printerName: string;
  warning: string | null;
} {
  if (settings.colorMode === 'bw') {
    return {
      printerModelId: 'canon-ir-6575',
      printerName: 'Canon imageRUNNER ADVANCE 6575 III',
      warning: null,
    };
  }

  if (settings.paperSize === 'A4') {
    return {
      printerModelId: 'epson-l3110',
      printerName: 'Epson L3110',
      warning:
        settings.sides === 'double'
          ? 'Epson L3110 prints A4 colour via guided manual duplex at the counter.'
          : null,
    };
  }

  return {
    printerModelId: 'manual-counter',
    printerName: 'Counter Assisted A3 Colour Desk',
    warning:
      'A3 Colour is not natively supported by Epson L3110 (A4 Colour) or Canon 6575 III (B&W). Order will be queued for shop operator confirmation.',
  };
}

export interface DocumentQuoteResult {
  selectedPagesCount: number;
  impressionsPerCopy: number;
  physicalSheetsPerCopy: number;
  totalPhysicalSheets: number;
  totalImpressions: number;
  unitRate: number;
  lineTotal: number;
  resolvedOrientation: 'portrait' | 'landscape';
  resolvedDuplexEdge: 'long-edge' | 'short-edge' | 'none';
  routedPrinterId: PrinterModelId;
  routedPrinterName: string;
  routingWarning: string | null;
  rangeError: string | null;
}

export function calculateDocumentQuote(
  totalPages: number,
  settings: PrintDocumentSettings,
  pricing: PricingRule
): DocumentQuoteResult {
  const parsed = parsePageRange(settings.pageRange, totalPages);
  const selectedPagesCount = parsed.valid ? parsed.pages.length : Math.max(1, totalPages);
  const nUp: PagesPerSheet = [1, 2, 4, 6, 9, 16].includes(settings.pagesPerSheet)
    ? settings.pagesPerSheet
    : 1;
  const copies = Math.max(1, Math.min(500, Math.floor(settings.copies || 1)));

  // Number of printed sides (impressions) per copy after N-up layout
  const impressionsPerCopy = Math.max(1, Math.ceil(selectedPagesCount / nUp));

  // Number of physical sheets consumed per copy
  const physicalSheetsPerCopy =
    settings.sides === 'double'
      ? Math.max(1, Math.ceil(impressionsPerCopy / 2))
      : impressionsPerCopy;

  const totalImpressions = impressionsPerCopy * copies;
  const totalPhysicalSheets = physicalSheetsPerCopy * copies;

  let unitRate = pricing.a4BwSingle;
  if (settings.paperSize === 'A4' && settings.colorMode === 'bw') {
    unitRate = settings.sides === 'double' ? pricing.a4BwDouble : pricing.a4BwSingle;
  } else if (settings.paperSize === 'A4' && settings.colorMode === 'color') {
    unitRate = settings.sides === 'double' ? pricing.a4ColorDouble : pricing.a4ColorSingle;
  } else if (settings.paperSize === 'A3' && settings.colorMode === 'bw') {
    unitRate = settings.sides === 'double' ? pricing.a3BwDouble : pricing.a3BwSingle;
  } else if (settings.paperSize === 'A3' && settings.colorMode === 'color') {
    unitRate = settings.sides === 'double' ? pricing.a3ColorDouble : pricing.a3ColorSingle;
  }

  // Duplex pricing is per sheet (2 sides on 1 sheet) when using double-sided rate,
  // or if single-sided, per sheet = per impression.
  const lineTotal = Number((totalPhysicalSheets * unitRate).toFixed(2));

  const resolvedOrientation = resolveOrientation(
    settings.orientation,
    settings.detectedOrientation
  );
  const resolvedDuplexEdge = resolveDuplexEdge(
    settings.sides,
    settings.duplexEdge,
    resolvedOrientation
  );
  const route = routePrinterForDocument(settings);

  return {
    selectedPagesCount,
    impressionsPerCopy,
    physicalSheetsPerCopy,
    totalPhysicalSheets,
    totalImpressions,
    unitRate,
    lineTotal,
    resolvedOrientation,
    resolvedDuplexEdge,
    routedPrinterId: route.printerModelId,
    routedPrinterName: route.printerName,
    routingWarning: route.warning,
    rangeError: parsed.valid ? null : parsed.error || 'Invalid page range',
  };
}

export function calculateOrderTotals(
  docQuotes: DocumentQuoteResult[],
  pricing: PricingRule,
  promoDiscountPercent = 0
): {
  totalPages: number;
  totalSheets: number;
  subtotal: number;
  bulkDiscount: number;
  promoDiscount: number;
  discountAmount: number;
  totalAmount: number;
} {
  const totalPages = docQuotes.reduce((acc, q) => acc + q.totalImpressions, 0);
  const totalSheets = docQuotes.reduce((acc, q) => acc + q.totalPhysicalSheets, 0);
  const subtotal = Number(docQuotes.reduce((acc, q) => acc + q.lineTotal, 0).toFixed(2));

  const bulkDiscount =
    pricing.bulkDiscountMinSheets > 0 &&
    pricing.bulkDiscountPercent > 0 &&
    totalSheets >= pricing.bulkDiscountMinSheets
      ? Number(((subtotal * pricing.bulkDiscountPercent) / 100).toFixed(2))
      : 0;

  const afterBulk = Math.max(0, subtotal - bulkDiscount);
  const clampedPromo = Math.max(0, Math.min(50, promoDiscountPercent));
  const promoDiscount =
    clampedPromo > 0 ? Number(((afterBulk * clampedPromo) / 100).toFixed(2)) : 0;

  const discountAmount = Number((bulkDiscount + promoDiscount).toFixed(2));
  const totalAmount = Math.max(1, Number((subtotal - discountAmount).toFixed(2)));

  return {
    totalPages,
    totalSheets,
    subtotal,
    bulkDiscount,
    promoDiscount,
    discountAmount,
    totalAmount,
  };
}

export function formatINR(amount: number): string {
  return `₹${Number(amount || 0).toFixed(2)}`;
}
