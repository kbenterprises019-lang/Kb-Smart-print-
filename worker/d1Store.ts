import type {
  BackupSnapshotMeta,
  Branch,
  PaymentGatewaySettings,
  PricingRule,
  PrintOrder,
  PromotionBanner,
  PublicBranch,
  StaffMember,
  StaffRole,
} from '../src/shared/types.ts';
import { generateAgentKey } from './crypto.ts';
import type { D1Database, StagedUploadRow, WorkerEnv } from './types.ts';

export interface StoredStaffRecord extends StaffMember {
  passwordHash: string;
}

export interface DatabaseState {
  schemaVersion: number;
  initializedAt: string;
  updatedAt: string;
  pricing: PricingRule;
  paymentSettings: PaymentGatewaySettings;
  branches: Branch[];
  promotions: PromotionBanner[];
  staff: StoredStaffRecord[];
  orders: PrintOrder[];
  verifiedPaymentLedger?: { utr: string; order_id: string; recorded_at: string }[];
}

const AGENT_HEARTBEAT_TIMEOUT_MS = 90 * 1000;

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function buildDefaultPricing(now: string): PricingRule {
  return {
    a4BwSingle: 2.0,
    a4BwDouble: 3.0,
    a4ColorSingle: 10.0,
    a4ColorDouble: 16.0,
    a3BwSingle: 5.0,
    a3BwDouble: 8.0,
    a3ColorSingle: 25.0,
    a3ColorDouble: 42.0,
    bulkDiscountMinSheets: 100,
    bulkDiscountPercent: 10,
    currency: 'INR',
    updatedAt: now,
    updatedBy: 'System Default',
  };
}

export function buildDefaultPaymentSettings(env: WorkerEnv): PaymentGatewaySettings {
  return {
    upiVpa: 'kbsmartprint@kotak',
    merchantName: 'KB Smart Print',
    bankName: 'Kotak Mahindra Bank / Google Pay Business UPI',
    providerLabel: 'Authorized UPI Payment Gateway',
    webhookConfigured: Boolean(env.PAYMENT_WEBHOOK_SECRET),
    providerApiConfigured: Boolean(env.UPI_PROVIDER_API_KEY),
    fileRetentionHoursAfterComplete: 24,
    fileRetentionHoursUnpaid: 48,
  };
}

function buildDefaultBranches(now: string): Branch[] {
  return [
    {
      id: 'branch-main',
      code: 'KB-MAIN',
      name: 'KB Smart Print — Main Branch',
      address: 'Shop No. 1, Ground Floor, Main Commercial Road',
      phone: '+91 98450 00001',
      city: 'Karnataka',
      isActive: true,
      agentKey: generateAgentKey(),
      agentStatus: 'offline',
      agentLastHeartbeatAt: null,
      agentVersion: null,
      agentHostname: null,
      printers: [
        {
          id: 'main-canon-6575',
          modelId: 'canon-ir-6575',
          name: 'Canon imageRUNNER ADVANCE 6575 III',
          windowsQueueName: 'Canon imageRUNNER ADVANCE 6575 III',
          capabilities: { paperSizes: ['A4', 'A3'], colorModes: ['bw'], supportsDuplex: true },
          status: 'offline',
          lastUpdatedAt: null,
          lastError: 'Waiting for Windows Print Agent connection',
          jobsCompleted: 0,
        },
        {
          id: 'main-epson-l3110',
          modelId: 'epson-l3110',
          name: 'Epson L3110',
          windowsQueueName: 'EPSON L3110 Series',
          capabilities: { paperSizes: ['A4'], colorModes: ['color', 'bw'], supportsDuplex: false },
          status: 'offline',
          lastUpdatedAt: null,
          lastError: 'Waiting for Windows Print Agent connection',
          jobsCompleted: 0,
        },
      ],
      createdAt: now,
    },
    {
      id: 'branch-campus',
      code: 'KB-CAMPUS',
      name: 'KB Smart Print — College Road',
      address: 'Near University Gate, Digital Print Centre',
      phone: '+91 98450 00002',
      city: 'Karnataka',
      isActive: true,
      agentKey: generateAgentKey(),
      agentStatus: 'offline',
      agentLastHeartbeatAt: null,
      agentVersion: null,
      agentHostname: null,
      printers: [
        {
          id: 'campus-canon-6575',
          modelId: 'canon-ir-6575',
          name: 'Canon imageRUNNER ADVANCE 6575 III',
          windowsQueueName: 'Canon imageRUNNER ADVANCE 6575 III',
          capabilities: { paperSizes: ['A4', 'A3'], colorModes: ['bw'], supportsDuplex: true },
          status: 'offline',
          lastUpdatedAt: null,
          lastError: 'Waiting for Windows Print Agent connection',
          jobsCompleted: 0,
        },
        {
          id: 'campus-epson-l3110',
          modelId: 'epson-l3110',
          name: 'Epson L3110',
          windowsQueueName: 'EPSON L3110 Series',
          capabilities: { paperSizes: ['A4'], colorModes: ['color', 'bw'], supportsDuplex: false },
          status: 'offline',
          lastUpdatedAt: null,
          lastError: 'Waiting for Windows Print Agent connection',
          jobsCompleted: 0,
        },
      ],
      createdAt: now,
    },
  ];
}

