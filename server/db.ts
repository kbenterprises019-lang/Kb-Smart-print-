import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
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
}

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'storage', 'uploads');
export const DB_FILE = path.resolve(DATA_DIR, 'kb_smart_print_db.json');

function ensureDirectories(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function generateAgentKey(): string {
  return `kb_agent_${crypto.randomBytes(20).toString('hex')}`;
}

function buildDefaultState(): DatabaseState {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    initializedAt: now,
    updatedAt: now,
    pricing: {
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
    },
    paymentSettings: {
      upiVpa: 'kbsmartprint@kotak',
      merchantName: 'KB Smart Print',
      bankName: 'Kotak Mahindra Bank / Google Pay Business UPI',
      providerLabel: 'Authorized UPI Payment Gateway',
      webhookConfigured: Boolean(process.env.PAYMENT_WEBHOOK_SECRET),
      providerApiConfigured: Boolean(process.env.UPI_PROVIDER_API_KEY),
      fileRetentionHoursAfterComplete: 24,
      fileRetentionHoursUnpaid: 48,
    },
    branches: [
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
        printers: [
          {
            id: 'main-canon-6575',
            modelId: 'canon-ir-6575',
            name: 'Canon imageRUNNER ADVANCE 6575 III',
            windowsQueueName: 'Canon imageRUNNER ADVANCE 6575 III',
            capabilities: {
              paperSizes: ['A4', 'A3'],
              colorModes: ['bw'],
              supportsDuplex: true,
            },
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
            capabilities: {
              paperSizes: ['A4'],
              colorModes: ['color', 'bw'],
              supportsDuplex: false,
            },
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
        printers: [
          {
            id: 'campus-canon-6575',
            modelId: 'canon-ir-6575',
            name: 'Canon imageRUNNER ADVANCE 6575 III',
            windowsQueueName: 'Canon imageRUNNER ADVANCE 6575 III',
            capabilities: {
              paperSizes: ['A4', 'A3'],
              colorModes: ['bw'],
              supportsDuplex: true,
            },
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
            capabilities: {
              paperSizes: ['A4'],
              colorModes: ['color', 'bw'],
              supportsDuplex: false,
            },
            status: 'offline',
            lastUpdatedAt: null,
            lastError: 'Waiting for Windows Print Agent connection',
            jobsCompleted: 0,
          },
        ],
        createdAt: now,
      },
    ],
    promotions: [
      {
        id: 'promo-studio-1',
        title: 'Bulk Academic & Project Report Printing',
        subtitle: 'Automatic 10% savings on orders of 100+ sheets on our high-speed Canon 6575 III laser press.',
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
        subtitle: 'Upload PDF, Word, Excel, PowerPoint, or photos from your phone and collect straight from the counter.',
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
        subtitle: 'Orders uploaded after shop hours stay safely queued and release automatically once payment is verified.',
        mediaType: 'image',
        mediaUrl: '/src/assets/images/kb_print_studio_banner_1797229323141.jpg',
        discountCode: '',
        discountPercent: 0,
        ctaLabel: 'Start Printing',
        isActive: true,
        displayOrder: 3,
        createdAt: now,
      },
    ],
    staff: [],
    orders: [],
  };
}

let cachedState: DatabaseState | null = null;

export function loadDatabase(): DatabaseState {
  ensureDirectories();
  if (cachedState) {
    refreshDynamicFlags(cachedState);
    return cachedState;
  }

  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as DatabaseState;
      cachedState = parsed;
      refreshDynamicFlags(cachedState);
      return cachedState;
    } catch (err) {
      console.error('Failed to read existing database, creating fresh backup & state:', err);
      const corruptCopy = path.join(BACKUPS_DIR, `corrupt_${Date.now()}.json`);
      try {
        fs.copyFileSync(DB_FILE, corruptCopy);
      } catch {
        // ignore
      }
    }
  }

  cachedState = buildDefaultState();
  saveDatabase(cachedState, false);
  return cachedState;
}

const AGENT_HEARTBEAT_TIMEOUT_MS = 90 * 1000;

export function refreshDynamicFlags(state: DatabaseState): void {
  state.paymentSettings.webhookConfigured = Boolean(process.env.PAYMENT_WEBHOOK_SECRET);
  state.paymentSettings.providerApiConfigured = Boolean(process.env.UPI_PROVIDER_API_KEY);

  const nowMs = Date.now();
  for (const branch of state.branches) {
    if (!branch.agentLastHeartbeatAt) {
      branch.agentStatus = 'offline';
    } else {
      const lastMs = Date.parse(branch.agentLastHeartbeatAt);
      const isFresh = Number.isFinite(lastMs) && nowMs - lastMs <= AGENT_HEARTBEAT_TIMEOUT_MS;
      branch.agentStatus = isFresh ? 'online' : 'offline';
      if (!isFresh) {
        for (const printer of branch.printers) {
          if (printer.status === 'online' || printer.status === 'busy') {
            printer.status = 'offline';
          }
        }
      }
    }
  }
}

