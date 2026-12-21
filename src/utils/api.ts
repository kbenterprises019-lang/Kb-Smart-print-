import type {
  PaymentGatewaySettings,
  PricingRule,
  PromotionBanner,
  PublicBranch,
} from '../shared/types';

export interface PublicBootstrap {
  pricing: PricingRule;
  branches: PublicBranch[];
  promotions: PromotionBanner[];
  paymentSettings: PaymentGatewaySettings;
}

const BUILD_TIME_API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
const API_BASE_STORAGE_KEY = 'kb_smart_print_api_base';

/**
 * Validates and normalizes a backend origin URL (https://..., or http://localhost / 127.0.0.1).
 * Strips trailing slashes and any accidental `/api` suffix.
 */
export function normalizeBackendUrl(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (parsed.protocol !== 'https:' && !isLocalHttp) {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '').replace(/\/api$/i, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

export function getSavedApiBaseUrl(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    const saved = window.localStorage.getItem(API_BASE_STORAGE_KEY) || '';
    return normalizeBackendUrl(saved) || '';
  } catch {
    return '';
  }
}

export function getApiBaseUrl(): string {
  // Public Pages deployment must use the trusted production backend on every device.
  if (typeof window !== 'undefined' && window.location.hostname === 'kb-smart-print.pages.dev') {
    return 'https://kb-smart-print-api.kbenterprises019.workers.dev';
  }
  return getSavedApiBaseUrl() || BUILD_TIME_API_BASE;
}

export function setApiBaseUrl(rawUrl: string): string {
  const normalized = normalizeBackendUrl(rawUrl);
  if (!normalized) {
    throw new Error(
      'Enter a valid HTTPS backend URL (for example, https://kb-smart-print.yourname.workers.dev).'
    );
  }
  try {
    window.localStorage.setItem(API_BASE_STORAGE_KEY, normalized);
  } catch {
    // ignore storage quota errors
  }
  return normalized;
}

export function clearApiBaseUrl(): void {
  try {
    window.localStorage.removeItem(API_BASE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Resolves an API path against the configured Cloudflare Worker / Node.js backend URL
 * (runtime Connect Backend URL, `?api=...`, or build-time `VITE_API_BASE_URL`).
 * When unset (same-origin full-stack Cloudflare Worker or Express deployment), calls `/api/...`.
 */
export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${normalized}` : normalized;
}

/**
 * Safely parses a Fetch Response as JSON without ever throwing cryptic
 * "Unexpected end of JSON input" or "Unexpected token '<'" errors when a
 * static host (e.g. GitHub Pages) or proxy returns HTML or an empty body.
 */
export async function safeReadJson<T = Record<string, unknown>>(res: Response): Promise<T> {
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    if (res.ok) {
      return {} as T;
    }
    throw new Error(
      res.status === 413
        ? 'Upload payload exceeded server limit. Please try again.'
        : `Server returned an empty response (HTTP ${res.status}). Please retry.`
    );
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const looksLikeHtml =
      trimmed.startsWith('<!') || trimmed.startsWith('<html') || trimmed.startsWith('<HTML');
    if (looksLikeHtml && (res.status === 404 || res.status === 405 || res.status === 200)) {
      throw new Error(
        'Cloud backend is not connected on this host. Click "Connect Backend URL" at the top to link your Cloudflare Worker or Node.js server.'
      );
    }
    if (res.status === 413) {
      throw new Error('Upload size exceeded proxy limit. Please retry.');
    }
    throw new Error(`Unexpected response from server (HTTP ${res.status}). Please try again.`);
  }
}

/**
 * Converts root-relative static asset paths (like `/src/assets/images/...`) into
 * relative paths (`./src/assets/images/...`) so images resolve on both root domains
 * and GitHub Pages subpaths (`https://<user>.github.io/<repo>/`).
 */
export function resolveAssetUrl(url: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (/^(https?:|data:|blob:)/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/api/public/promotion-media/')) return apiUrl(trimmed);
  if (trimmed.startsWith('/src/assets/')) {
    return `.${trimmed}`;
  }
  return trimmed;
}

/**
 * Static fallback public catalog used ONLY when deployed on a static-only host
 * (such as GitHub Pages) without a connected Node.js backend server.
 * Free Document Tools work 100% locally in the browser even without a backend.
 */
export const STATIC_FALLBACK_BOOTSTRAP: PublicBootstrap = {
  pricing: {
    a4BwSingle: 2,
    a4BwDouble: 3,
    a4ColorSingle: 10,
    a4ColorDouble: 18,
    a3BwSingle: 6,
    a3BwDouble: 10,
    a3ColorSingle: 25,
    a3ColorDouble: 45,
    bulkDiscountMinSheets: 100,
    bulkDiscountPercent: 10,
    currency: 'INR',
    updatedAt: '2026-01-01T00:00:00.000Z',
    updatedBy: 'default',
  },
  branches: [
    {
      id: 'branch-main',
      code: 'KB-MAIN',
      name: 'KB Smart Print – Main Branch',
      address: 'Main Road, Commercial Complex',
      phone: '+91 98450 00001',
      city: 'Bengaluru',
      isActive: true,
      hasAgentConfigured: false,
      agentStatus: 'offline',
      agentLastHeartbeatAt: null,
      agentVersion: null,
      agentHostname: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      printers: [
        {
          id: 'printer-main-canon',
          modelId: 'canon-ir-6575',
          name: 'Canon imageRUNNER ADVANCE 6575 III',
          windowsQueueName: 'Canon iR-ADV 6575 III',
          capabilities: {
            paperSizes: ['A4', 'A3'],
            colorModes: ['bw'],
            supportsDuplex: true,
          },
          status: 'offline',
          lastUpdatedAt: null,
          lastError: null,
          jobsCompleted: 0,
        },
        {
          id: 'printer-main-epson',
          modelId: 'epson-l3110',
          name: 'Epson L3110 Colour InkTank',
          windowsQueueName: 'EPSON L3110 Series',
          capabilities: {
            paperSizes: ['A4'],
            colorModes: ['color'],
            supportsDuplex: false,
          },
          status: 'offline',
          lastUpdatedAt: null,
          lastError: null,
          jobsCompleted: 0,
        },
      ],
    },
    {
      id: 'branch-campus',
      code: 'KB-CAMPUS',
      name: 'KB Smart Print – College Road',
      address: 'Near University Gate, College Road',
      phone: '+91 98450 00002',
      city: 'Bengaluru',
      isActive: true,
      hasAgentConfigured: false,
      agentStatus: 'offline',
      agentLastHeartbeatAt: null,
      agentVersion: null,
      agentHostname: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      printers: [
        {
          id: 'printer-campus-canon',
          modelId: 'canon-ir-6575',
          name: 'Canon imageRUNNER ADVANCE 6575 III',
          windowsQueueName: 'Canon iR-ADV 6575 III',
          capabilities: {
            paperSizes: ['A4', 'A3'],
            colorModes: ['bw'],
            supportsDuplex: true,
          },
          status: 'offline',
          lastUpdatedAt: null,
          lastError: null,
          jobsCompleted: 0,
        },
        {
          id: 'printer-campus-epson',
          modelId: 'epson-l3110',
          name: 'Epson L3110 Colour InkTank',
          windowsQueueName: 'EPSON L3110 Series',
          capabilities: {
            paperSizes: ['A4'],
            colorModes: ['color'],
            supportsDuplex: false,
          },
          status: 'offline',
          lastUpdatedAt: null,
          lastError: null,
          jobsCompleted: 0,
        },
      ],
    },
  ],
  promotions: [
    {
      id: 'promo-bulk-student',
      title: '10% Off Bulk Project & Thesis Prints',
      subtitle:
        'High-speed A4 & A3 double-sided printing on Canon imageRUNNER ADVANCE 6575 III. Apply code at checkout.',
      mediaType: 'image',
      mediaUrl: './src/assets/images/promo_bulk_printing_1797229324518.jpg',
      discountCode: 'KBSTUDY10',
      discountPercent: 10,
      ctaLabel: 'Apply KBSTUDY10',
      isActive: true,
      displayOrder: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'promo-color-epson',
      title: 'Crisp A4 Colour & Photo Prints',
      subtitle:
        'Vibrant colour charts, certificates, and passport photos printed on Epson L3110.',
      mediaType: 'image',
      mediaUrl: './src/assets/images/promo_photo_prints_1797229324494.jpg',
      discountCode: 'KBCOLOR5',
      discountPercent: 5,
      ctaLabel: 'Apply KBCOLOR5',
      isActive: true,
      displayOrder: 2,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'promo-247-queue',
      title: '24/7 Cloud Print Queue & Free Document Tools',
      subtitle:
        'Edit Word, Excel, PowerPoint, and PDFs in English & Kannada anytime with zero watermarks.',
      mediaType: 'announcement',
      mediaUrl: './src/assets/images/kb_print_studio_banner_1797229323141.jpg',
      discountCode: '',
      discountPercent: 0,
      ctaLabel: 'Start Printing',
      isActive: true,
      displayOrder: 3,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  paymentSettings: {
    upiVpa: 'kbenterprises@kotak',
    merchantName: 'KB Smart Print – KB Enterprises',
    bankName: 'Kotak Mahindra Bank',
    providerLabel: 'Google Pay Business UPI / Kotak Bank Merchant',
    webhookConfigured: false,
    providerApiConfigured: false,
    fileRetentionHoursAfterComplete: 24,
    fileRetentionHoursUnpaid: 6,
  },
};