function buildDefaultPromotions(now: string): PromotionBanner[] {
  return [
    {
      id: 'promo-studio-1',
      title: 'Bulk Academic & Project Report Printing',
      subtitle:
        'Automatic 10% savings on orders of 100+ sheets on our high-speed Canon 6575 III laser press.',
      mediaType: 'image',
      mediaUrl: '/src/assets/images/promo_bulk_printing_1797229324518.jpg',
      discountCode: 'KBSTUDY10',
      discountPercent: 10,
      ctaLabel: 'Apply Offer',
      isActive: true,
      displayOrder: 1,
      createdAt: now,
    },
    {
      id: 'promo-studio-2',
      title: 'Crisp A4 Colour & A3 Architectural Plans',
      subtitle:
        'Upload PDF, Word, Excel, PowerPoint, or photos from your phone and collect straight from the counter.',
      mediaType: 'image',
      mediaUrl: '/src/assets/images/promo_photo_prints_1797229324494.jpg',
      discountCode: 'KBCOLOUR5',
      discountPercent: 5,
      ctaLabel: 'Apply Offer',
      isActive: true,
      displayOrder: 2,
      createdAt: now,
    },
    {
      id: 'promo-studio-3',
      title: '24/7 Cloud Queue — Ready When You Arrive',
      subtitle:
        'Orders uploaded after shop hours stay safely queued and release automatically once payment is verified.',
      mediaType: 'image',
      mediaUrl: '/src/assets/images/kb_print_studio_banner_1797229323141.jpg',
      discountCode: '',
      discountPercent: 0,
      ctaLabel: 'Start Printing',
      isActive: true,
      displayOrder: 3,
      createdAt: now,
    },
  ];
}

export function refreshBranchOnlineFlags(branches: Branch[]): Branch[] {
  const nowMs = Date.now();
  return branches.map((b) => {
    const branch: Branch = {
      ...b,
      printers: b.printers.map((p) => ({ ...p })),
    };
    if (!branch.agentLastHeartbeatAt) {
      branch.agentStatus = 'offline';
    } else {
      const lastMs = Date.parse(branch.agentLastHeartbeatAt);
      const isFresh = Number.isFinite(lastMs) && nowMs - lastMs <= AGENT_HEARTBEAT_TIMEOUT_MS;
      branch.agentStatus = isFresh ? 'online' : 'offline';
      if (!isFresh) {
        for (const p of branch.printers) {
          if (p.status === 'online' || p.status === 'busy') {
            p.status = 'offline';
          }
        }
      }
    }
    return branch;
  });
}

export function toPublicBranch(branch: Branch): PublicBranch {
  const { agentKey: _redacted, ...rest } = branch;
  return {
    ...rest,
    hasAgentConfigured: Boolean(branch.agentKey),
  };
}

export function toPublicStaff(staff: StoredStaffRecord): StaffMember {
  const { passwordHash: _redacted, ...rest } = staff;
  return rest;
}

/**
 * Ensures initial settings, default 2 branches, and shop promotions exist in D1.
 * Safe to call repeatedly — only seeds when `app_settings` has no `initializedAt` row.
 */
