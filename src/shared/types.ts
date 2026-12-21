export type PaperSize = 'A4' | 'A3';
export type ColorMode = 'bw' | 'color';
export type PrintSides = 'single' | 'double';
export type PageOrientation = 'auto' | 'portrait' | 'landscape';
export type DuplexEdge = 'auto' | 'long-edge' | 'short-edge';
export type PagesPerSheet = 1 | 2 | 4 | 6 | 9;

export type StaffRole = 'owner' | 'manager' | 'operator';

export type PaymentStatus =
  | 'AWAITING_PAYMENT'
  | 'SUBMITTED_PENDING_VERIFICATION'
  | 'VERIFIED'
  | 'REFUNDED'
  | 'FAILED';

export type OrderPrintStatus =
  | 'AWAITING_PAYMENT'
  | 'QUEUED'
  | 'QUEUED_AGENT_OFFLINE'
  | 'PRINTING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED'
  | 'REFUNDED';

export type PrinterModelId = 'canon-ir-6575' | 'epson-l3110' | 'manual-counter';

export interface PrinterDevice {
  id: string;
  modelId: PrinterModelId;
  name: string;
  windowsQueueName: string;
  portName?: string | null;
  driverName?: string | null;
  capabilities: {
    paperSizes: PaperSize[];
    colorModes: ColorMode[];
    supportsDuplex: boolean;
  };
  status: 'online' | 'offline' | 'busy' | 'paper_jam' | 'low_ink' | 'error';
  lastUpdatedAt: string | null;
  lastError: string | null;
  jobsCompleted: number;
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  address: string;
  phone: string;
  city: string;
  isActive: boolean;
  agentKey: string; // Masked in public responses
  agentStatus: 'online' | 'offline';
  agentLastHeartbeatAt: string | null;
  agentVersion: string | null;
  agentHostname?: string | null;
  printers: PrinterDevice[];
  createdAt: string;
}

export interface PublicBranch extends Omit<Branch, 'agentKey'> {
  hasAgentConfigured: boolean;
}

export interface PricingRule {
  a4BwSingle: number;
  a4BwDouble: number;
  a4ColorSingle: number;
  a4ColorDouble: number;
  a3BwSingle: number;
  a3BwDouble: number;
  a3ColorSingle: number;
  a3ColorDouble: number;
  bulkDiscountMinSheets: number;
  bulkDiscountPercent: number;
  currency: 'INR';
  updatedAt: string;
  updatedBy: string;
}

export interface PrintDocumentSettings {
  paperSize: PaperSize;
  colorMode: ColorMode;
  sides: PrintSides;
  orientation: PageOrientation;
  detectedOrientation: 'portrait' | 'landscape';
  duplexEdge: DuplexEdge;
  copies: number;
  pageRange: string; // 'all' or '1-3, 5'
  pagesPerSheet: PagesPerSheet;
}

export interface OrderDocumentItem {
  id: string;
  originalName: string;
  storedFileName: string | null;
  mimeType: string;
  sizeBytes: number;
  totalPages: number;
  selectedPagesCount: number;
  effectiveSheets: number;
  settings: PrintDocumentSettings;
  resolvedOrientation: 'portrait' | 'landscape';
  resolvedDuplexEdge: 'long-edge' | 'short-edge' | 'none';
  routedPrinterId: PrinterModelId;
  routedPrinterName: string;
  routingWarning: string | null;
  // Immutable price snapshot captured at order creation
  quotedUnitRate: number;
  quotedLineTotal: number;
  fileDeletedAt: string | null;
}

export interface PaymentRecord {
  provider: 'UPI_DIRECT_BANK_VERIFY' | 'UPI_GATEWAY_WEBHOOK';
  upiVpa: string;
  merchantName: string;
  amount: number;
  currency: 'INR';
  customerSubmittedUtr: string | null;
  verifiedBankUtr: string | null;
  verifiedAt: string | null;
  verifiedBy: string | null;
  verificationMethod: 'webhook_hmac' | 'admin_bank_reconciliation' | null;
  refundedAt: string | null;
  refundReason: string | null;
  refundReference: string | null;
}

export interface PrintJobAuditEntry {
  timestamp: string;
  actor: string;
  action: string;
  note: string;
}

export interface PrintOrder {
  id: string; // unique public order reference
  customerCancelHash?: string;
  branchId: string;
  branchName: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  documents: OrderDocumentItem[];
  pricingSnapshot: PricingRule;
  subtotal: number;
  discountAmount: number;
  promoCodeApplied: string | null;
  totalAmount: number;
  paymentStatus: PaymentStatus;
  printStatus: OrderPrintStatus;
  payment: PaymentRecord;
  // Duplicate-print protection & recovery
  printAttempts: number;
  maxPrintAttempts: number;
  activeClaimToken: string | null;
  claimedAt: string | null;
  reprintAuthorizedCount: number;
  lastPrinterError: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  auditLog: PrintJobAuditEntry[];
}

export interface PromotionBanner {
  id: string;
  title: string;
  subtitle: string;
  mediaType: 'image' | 'video' | 'announcement';
  mediaUrl: string;
  discountCode: string;
  discountPercent: number;
  ctaLabel: string;
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
}

export interface CustomerSummary {
  phone: string;
  name: string;
  email: string;
  totalOrders: number;
  verifiedSpend: number;
  lastOrderAt: string;
}

export interface StaffMember {
  id: string;
  username: string;
  fullName: string;
  role: StaffRole;
  branchIds: string[]; // ['*'] for owner
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface PaymentGatewaySettings {
  upiVpa: string;
  merchantName: string;
  bankName: string;
  providerLabel: string;
  webhookConfigured: boolean;
  providerApiConfigured: boolean;
  fileRetentionHoursAfterComplete: number;
  fileRetentionHoursUnpaid: number;
}

export interface BackupSnapshotMeta {
  id: string;
  fileName: string;
  reason: string;
  createdAt: string;
  sizeBytes: number;
}