export function createBackupSnapshot(reason: string): BackupSnapshotMeta | null {
  ensureDirectories();
  if (!fs.existsSync(DB_FILE)) return null;

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'auto';
  const fileName = `backup_${stamp}_${safeReason}.json`;
  const targetPath = path.resolve(BACKUPS_DIR, fileName);

  if (!targetPath.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Invalid backup path');
  }

  const content = fs.readFileSync(DB_FILE);
  fs.writeFileSync(targetPath, content);

  // Retain latest 25 backups
  const files = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .reverse();
  for (const oldFile of files.slice(25)) {
    try {
      fs.unlinkSync(path.join(BACKUPS_DIR, oldFile));
    } catch {
      // ignore
    }
  }

  return {
    id: fileName.replace(/\.json$/, ''),
    fileName,
    reason,
    createdAt: new Date().toISOString(),
    sizeBytes: content.length,
  };
}

export function listBackupSnapshots(): BackupSnapshotMeta[] {
  ensureDirectories();
  const files = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .reverse();

  return files.map((fileName) => {
    const fullPath = path.join(BACKUPS_DIR, fileName);
    const stat = fs.statSync(fullPath);
    const match = fileName.match(/^backup_(.+?)_([a-zA-Z0-9_-]+)\.json$/);
    return {
      id: fileName.replace(/\.json$/, ''),
      fileName,
      reason: match ? match[2].replace(/_/g, ' ') : 'snapshot',
      createdAt: stat.mtime.toISOString(),
      sizeBytes: stat.size,
    };
  });
}

export function saveDatabase(state: DatabaseState, backupReason?: string | false): void {
  ensureDirectories();
  if (typeof backupReason === 'string' && backupReason.length > 0 && fs.existsSync(DB_FILE)) {
    createBackupSnapshot(backupReason);
  }
  state.updatedAt = new Date().toISOString();
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
  cachedState = state;
}

export function restoreBackupSnapshot(backupFileName: string): DatabaseState {
  ensureDirectories();
  const safeName = path.basename(backupFileName);
  const fullPath = path.resolve(BACKUPS_DIR, safeName);
  if (!fullPath.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(fullPath)) {
    throw new Error('Backup snapshot not found');
  }
  const raw = fs.readFileSync(fullPath, 'utf-8').trim();
  if (!raw) {
    throw new Error('Backup snapshot file is empty.');
  }
  let parsed: DatabaseState;
  try {
    parsed = JSON.parse(raw) as DatabaseState;
  } catch {
    throw new Error('Backup snapshot file contains invalid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.branches) || !parsed.pricing) {
    throw new Error('Invalid backup file structure');
  }
  createBackupSnapshot('pre_restore');
  saveDatabase(parsed, false);
  return loadDatabase();
}

export function restoreFromJsonObject(parsed: unknown): DatabaseState {
  const candidate = parsed as DatabaseState;
  if (
    !candidate ||
    typeof candidate !== 'object' ||
    !Array.isArray(candidate.branches) ||
    !candidate.pricing ||
    !Array.isArray(candidate.orders)
  ) {
    throw new Error('Uploaded backup JSON is missing required KB Smart Print collections.');
  }
  createBackupSnapshot('pre_upload_restore');
  saveDatabase(candidate, false);
  return loadDatabase();
}

export function toPublicBranch(branch: Branch): PublicBranch {
  const { agentKey, ...rest } = branch;
  return {
    ...rest,
    hasAgentConfigured: Boolean(agentKey),
  };
}

export function toPublicStaff(staff: StoredStaffRecord): StaffMember {
  const { passwordHash: _ignored, ...rest } = staff;
  return rest;
}

export function cleanupExpiredUploadedFiles(): { deletedFiles: number; affectedOrders: number } {
  const db = loadDatabase();
  const nowMs = Date.now();
  const completedRetentionMs =
    Math.max(1, db.paymentSettings.fileRetentionHoursAfterComplete || 24) * 3600 * 1000;
  const unpaidRetentionMs =
    Math.max(1, db.paymentSettings.fileRetentionHoursUnpaid || 48) * 3600 * 1000;

  let deletedFiles = 0;
  let affectedOrders = 0;

  for (const order of db.orders) {
    const isCompleted =
      order.printStatus === 'COMPLETED' ||
      order.printStatus === 'CANCELLED' ||
      order.printStatus === 'REFUNDED';
    const isUnpaid = order.paymentStatus === 'AWAITING_PAYMENT';

    const refTime = isCompleted
      ? Date.parse(order.completedAt || order.updatedAt)
      : Date.parse(order.createdAt);

    if (!Number.isFinite(refTime)) continue;

    const shouldDelete =
      (isCompleted && nowMs - refTime > completedRetentionMs) ||
      (isUnpaid && nowMs - refTime > unpaidRetentionMs);

    if (!shouldDelete) continue;

    let orderTouched = false;
    for (const doc of order.documents) {
      if (doc.storedFileName && !doc.fileDeletedAt) {
        const safeFile = path.basename(doc.storedFileName);
        const fullPath = path.resolve(UPLOADS_DIR, safeFile);
        if (fullPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(fullPath)) {
          try {
            fs.unlinkSync(fullPath);
          } catch {
            // ignore
          }
        }
        doc.storedFileName = null;
        doc.fileDeletedAt = new Date().toISOString();
        deletedFiles++;
        orderTouched = true;
      }
    }

    if (orderTouched) {
      affectedOrders++;
      order.auditLog.push({
        timestamp: new Date().toISOString(),
        actor: 'Retention Policy',
        action: 'AUTO_FILE_DELETE',
        note: 'Uploaded customer files removed automatically per retention policy.',
      });
    }
  }

  if (deletedFiles > 0) {
    saveDatabase(db, false);
  }

  return { deletedFiles, affectedOrders };
}