export async function ensureSeeded(db: D1Database, env: WorkerEnv): Promise<void> {
  const existing = await db
    .prepare('SELECT value_json FROM app_settings WHERE key = ?')
    .bind('initialized_at')
    .first<{ value_json: string }>();

  if (existing) return;

  const now = new Date().toISOString();
  const pricing = buildDefaultPricing(now);
  const paymentSettings = buildDefaultPaymentSettings(env);
  const branches = buildDefaultBranches(now);
  const promotions = buildDefaultPromotions(now);

  const stmts = [
    db
      .prepare('INSERT OR IGNORE INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)')
      .bind('initialized_at', JSON.stringify(now), now),
    db
      .prepare('INSERT OR IGNORE INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)')
      .bind('pricing', JSON.stringify(pricing), now),
    db
      .prepare('INSERT OR IGNORE INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)')
      .bind('payment_settings', JSON.stringify(paymentSettings), now),
  ];

  for (const b of branches) {
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO branches
           (id, code, name, address, phone, city, is_active, agent_key, agent_status, agent_last_heartbeat_at, agent_version, agent_hostname, printers_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          b.id,
          b.code,
          b.name,
          b.address,
          b.phone,
          b.city,
          b.isActive ? 1 : 0,
          b.agentKey,
          b.agentStatus,
          b.agentLastHeartbeatAt,
          b.agentVersion,
          b.agentHostname || null,
          JSON.stringify(b.printers),
          b.createdAt
        )
    );
  }

  for (const p of promotions) {
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO promotions
           (id, title, subtitle, media_type, media_url, discount_code, discount_percent, cta_label, is_active, display_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          p.id,
          p.title,
          p.subtitle,
          p.mediaType,
          p.mediaUrl,
          p.discountCode,
          p.discountPercent,
          p.ctaLabel,
          p.isActive ? 1 : 0,
          p.displayOrder,
          p.createdAt
        )
    );
  }

  await db.batch(stmts);
}

export async function getPricing(db: D1Database): Promise<PricingRule> {
  const row = await db
    .prepare('SELECT value_json FROM app_settings WHERE key = ?')
    .bind('pricing')
    .first<{ value_json: string }>();
  return safeJsonParse(row?.value_json, buildDefaultPricing(new Date().toISOString()));
}

export async function savePricing(db: D1Database, pricing: PricingRule): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      'INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at'
    )
    .bind('pricing', JSON.stringify(pricing), now)
    .run();
}

export async function getPaymentSettings(
  db: D1Database,
  env: WorkerEnv
): Promise<PaymentGatewaySettings> {
  const row = await db
    .prepare('SELECT value_json FROM app_settings WHERE key = ?')
    .bind('payment_settings')
    .first<{ value_json: string }>();
  const stored = safeJsonParse(row?.value_json, buildDefaultPaymentSettings(env));
  return {
    ...stored,
    webhookConfigured: Boolean(env.PAYMENT_WEBHOOK_SECRET),
    providerApiConfigured: Boolean(env.UPI_PROVIDER_API_KEY),
  };
}

export async function savePaymentSettings(
  db: D1Database,
  settings: PaymentGatewaySettings
): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      'INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at'
    )
    .bind('payment_settings', JSON.stringify(settings), now)
    .run();
}

interface BranchRow {
  id: string;
  code: string;
  name: string;
  address: string;
  phone: string;
  city: string;
  is_active: number;
  agent_key: string;
  agent_status: Branch['agentStatus'];
  agent_last_heartbeat_at: string | null;
  agent_version: string | null;
  agent_hostname: string | null;
  printers_json: string;
  created_at: string;
}

function rowToBranch(r: BranchRow): Branch {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    address: r.address,
    phone: r.phone,
    city: r.city,
    isActive: Boolean(r.is_active),
    agentKey: r.agent_key,
    agentStatus: r.agent_status,
    agentLastHeartbeatAt: r.agent_last_heartbeat_at,
    agentVersion: r.agent_version,
    agentHostname: r.agent_hostname,
    printers: safeJsonParse(r.printers_json, []),
    createdAt: r.created_at,
  };
}

export async function listBranches(db: D1Database, activeOnly = false): Promise<Branch[]> {
  const query = activeOnly
    ? 'SELECT * FROM branches WHERE is_active = 1 ORDER BY created_at ASC'
    : 'SELECT * FROM branches ORDER BY created_at ASC';
  const { results } = await db.prepare(query).all<BranchRow>();
  return refreshBranchOnlineFlags(results.map(rowToBranch));
}

export async function findBranchByIdOrCode(
  db: D1Database,
  idOrCode: string
): Promise<Branch | null> {
  const row = await db
    .prepare('SELECT * FROM branches WHERE id = ? OR code = ? LIMIT 1')
    .bind(idOrCode, idOrCode)
    .first<BranchRow>();
  if (!row) return null;
  return refreshBranchOnlineFlags([rowToBranch(row)])[0];
}

