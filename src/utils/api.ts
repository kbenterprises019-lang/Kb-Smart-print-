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

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

/**
 * Resolves an API path against an optional external backend URL (`VITE_API_BASE_URL`).
 * On full-stack deployments (Cloud Run, Render, VPS, local Express), RAW_API_BASE is empty
 * and requests go directly to same-origin `/api/...`.
 * On static hosting (e.g. GitHub Pages), setting `VITE_API_BASE_URL` routes API calls to
 * your cloud backend server.
 */
export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return RAW_API_BASE ? `${RAW_API_BASE}${normalized}` : normalized;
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
    const looksLikeHtml = trimmed.startsWith('<!') || trimmed.startsWith('<html') || trimmed.startsWith('<HTML');
    if (looksLikeHtml && (res.status === 404 || res.status === 405 || res.status === 200)) {
      throw new Error(
        'Cloud backend is not connected on this host (static GitHub Pages mode). Connect your Node.js backend via VITE_API_BASE_URL or use the full-stack server URL for live orders, tracking, and admin.'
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