export async function upsertBranch(db: D1Database, b: Branch): Promise<void> {
  await db
    .prepare(
      `INSERT INTO branches
       (id, code, name, address, phone, city, is_active, agent_key, agent_status, agent_last_heartbeat_at, agent_version, agent_hostname, printers_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         code = excluded.code,
         name = excluded.name,
         address = excluded.address,
         phone = excluded.phone,
         city = excluded.city,
         is_active = excluded.is_active,
         agent_key = excluded.agent_key,
         agent_status = excluded.agent_status,
         agent_last_heartbeat_at = excluded.agent_last_heartbeat_at,
         agent_version = excluded.agent_version,
         agent_hostname = excluded.agent_hostname,
         printers_json = excluded.printers_json`
    )
    .bind(
      b.id,
      b.code,
      b.name,
      b.address,
      b.phone,
      b.city,
      b.isActive ? 1 : 0,
      b.agentKey,
      b.agentStatus,
      b.agentLastHeartbeatAt,
      b.agentVersion,
      b.agentHostname || null,
      JSON.stringify(b.printers),
      b.createdAt
    )
    .run();
}

interface PromoRow {
  id: string;
  title: string;
  subtitle: string;
  media_type: PromotionBanner['mediaType'];
  media_url: string;
  discount_code: string;
  discount_percent: number;
  cta_label: string;
  is_active: number;
  display_order: number;
  created_at: string;
}

export async function listPromotions(db: D1Database, activeOnly = false): Promise<PromotionBanner[]> {
  const query = activeOnly
    ? 'SELECT * FROM promotions WHERE is_active = 1 ORDER BY display_order ASC'
    : 'SELECT * FROM promotions ORDER BY display_order ASC';
  const { results } = await db.prepare(query).all<PromoRow>();
  return results.map((r) => ({
    id: r.id,
    title: r.title,
    subtitle: r.subtitle,
    mediaType: r.media_type,
    mediaUrl: r.media_url,
    discountCode: r.discount_code,
    discountPercent: r.discount_percent,
    ctaLabel: r.cta_label,
    isActive: Boolean(r.is_active),
    displayOrder: r.display_order,
    createdAt: r.created_at,
  }));
}

export async function upsertPromotion(db: D1Database, p: PromotionBanner): Promise<void> {
  await db
    .prepare(
      `INSERT INTO promotions
       (id, title, subtitle, media_type, media_url, discount_code, discount_percent, cta_label, is_active, display_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         subtitle = excluded.subtitle,
         media_type = excluded.media_type,
         media_url = excluded.media_url,
         discount_code = excluded.discount_code,
         discount_percent = excluded.discount_percent,
         cta_label = excluded.cta_label,
         is_active = excluded.is_active,
         display_order = excluded.display_order`
    )
    .bind(
      p.id,
      p.title,
      p.subtitle,
      p.mediaType,
      p.mediaUrl,
      p.discountCode,
      p.discountPercent,
      p.ctaLabel,
      p.isActive ? 1 : 0,
      p.displayOrder,
      p.createdAt
    )
    .run();
}

export async function deletePromotion(db: D1Database, promoId: string): Promise<void> {
  await db.prepare('DELETE FROM promotions WHERE id = ?').bind(promoId).run();
}

interface StaffRow {
  id: string;
  username: string;
  full_name: string;
  role: StaffRole;
  branch_ids_json: string;
  is_active: number;
  password_hash: string;
  created_at: string;
  last_login_at: string | null;
}

function rowToStaff(r: StaffRow): StoredStaffRecord {
  return {
    id: r.id,
    username: r.username,
    fullName: r.full_name,
    role: r.role,
    branchIds: safeJsonParse(r.branch_ids_json, ['*']),
    isActive: Boolean(r.is_active),
    passwordHash: r.password_hash,
    createdAt: r.created_at,
    lastLoginAt: r.last_login_at,
  };
}

export async function listStaff(db: D1Database): Promise<StoredStaffRecord[]> {
  const { results } = await db.prepare('SELECT * FROM staff ORDER BY created_at ASC').all<StaffRow>();
  return results.map(rowToStaff);
}

export async function findStaffByUsername(
  db: D1Database,
  username: string
): Promise<StoredStaffRecord | null> {
  const row = await db
    .prepare('SELECT * FROM staff WHERE username = ? LIMIT 1')
    .bind(username)
    .first<StaffRow>();
  return row ? rowToStaff(row) : null;
}

export async function findStaffById(
  db: D1Database,
  staffId: string
): Promise<StoredStaffRecord | null> {
  const row = await db
    .prepare('SELECT * FROM staff WHERE id = ? LIMIT 1')
    .bind(staffId)
    .first<StaffRow>();
  return row ? rowToStaff(row) : null;
}

export async function upsertStaff(db: D1Database, s: StoredStaffRecord): Promise<void> {
  await db
    .prepare(
      `INSERT INTO staff
       (id, username, full_name, role, branch_ids_json, is_active, password_hash, created_at, last_login_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         full_name = excluded.full_name,
         role = excluded.role,
         branch_ids_json = excluded.branch_ids_json,
         is_active = excluded.is_active,
         password_hash = excluded.password_hash,
         last_login_at = excluded.last_login_at`
    )
    .bind(
      s.id,
      s.username,
      s.fullName,
      s.role,
      JSON.stringify(s.branchIds),
      s.isActive ? 1 : 0,
      s.passwordHash,
      s.createdAt,
      s.lastLoginAt
    )
    .run();
}

export async function listOrders(db: D1Database): Promise<PrintOrder[]> {
  const { results } = await db
    .prepare('SELECT order_json FROM orders ORDER BY created_at DESC LIMIT 500')
    .all<{ order_json: string }>();
  return results
    .map((r) => safeJsonParse<PrintOrder | null>(r.order_json, null))
    .filter((o): o is PrintOrder => Boolean(o));
}

export async function findOrderById(db: D1Database, orderId: string): Promise<PrintOrder | null> {
  const row = await db
    .prepare('SELECT order_json FROM orders WHERE UPPER(id) = UPPER(?) LIMIT 1')
    .bind(orderId)
    .first<{ order_json: string }>();
  return row ? safeJsonParse<PrintOrder | null>(row.order_json, null) : null;
}

export async function findOrdersByPhoneSuffix(
  db: D1Database,
  last10Digits: string
): Promise<PrintOrder[]> {
  const { results } = await db
    .prepare('SELECT order_json FROM orders WHERE customer_phone LIKE ? ORDER BY created_at DESC LIMIT 15')
    .bind(`%${last10Digits}`)
    .all<{ order_json: string }>();
  return results
    .map((r) => safeJsonParse<PrintOrder | null>(r.order_json, null))
    .filter((o): o is PrintOrder => Boolean(o));
}

export async function saveOrder(db: D1Database, order: PrintOrder): Promise<void> {
  await db
    .prepare(
      `INSERT INTO orders
       (id, branch_id, branch_name, customer_name, customer_phone, customer_email, payment_status, print_status, total_amount, active_claim_token, claimed_at, print_attempts, max_print_attempts, created_at, updated_at, completed_at, order_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         payment_status = excluded.payment_status,
         print_status = excluded.print_status,
         active_claim_token = excluded.active_claim_token,
         claimed_at = excluded.claimed_at,
         print_attempts = excluded.print_attempts,
         max_print_attempts = excluded.max_print_attempts,
         updated_at = excluded.updated_at,
         completed_at = excluded.completed_at,
         order_json = excluded.order_json`
    )
    .bind(
      order.id,
      order.branchId,
      order.branchName,
      order.customerName,
      order.customerPhone,
      order.customerEmail,
      order.paymentStatus,
      order.printStatus,
      order.totalAmount,
      order.activeClaimToken,
      order.claimedAt,
      order.printAttempts,
      order.maxPrintAttempts,
      order.createdAt,
      order.updatedAt,
      order.completedAt,
      JSON.stringify(order)
    )
    .run();
}

export async function listOrdersForBranch(db: D1Database, branchId: string): Promise<PrintOrder[]> {
  const { results } = await db
    .prepare('SELECT order_json FROM orders WHERE branch_id = ? ORDER BY created_at ASC')
    .bind(branchId)
    .all<{ order_json: string }>();
  return results
    .map((r) => safeJsonParse<PrintOrder | null>(r.order_json, null))
    .filter((o): o is PrintOrder => Boolean(o));
}

/**
 * Atomic compare-and-swap claim in D1: updates the order row ONLY if it is still
 * VERIFIED, QUEUED, unclaimed, and below max_print_attempts. Prevents duplicate prints
 * even under concurrent Worker isolate requests!
 */
export async function atomicClaimOrder(
  db: D1Database,
  order: PrintOrder,
  claimToken: string
): Promise<boolean> {
  const res = await db
    .prepare(
      `UPDATE orders
       SET print_status = 'PRINTING',
           active_claim_token = ?,
           claimed_at = ?,
           print_attempts = ?,
           updated_at = ?,
           order_json = ?
       WHERE id = ?
         AND payment_status = 'VERIFIED'
         AND print_status = 'QUEUED'
         AND active_claim_token IS NULL
         AND print_attempts < max_print_attempts`
    )
    .bind(
      claimToken,
      order.claimedAt,
      order.printAttempts,
      order.updatedAt,
      JSON.stringify(order),
      order.id
    )
    .run();
  return Boolean(res.success && (res.meta?.changes ?? 0) > 0);
}

// =========================================================================
// PERSISTENT 1 GB CHUNKED UPLOAD SESSIONS (D1-backed)
// =========================================================================

export async function createStagedUpload(
  db: D1Database,
  row: StagedUploadRow
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO staged_uploads
       (id, original_name, mime_type, expected_size, received_bytes, drive_upload_url, drive_file_id, ready, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      row.id,
      row.original_name,
      row.mime_type,
      row.expected_size,
      row.received_bytes,
      row.drive_upload_url,
      row.drive_file_id,
      row.ready,
      row.created_at
    )
    .run();
}

export async function getStagedUpload(
  db: D1Database,
  uploadId: string
): Promise<StagedUploadRow | null> {
  return db
    .prepare('SELECT * FROM staged_uploads WHERE id = ? LIMIT 1')
    .bind(uploadId)
    .first<StagedUploadRow>();
}

export async function updateStagedUploadProgress(
  db: D1Database,
  uploadId: string,
  receivedBytes: number,
  driveFileId: string | null,
  ready: boolean
): Promise<void> {
  await db
    .prepare(
      `UPDATE staged_uploads
       SET received_bytes = ?, drive_file_id = COALESCE(?, drive_file_id), ready = ?
       WHERE id = ?`
    )
    .bind(receivedBytes, driveFileId, ready ? 1 : 0, uploadId)
    .run();
}

export async function deleteStagedUpload(db: D1Database, uploadId: string): Promise<void> {
  await db.prepare('DELETE FROM staged_uploads WHERE id = ?').bind(uploadId).run();
}

export async function listExpiredStagedUploads(
  db: D1Database,
  cutoffMs: number
): Promise<StagedUploadRow[]> {
  const { results } = await db
    .prepare('SELECT * FROM staged_uploads WHERE created_at < ?')
    .bind(cutoffMs)
    .all<StagedUploadRow>();
  return results;
}

// =========================================================================
// BACKUPS & SNAPSHOT RESTORE (D1-backed)
// =========================================================================

export async function exportFullDatabaseState(
  db: D1Database,
  env: WorkerEnv
): Promise<DatabaseState> {
  await db.prepare(`CREATE TABLE IF NOT EXISTS verified_payment_ledger (utr TEXT PRIMARY KEY, order_id TEXT NOT NULL, recorded_at TEXT NOT NULL)`).run();
  const [initRow, pricing, paymentSettings, branches, promotions, staff, orders, ledger] =
    await Promise.all([
      db
        .prepare('SELECT value_json FROM app_settings WHERE key = ?')
        .bind('initialized_at')
        .first<{ value_json: string }>(),
      getPricing(db),
      getPaymentSettings(db, env),
      listBranches(db, false),
      listPromotions(db, false),
      listStaff(db),
      listOrders(db),
      db.prepare('SELECT utr, order_id, recorded_at FROM verified_payment_ledger ORDER BY utr').all<{ utr: string; order_id: string; recorded_at: string }>(),
    ]);
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    initializedAt: safeJsonParse(initRow?.value_json, now),
    updatedAt: now,
    pricing,
    paymentSettings,
    branches,
    promotions,
    staff,
    orders,
    verifiedPaymentLedger: ledger.results,
  };
}

export async function createBackupSnapshot(
  db: D1Database,
  env: WorkerEnv,
  reason: string
): Promise<BackupSnapshotMeta> {
  const snapshot = await exportFullDatabaseState(db, env);
  const snapshotJson = JSON.stringify(snapshot);
  const now = new Date().toISOString();
  const stamp = now.replace(/[:.]/g, '-');
  const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'manual';
  const fileName = `backup_${stamp}_${safeReason}.json`;
  const id = fileName.replace(/\.json$/, '');
  const sizeBytes = new TextEncoder().encode(snapshotJson).byteLength;

  await db
    .prepare(
      'INSERT INTO backups (id, file_name, reason, size_bytes, snapshot_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .bind(id, fileName, reason, sizeBytes, snapshotJson, now)
    .run();

  // Retain latest 25 snapshots
  await db
    .prepare(
      'DELETE FROM backups WHERE id NOT IN (SELECT id FROM backups ORDER BY created_at DESC LIMIT 25)'
    )
    .run();

  return { id, fileName, reason, createdAt: now, sizeBytes };
}

export async function listBackupSnapshots(db: D1Database): Promise<BackupSnapshotMeta[]> {
  const { results } = await db
    .prepare(
      'SELECT id, file_name, reason, size_bytes, created_at FROM backups ORDER BY created_at DESC LIMIT 25'
    )
    .all<{
      id: string;
      file_name: string;
      reason: string;
      size_bytes: number;
      created_at: string;
    }>();
  return results.map((r) => ({
    id: r.id,
    fileName: r.file_name,
    reason: r.reason,
    createdAt: r.created_at,
    sizeBytes: r.size_bytes,
  }));
}

export async function restoreFromDatabaseState(
  db: D1Database,
  env: WorkerEnv,
  candidate: unknown
): Promise<void> {
  const state = candidate as DatabaseState;
  if (
    !state ||
    typeof state !== 'object' ||
    !Array.isArray(state.branches) ||
    !state.pricing ||
    !Array.isArray(state.orders)
  ) {
    throw new Error('Backup JSON is missing required KB Smart Print collections.');
  }

  // Full restore is deliberately unavailable while live order reconciliation is pending.
  throw new Error('Full database restore is temporarily disabled to protect verified payments and prevent duplicate printing.');
}

export async function restoreBackupByFileName(
  db: D1Database,
  env: WorkerEnv,
  fileName: string
): Promise<void> {
  const row = await db
    .prepare('SELECT snapshot_json FROM backups WHERE file_name = ? LIMIT 1')
    .bind(fileName)
    .first<{ snapshot_json: string }>();
  if (!row || !row.snapshot_json) {
    throw new Error('Backup snapshot not found.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.snapshot_json);
  } catch {
    throw new Error('Backup snapshot contains invalid JSON.');
  }
  await restoreFromDatabaseState(db, env, parsed);
}

export async function recoverPaymentLedger(db: D1Database, candidate: unknown): Promise<number> {
  const state = candidate as Partial<DatabaseState>;
  if (!state || !Array.isArray(state.verifiedPaymentLedger))
    throw new Error('Backup does not contain a verified payment ledger.');
  const rows = state.verifiedPaymentLedger;
  if (rows.length > 10000) throw new Error('Ledger recovery requires smaller batches.');
  const seen = new Map<string, string>();
  for (const row of rows) {
    if (!row || typeof row.utr !== 'string' || !/^[A-Z0-9]{8,36}$/.test(row.utr) ||
        typeof row.order_id !== 'string' || !row.order_id || row.order_id.length > 128 ||
        typeof row.recorded_at !== 'string' || !Number.isFinite(Date.parse(row.recorded_at)))
      throw new Error('Invalid payment ledger record.');
    if (seen.has(row.utr) && seen.get(row.utr) !== row.order_id)
      throw new Error('Conflicting transaction records in backup.');
    seen.set(row.utr, row.order_id);
  }
  await db.prepare('CREATE TABLE IF NOT EXISTS verified_payment_ledger (utr TEXT PRIMARY KEY, order_id TEXT NOT NULL, recorded_at TEXT NOT NULL)').run();
  let inserted = 0;
  for (let i = 0; i < rows.length; i += 50) {
    const results = await db.batch(rows.slice(i, i + 50).map(row =>
      db.prepare('INSERT OR IGNORE INTO verified_payment_ledger (utr, order_id, recorded_at) VALUES (?, ?, ?)')
        .bind(row.utr, row.order_id, row.recorded_at)));
    for (const result of results) inserted += Number((result as { meta?: { changes?: number } }).meta?.changes || 0);
  }
  return inserted;
}
