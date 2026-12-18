import {
  buildMultiBranchWindowsSuiteZipBytes,
  buildWindowsPrintAgentZipBytes,
} from '../server/agentPackage.ts';
import { calculateDocumentQuote, calculateOrderTotals } from '../src/shared/pricing.ts';
import type {
  Branch,
  OrderDocumentItem,
  PricingRule,
  PrintDocumentSettings,
  PrintOrder,
  PromotionBanner,
  StaffRole,
} from '../src/shared/types.ts';
import {
  computeHmacHex,
  generateAgentKey,
  generateOrderId,
  getEffectiveSessionSecret,
  hashPassword,
  randomHex,
  safeCompareSecret,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './crypto.ts';
import {
  atomicClaimOrder,
  createBackupSnapshot,
  createStagedUpload,
  deletePromotion,
  deleteStagedUpload,
  ensureSeeded,
  exportFullDatabaseState,
  findBranchByIdOrCode,
  findOrderById,
  findOrdersByPhoneSuffix,
  findStaffById,
  findStaffByUsername,
  getPaymentSettings,
  getPricing,
  getStagedUpload,
  listBackupSnapshots,
  listBranches,
  listExpiredStagedUploads,
  listOrders,
  listOrdersForBranch,
  listPromotions,
  listStaff,
  recoverPaymentLedger,
  restoreBackupByFileName,
  restoreFromDatabaseState,
  saveOrder,
  savePaymentSettings,
  savePricing,
  toPublicBranch,
  toPublicStaff,
  updateStagedUploadProgress,
  upsertBranch,
  upsertPromotion,
  upsertStaff,
} from './d1Store.ts';
import {
  deleteFileFromDrive,
  getDriveQuota,
  downloadFileFromDrive,
  initiateDriveResumableUpload,
  isDriveStorageConfigured,
  streamCustomerDriveToShopDrive,
  uploadDriveResumableChunk,
  uploadSmallFileToDrive,
} from './driveStorage.ts';
import type { SessionPayload, WorkerEnv, WorkerExecutionContext } from './types.ts';
import { nativeReleaseEnabled, nativeClaimAllowed } from './nativeRelease.ts';

const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB per document
const UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024; // 8 MiB chunks, aligned to Google Drive's 256 KiB requirement
const STAGED_UPLOAD_TTL_MS = 60 * 60 * 1000; // 60 minutes
const SHARE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const LEASE_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
]);

const ALLOWED_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/octet-stream',
]);

function getFileExtension(name: string): string {
  const clean = String(name || '').trim();
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx).toLowerCase() : '';
}

function sanitizeUrl(url: string): string {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function getBaseUrl(request: Request, env: WorkerEnv): string {
  if (env.APP_URL && env.APP_URL !== 'MY_APP_URL') {
    return env.APP_URL.replace(/\/$/, '');
  }
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

function buildCorsHeaders(request: Request, env: WorkerEnv): Record<string, string> {
  const origin = (request.headers.get('Origin') || '').replace(/\/+$/, '');
  if (!origin) return {};
  const allowed = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => Boolean(o) && o !== '*');
  if (allowed.includes(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      Vary: 'Origin',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers':
        'Content-Type,Authorization,X-Agent-Key,X-Branch-Id,X-Chunk-Offset',
    };
  }
  return {};
}

function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

async function readJsonBody<T = Record<string, unknown>>(request: Request): Promise<T | null> {
  const raw = (await request.text()).trim();
  if (!raw) return {} as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function sanitizeOrderForCustomer(order: PrintOrder): PrintOrder {
  return {
    ...order,
    activeClaimToken: null,
    documents: order.documents.map((d) => ({
      ...d,
      storedFileName: null, // Never expose Drive file IDs to customer clients
    })),
  };
}

function releaseOrderAfterVerifiedPayment(
  order: PrintOrder,
  branch: Branch | null,
  bankUtr: string,
  verifiedBy: string,
  method: 'webhook_hmac' | 'admin_bank_reconciliation'
): void {
  const now = new Date().toISOString();
  order.paymentStatus = 'VERIFIED';
  order.payment.verifiedBankUtr = bankUtr;
  order.payment.verifiedAt = now;
  order.payment.verifiedBy = verifiedBy;
  order.payment.verificationMethod = method;
  order.printStatus = branch?.agentStatus === 'online' ? 'QUEUED' : 'QUEUED_AGENT_OFFLINE';
  order.updatedAt = now;
  order.auditLog.push({
    timestamp: now,
    actor: verifiedBy,
    action: 'PAYMENT_VERIFIED_RELEASED',
    note: `Verified UPI settlement (UTR: ${bankUtr}). Order status set to ${order.printStatus}.`,
  });
}

// Atomically release only an unpaid order with a globally unused verified UTR.
async function persistVerifiedRelease(env: WorkerEnv, order: PrintOrder): Promise<boolean> {
  const utr = String(order.payment.verifiedBankUtr || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (utr.length < 8 || utr.length > 36) return false;
  order.payment.verifiedBankUtr = utr;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS verified_payment_ledger (
    utr TEXT PRIMARY KEY, order_id TEXT NOT NULL, recorded_at TEXT NOT NULL
  )`).run();
  // Execute reservation and conditional release in one D1 transaction.
  const reservation = env.DB.prepare(`INSERT OR IGNORE INTO verified_payment_ledger
    (utr, order_id, recorded_at)
    SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM orders WHERE id = ?
      AND payment_status IN ('AWAITING_PAYMENT', 'SUBMITTED_PENDING_VERIFICATION')
      AND print_status = 'AWAITING_PAYMENT')
    AND NOT EXISTS (SELECT 1 FROM orders AS other WHERE other.id <> ?
      AND upper(replace(replace(replace(coalesce(json_extract(other.order_json, '$.payment.verifiedBankUtr'), ''), ' ', ''), '-', ''), '/', '')) = ?)`)
    .bind(utr, order.id, new Date().toISOString(), order.id, order.id, utr);

  const release = env.DB.prepare(`UPDATE orders SET payment_status = ?, print_status = ?, updated_at = ?, order_json = ?
    WHERE id = ? AND payment_status IN ('AWAITING_PAYMENT', 'SUBMITTED_PENDING_VERIFICATION')
    AND print_status = 'AWAITING_PAYMENT'
    AND EXISTS (SELECT 1 FROM verified_payment_ledger WHERE utr = ? AND order_id = ?)
    AND NOT EXISTS (SELECT 1 FROM orders AS other WHERE other.id <> ?
      AND upper(replace(replace(replace(coalesce(json_extract(other.order_json, '$.payment.verifiedBankUtr'), ''), ' ', ''), '-', ''), '/', '')) = ?)`)
    .bind(order.paymentStatus, order.printStatus, order.updatedAt, JSON.stringify(order), order.id, utr, order.id, order.id, utr);
  const results = await env.DB.batch([reservation, release]);
  const releaseResult = results[1] as { meta?: { changes?: number } } | undefined;
  return Number(releaseResult?.meta?.changes || 0) === 1;
}

// Reserve the exact payable amount and insert the order in one SQLite statement.
// Keep a 24-hour reuse quarantine to reduce late-payment collisions.
async function reservePaisaOrder(env: WorkerEnv, order: PrintOrder): Promise<boolean> {
  const basePaisa = Math.round(order.totalAmount * 100);
  if (!Number.isSafeInteger(basePaisa) || basePaisa <= 0) return false;
  const cutoff = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const occupied = await env.DB.prepare(`SELECT DISTINCT round(total_amount * 100) AS paisa
    FROM orders WHERE round(total_amount * 100) BETWEEN ? AND ?
    AND (created_at >= ? OR payment_status IN ('AWAITING_PAYMENT', 'SUBMITTED_PENDING_VERIFICATION'))`)
    .bind(basePaisa + 1, basePaisa + 99, cutoff).all<{ paisa: number }>();
  const used = new Set((occupied.results || []).map(row => Number(row.paisa)));
  let attempts = 0;
  for (let offset = 1; offset <= 99 && attempts < 3; offset++) {
    const candidate = basePaisa + offset;
    if (used.has(candidate)) continue;
    attempts++;
    order.totalAmount = candidate / 100;
    order.payment.amount = order.totalAmount;
    const result = await env.DB.prepare(`INSERT INTO orders
      (id, branch_id, branch_name, customer_name, customer_phone, customer_email, payment_status, print_status, total_amount, active_claim_token, claimed_at, print_attempts, max_print_attempts, created_at, updated_at, completed_at, order_json)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM orders WHERE round(total_amount * 100) = ?
        AND (created_at >= ? OR payment_status IN ('AWAITING_PAYMENT', 'SUBMITTED_PENDING_VERIFICATION')))`)
      .bind(order.id, order.branchId, order.branchName, order.customerName, order.customerPhone,
        order.customerEmail, order.paymentStatus, order.printStatus, order.totalAmount,
        order.activeClaimToken, order.claimedAt, order.printAttempts, order.maxPrintAttempts,
        order.createdAt, order.updatedAt, order.completedAt, JSON.stringify(order), candidate,
        cutoff).run();
    if (Number(result.meta?.changes || 0) === 1) return true;
  }
  order.totalAmount = basePaisa / 100;
  order.payment.amount = order.totalAmount;
  return false;
}

async function requireAdmin(
  request: Request,
  env: WorkerEnv,
  roles?: StaffRole[]
): Promise<{ admin?: SessionPayload; error?: Response }> {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { error: jsonResponse({ error: 'Admin authentication required' }, 401) };
  }
  const token = authHeader.slice(7).trim();
  const session = await verifySessionToken(token, getEffectiveSessionSecret(env));
  if (!session) {
    return {
      error: jsonResponse({ error: 'Session expired or invalid. Please sign in again.' }, 401),
    };
  }
  if (roles && roles.length > 0 && !roles.includes(session.role)) {
    return { error: jsonResponse({ error: 'Insufficient role permissions for this action.' }, 403) };
  }
  return { admin: session };
}

async function requirePrintAgent(
  request: Request,
  env: WorkerEnv
): Promise<{ branch?: Branch; error?: Response }> {
  const key = request.headers.get('X-Agent-Key') || '';
  const branchId = request.headers.get('X-Branch-Id') || '';
  if (!key || !branchId) {
    return { error: jsonResponse({ error: 'Missing X-Agent-Key or X-Branch-Id headers.' }, 401) };
  }
  const branch = await findBranchByIdOrCode(env.DB, branchId);
  if (!branch) {
    return { error: jsonResponse({ error: 'Branch not found.' }, 404) };
  }
  const masterKey = (env.PRINT_AGENT_MASTER_KEY || '').trim();
  const validBranchKey = safeCompareSecret(key, branch.agentKey);
  const validMasterKey = masterKey.length > 0 && safeCompareSecret(key, masterKey);
  if (!validBranchKey && !validMasterKey) {
    return { error: jsonResponse({ error: 'Invalid Print Agent API key.' }, 403) };
  }
  return { branch };
}

async function cleanupExpiredResources(env: WorkerEnv): Promise<{ deletedFiles: number }> {
  const db = env.DB;
  const nowMs = Date.now();
  let deletedFiles = 0;

  // 1. Clean expired staged uploads (abandoned > 60 min)
  const expiredStaged = await listExpiredStagedUploads(db, nowMs - STAGED_UPLOAD_TTL_MS);
  for (const row of expiredStaged) {
    if (row.drive_file_id) {
      if (!isDriveStorageConfigured(env)) continue;
      const ok = await deleteFileFromDrive(env, row.drive_file_id);
      if (!ok) continue;
      deletedFiles++;
    }
    await deleteStagedUpload(db, row.id);
  }

  // 2. Clean expired share target bundles (> 10 min)
  const { results: expiredShares } = await db
    .prepare('SELECT share_id, files_json FROM share_bundles WHERE created_at < ?')
    .bind(nowMs - SHARE_TTL_MS)
    .all<{ share_id: string; files_json: string }>();
  for (const bundle of expiredShares) {
    let allDeleted = true;
    try {
      const files = JSON.parse(bundle.files_json) as Array<{ driveFileId?: string }>;
      for (const f of files) {
        if (!f.driveFileId) continue;
        if (!isDriveStorageConfigured(env) || !(await deleteFileFromDrive(env, f.driveFileId))) {
          allDeleted = false;
        } else {
          deletedFiles++;
        }
      }
    } catch {
      allDeleted = false;
    }
    if (!allDeleted) continue;
    await db.prepare('DELETE FROM share_bundles WHERE share_id = ?').bind(bundle.share_id).run();
  }

  // 3. Enforce retention policy on completed / unpaid orders' Drive files
  const paymentSettings = await getPaymentSettings(db, env);
  const completedMs = (paymentSettings.fileRetentionHoursAfterComplete || 24) * 3600 * 1000;
  const unpaidMs = (paymentSettings.fileRetentionHoursUnpaid || 48) * 3600 * 1000;
  const orders = await listOrders(db);

  for (const order of orders) {
    const isCompletedExpired =
      order.printStatus === 'COMPLETED' &&
      order.completedAt &&
      nowMs - Date.parse(order.completedAt) > completedMs;
    const isUnpaidExpired =
      order.paymentStatus === 'AWAITING_PAYMENT' &&
      order.printStatus === 'AWAITING_PAYMENT' &&
      nowMs - Date.parse(order.createdAt) > unpaidMs;

    if (!isCompletedExpired && !isUnpaidExpired) continue;

    let modified = false;
    for (const doc of order.documents) {
      if (doc.storedFileName && !doc.fileDeletedAt) {
        if (!isDriveStorageConfigured(env)) continue;
        if (!(await deleteFileFromDrive(env, doc.storedFileName))) continue;
        doc.storedFileName = null;
        doc.fileDeletedAt = new Date().toISOString();
        deletedFiles++;
        modified = true;
      }
    }
    if (modified) {
      order.auditLog.push({
        timestamp: new Date().toISOString(),
        actor: 'Retention Policy Worker',
        action: 'PRIVATE_FILES_PURGED',
        note: 'Expired customer documents removed from Google Drive storage per retention policy.',
      });
      await saveOrder(db, order);
    }
  }

  return { deletedFiles };
}

async function handleApiRequest(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();
  const corsHeaders = buildCorsHeaders(request, env);

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const withCors = (res: Response): Response => {
    if (Object.keys(corsHeaders).length === 0) return res;
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(corsHeaders)) {
      headers.set(k, v);
    }
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };

  await ensureSeeded(env.DB, env);

  // =========================================================================
  // PWA WEB SHARE TARGET (Direct WhatsApp / Android Share Sheet)
  // =========================================================================
  if (method === 'POST' && pathname === '/share-target') {
    try {
      const formData = await request.formData();
      const rawFiles = formData.getAll('files');
      const staged: Array<{
        originalName: string;
        mimeType: string;
        size: number;
        driveFileId: string;
      }> = [];

      for (const entry of rawFiles.slice(0, 10)) {
        if (!(entry instanceof File)) continue;
        const ext = getFileExtension(entry.name);
        if (!ALLOWED_EXTENSIONS.has(ext) || entry.size <= 0 || entry.size > MAX_UPLOAD_BYTES) {
          continue;
        }
        const bytes = new Uint8Array(await entry.arrayBuffer());
        const uploaded = await uploadSmallFileToDrive(env, {
          fileName: `share_${Date.now()}_${entry.name.slice(0, 140)}`,
          mimeType: entry.type || 'application/octet-stream',
          bytes,
        });
        staged.push({
          originalName: entry.name.slice(0, 180),
          mimeType: entry.type || 'application/octet-stream',
          size: entry.size,
          driveFileId: uploaded.driveFileId,
        });
      }

      if (staged.length === 0) {
        return Response.redirect(new URL('/?view=print', request.url).toString(), 303);
      }

      const shareId = randomHex(16);
      await env.DB.prepare(
        'INSERT INTO share_bundles (share_id, files_json, created_at) VALUES (?, ?, ?)'
      )
        .bind(shareId, JSON.stringify(staged), Date.now())
        .run();

      return Response.redirect(
        new URL(`/?view=print&shareId=${shareId}`, request.url).toString(),
        303
      );
    } catch {
      return Response.redirect(new URL('/?view=print&shareError=1', request.url).toString(), 303);
    }
  }

  const shareMetaMatch = pathname.match(/^\/api\/share-target\/([a-f0-9]{32})$/);
  if (shareMetaMatch) {
    const shareId = shareMetaMatch[1];
    if (method === 'GET') {
      const row = await env.DB.prepare(
        'SELECT share_id, files_json, created_at FROM share_bundles WHERE share_id = ? LIMIT 1'
      )
        .bind(shareId)
        .first<{ share_id: string; files_json: string; created_at: number }>();
      if (!row || Date.now() - row.created_at > SHARE_TTL_MS) {
        return withCors(jsonResponse({ error: 'Shared files expired or already imported.' }, 404));
      }
      const files = JSON.parse(row.files_json) as Array<{
        originalName: string;
        mimeType: string;
        size: number;
      }>;
      return withCors(
        jsonResponse({
          shareId: row.share_id,
          files: files.map((f, index) => ({
            index,
            name: f.originalName,
            mimeType: f.mimeType,
            size: f.size,
          })),
        })
      );
    }
    if (method === 'DELETE') {
      const row = await env.DB.prepare(
        'SELECT files_json FROM share_bundles WHERE share_id = ? LIMIT 1'
      )
        .bind(shareId)
        .first<{ files_json: string }>();
      if (row) {
        try {
          const files = JSON.parse(row.files_json) as Array<{ driveFileId?: string }>;
          for (const f of files) {
            if (f.driveFileId && isDriveStorageConfigured(env)) {
              await deleteFileFromDrive(env, f.driveFileId);
            }
          }
        } catch {
          // ignore
        }
        await env.DB.prepare('DELETE FROM share_bundles WHERE share_id = ?').bind(shareId).run();
      }
      return withCors(jsonResponse({ ok: true }));
    }
  }

  const shareFileMatch = pathname.match(/^\/api\/share-target\/([a-f0-9]{32})\/(\d+)$/);
  if (method === 'GET' && shareFileMatch) {
    const [, shareId, idxStr] = shareFileMatch;
    const row = await env.DB.prepare(
      'SELECT files_json, created_at FROM share_bundles WHERE share_id = ? LIMIT 1'
    )
      .bind(shareId)
      .first<{ files_json: string; created_at: number }>();
    if (!row || Date.now() - row.created_at > SHARE_TTL_MS) {
      return withCors(jsonResponse({ error: 'Shared file not found.' }, 404));
    }
    const files = JSON.parse(row.files_json) as Array<{
      originalName: string;
      mimeType: string;
      driveFileId: string;
    }>;
    const item = files[Number(idxStr)];
    if (!item?.driveFileId) {
      return withCors(jsonResponse({ error: 'Shared file not found.' }, 404));
    }
    const driveRes = await downloadFileFromDrive(env, item.driveFileId);
    return withCors(
      new Response(driveRes.body, {
        status: 200,
        headers: {
          'Content-Type': item.mimeType || 'application/octet-stream',
          'Content-Disposition': `inline; filename="${item.originalName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`,
        },
      })
    );
  }

  // =========================================================================
  // PUBLIC CUSTOMER API
  // =========================================================================
  if (method === 'GET' && pathname === '/api/public/bootstrap') {
    const [pricing, branches, promotions, paymentSettings] = await Promise.all([
      getPricing(env.DB),
      listBranches(env.DB, true),
      listPromotions(env.DB, true),
      getPaymentSettings(env.DB, env),
    ]);
    return withCors(
      jsonResponse({
        pricing,
        branches: branches.map(toPublicBranch),
        promotions,
        paymentSettings,
      })
    );
  }

  // =========================================================================
  // PERSISTENT 1 GB CHUNKED UPLOADS (D1 + Google Drive Resumable Upload API)
  // =========================================================================
  if (method === 'POST' && pathname === '/api/uploads/init') {
    const body = await readJsonBody<{ fileName?: string; mimeType?: string; totalSize?: number }>(
      request
    );
    if (!body) {
      return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));
    }
    const originalName = String(body.fileName || '').trim().slice(0, 180);
    const mimeType = String(body.mimeType || 'application/octet-stream').trim();
    const totalSize = Number(body.totalSize || 0);

    if (!originalName) {
      return withCors(jsonResponse({ error: 'fileName is required.' }, 400));
    }
    const ext = getFileExtension(originalName);
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return withCors(
        jsonResponse(
          {
            error: `Unsupported file type "${ext}". Allowed: PDF, Word, Excel, PowerPoint, JPG, PNG, WEBP.`,
          },
          400
        )
      );
    }
    if (!Number.isFinite(totalSize) || totalSize <= 0 || totalSize > MAX_UPLOAD_BYTES) {
      return withCors(
        jsonResponse({ error: 'File size must be greater than 0 bytes and up to 1 GB.' }, 400)
      );
    }

    try {
      const uploadId = randomHex(16);
      const resolvedMime = ALLOWED_MIMES.has(mimeType) ? mimeType : 'application/octet-stream';
      const driveFileName = `${Date.now()}_${uploadId.slice(0, 8)}_${originalName}`;
      const driveUploadUrl = await initiateDriveResumableUpload(env, {
        fileName: driveFileName,
        mimeType: resolvedMime,
        totalSize,
      });

      await createStagedUpload(env.DB, {
        id: uploadId,
        original_name: originalName,
        mime_type: resolvedMime,
        expected_size: totalSize,
        received_bytes: 0,
        drive_upload_url: driveUploadUrl,
        drive_file_id: null,
        ready: 0,
        created_at: Date.now(),
      });

      return withCors(
        jsonResponse(
          {
            uploadId,
            chunkSize: UPLOAD_CHUNK_BYTES,
            maxFileBytes: MAX_UPLOAD_BYTES,
          },
          201
        )
      );
    } catch (err) {
      return withCors(
        jsonResponse({ error: (err as Error).message || 'Could not initiate upload.' }, 500)
      );
    }
  }

  const chunkMatch = pathname.match(/^\/api\/uploads\/([a-f0-9]{32})\/chunk$/);
  if (method === 'POST' && chunkMatch) {
    const uploadId = chunkMatch[1];
    const rec = await getStagedUpload(env.DB, uploadId);
    if (!rec || rec.ready || !rec.drive_upload_url) {
      return withCors(
        jsonResponse({ error: 'Upload session not found or already completed.' }, 404)
      );
    }

    const chunkBuf = new Uint8Array(await request.arrayBuffer());
    if (chunkBuf.byteLength === 0) {
      return withCors(jsonResponse({ error: 'Empty chunk received.' }, 400));
    }

    const offsetHeader = request.headers.get('X-Chunk-Offset');
    const requestedOffset = offsetHeader !== null ? Number(offsetHeader) : rec.received_bytes;
    const startOffset =
      Number.isInteger(requestedOffset) && requestedOffset >= 0
        ? requestedOffset
        : rec.received_bytes;

    // Idempotent retry check: if this exact chunk range was already acknowledged by Google Drive
    if (startOffset + chunkBuf.byteLength <= rec.received_bytes) {
      return withCors(
        jsonResponse({
          ok: true,
          uploadId,
          receivedBytes: rec.received_bytes,
          expectedSize: rec.expected_size,
        })
      );
    }

    if (startOffset + chunkBuf.byteLength > rec.expected_size || rec.expected_size > MAX_UPLOAD_BYTES) {
      return withCors(jsonResponse({ error: 'Chunk exceeds declared file size or 1 GB limit.' }, 413));
    }

    try {
      const result = await uploadDriveResumableChunk(
        rec.drive_upload_url,
        chunkBuf,
        startOffset,
        rec.expected_size,
        rec.mime_type
      );

      await updateStagedUploadProgress(
        env.DB,
        uploadId,
        result.nextOffset,
        result.driveFileId || null,
        result.complete
      );

      return withCors(
        jsonResponse({
          ok: true,
          uploadId,
          receivedBytes: result.nextOffset,
          expectedSize: rec.expected_size,
        })
      );
    } catch (err) {
      return withCors(
        jsonResponse({ error: (err as Error).message || 'Failed to stream chunk to Google Drive.' }, 500)
      );
    }
  }

  const completeMatch = pathname.match(/^\/api\/uploads\/([a-f0-9]{32})\/complete$/);
  if (method === 'POST' && completeMatch) {
    const uploadId = completeMatch[1];
    const rec = await getStagedUpload(env.DB, uploadId);
    if (!rec) {
      return withCors(jsonResponse({ error: 'Upload session not found.' }, 404));
    }
    if (!rec.drive_file_id || rec.received_bytes <= 0) {
      return withCors(
        jsonResponse(
          { error: 'Upload is incomplete — final chunk has not finished writing to Google Drive.' },
          400
        )
      );
    }
    if (!rec.ready) {
      await updateStagedUploadProgress(env.DB, uploadId, rec.received_bytes, rec.drive_file_id, true);
    }
    return withCors(
      jsonResponse({
        stagedUploadId: rec.id,
        originalName: rec.original_name,
        mimeType: rec.mime_type,
        sizeBytes: rec.received_bytes,
      })
    );
  }

  // Stream a customer's Google Drive file directly into shop Google Drive (up to 1 GB)
  if (method === 'POST' && pathname === '/api/drive/import') {
    const authHeader = request.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ') || authHeader.length < 20) {
      return withCors(jsonResponse({ error: 'Google Drive authorization token is required.' }, 401));
    }
    const body = await readJsonBody<{ fileId?: string; fileName?: string; mimeType?: string }>(
      request
    );
    if (!body) {
      return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));
    }
    const fileId = String(body.fileId || '').trim();
    if (!/^[a-zA-Z0-9_-]{5,120}$/.test(fileId)) {
      return withCors(jsonResponse({ error: 'Invalid Google Drive fileId.' }, 400));
    }
    const rawName = String(body.fileName || 'drive-document.pdf').trim().slice(0, 170);
    const sourceMime = String(body.mimeType || 'application/octet-stream').trim();

    const isGoogleWorkspaceDoc =
      sourceMime === 'application/vnd.google-apps.document' ||
      sourceMime === 'application/vnd.google-apps.spreadsheet' ||
      sourceMime === 'application/vnd.google-apps.presentation';

    const finalName = isGoogleWorkspaceDoc
      ? rawName.toLowerCase().endsWith('.pdf')
        ? rawName
        : `${rawName}.pdf`
      : rawName;
    const ext = getFileExtension(finalName);
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return withCors(
        jsonResponse(
          {
            error: `Unsupported Drive file type "${ext}". Allowed: PDF, Google Docs/Sheets/Slides, Word, Excel, PowerPoint, JPG, PNG, WEBP.`,
          },
          400
        )
      );
    }

    try {
      const streamed = await streamCustomerDriveToShopDrive(env, {
        customerAuthHeader: authHeader,
        sourceFileId: fileId,
        finalName: `${Date.now()}_${finalName}`,
        sourceMime,
        isGoogleWorkspaceDoc,
        maxBytes: MAX_UPLOAD_BYTES,
      });

      const uploadId = randomHex(16);
      await createStagedUpload(env.DB, {
        id: uploadId,
        original_name: finalName,
        mime_type: ALLOWED_MIMES.has(streamed.resolvedMime)
          ? streamed.resolvedMime
          : 'application/octet-stream',
        expected_size: streamed.sizeBytes,
        received_bytes: streamed.sizeBytes,
        drive_upload_url: null,
        drive_file_id: streamed.driveFileId,
        ready: 1,
        created_at: Date.now(),
      });

      return withCors(
        jsonResponse({
          stagedUploadId: uploadId,
          originalName: finalName,
          mimeType: streamed.resolvedMime,
          sizeBytes: streamed.sizeBytes,
        })
      );
    } catch (err) {
      return withCors(
        jsonResponse(
          { error: (err as Error).message || 'Could not stream file from Google Drive.' },
          500
        )
      );
    }
  }

  // =========================================================================
  // CREATE PRINT ORDER (Reuses src/shared/pricing.ts + Auto Printer Routing)
  // =========================================================================
  if (method === 'POST' && pathname === '/api/orders') {
    const newlyUploadedDriveIds: string[] = [];
    const rollbackNewDriveFiles = async () => {
      for (const id of newlyUploadedDriveIds) {
        await deleteFileFromDrive(env, id);
      }
    };

    try {
      const formData = await request.formData();
      const metadataRaw = String(formData.get('metadata') || '');
      if (!metadataRaw) {
        return withCors(jsonResponse({ error: 'Order metadata is required.' }, 400));
      }

      let meta: {
        branchId: string;
        customerName?: string;
        customerPhone?: string;
        customerEmail?: string;
        promoCode?: string;
        items: Array<{
          clientId: string;
          totalPages: number;
          stagedUploadId?: string;
          settings: PrintDocumentSettings;
        }>;
      };
      try {
        meta = JSON.parse(metadataRaw);
      } catch {
        return withCors(jsonResponse({ error: 'Order metadata payload is malformed JSON.' }, 400));
      }

      const branch = await findBranchByIdOrCode(env.DB, String(meta.branchId || ''));
      if (!branch || !branch.isActive) {
        return withCors(jsonResponse({ error: 'Selected branch is invalid or inactive.' }, 400));
      }

      const rawName = String(meta.customerName || '').trim().slice(0, 80);
      const customerName = rawName.length >= 2 ? rawName : 'Walk-in Customer';
      const customerPhone = String(meta.customerPhone || '')
        .replace(/[^\d+\s-]/g, '')
        .trim()
        .slice(0, 20);
      const customerEmail = String(meta.customerEmail || '').trim().slice(0, 100);

      if (!Array.isArray(meta.items) || meta.items.length === 0) {
        return withCors(
          jsonResponse(
            { error: 'At least one uploaded document with print settings is required.' },
            400
          )
        );
      }

      const multipartFiles = formData
        .getAll('files')
        .filter((f): f is File => f instanceof File);

      const resolvedSources: Array<{
        originalName: string;
        driveFileId: string;
        mimeType: string;
        sizeBytes: number;
        stagedIdToConsume?: string;
      }> = [];
      let multipartIdx = 0;

      for (const itemMeta of meta.items) {
        if (itemMeta.stagedUploadId) {
          const staged = await getStagedUpload(env.DB, String(itemMeta.stagedUploadId));
          if (!staged || !staged.ready || !staged.drive_file_id) {
            await rollbackNewDriveFiles();
            return withCors(
              jsonResponse(
                {
                  error:
                    'One of the large/Google Drive uploaded files expired. Please re-attach it.',
                },
                400
              )
            );
          }
          resolvedSources.push({
            originalName: staged.original_name,
            driveFileId: staged.drive_file_id,
            mimeType: staged.mime_type,
            sizeBytes: staged.received_bytes,
            stagedIdToConsume: staged.id,
          });
        } else {
          const file = multipartFiles[multipartIdx++];
          if (!file) {
            await rollbackNewDriveFiles();
            return withCors(
              jsonResponse(
                { error: 'Each uploaded document must include matching print settings.' },
                400
              )
            );
          }
          const ext = getFileExtension(file.name);
          if (!ALLOWED_EXTENSIONS.has(ext)) {
            await rollbackNewDriveFiles();
            return withCors(
              jsonResponse(
                {
                  error: `Unsupported file type "${ext}". Allowed: PDF, Word, Excel, PowerPoint, JPG, PNG, WEBP.`,
                },
                400
              )
            );
          }
          if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
            await rollbackNewDriveFiles();
            return withCors(
              jsonResponse({ error: `Invalid file size for "${file.name}".` }, 400)
            );
          }
          const bytes = new Uint8Array(await file.arrayBuffer());
          const mimeType = ALLOWED_MIMES.has(file.type) ? file.type : 'application/octet-stream';
          const uploaded = await uploadSmallFileToDrive(env, {
            fileName: `${Date.now()}_${crypto.randomUUID()}${ext}`,
            mimeType,
            bytes,
          });
          newlyUploadedDriveIds.push(uploaded.driveFileId);
          resolvedSources.push({
            originalName: file.name,
            driveFileId: uploaded.driveFileId,
            mimeType,
            sizeBytes: file.size,
          });
        }
      }

      const [pricingSnapshot, paymentSettings, activePromos] = await Promise.all([
        getPricing(env.DB),
        getPaymentSettings(env.DB, env),
        listPromotions(env.DB, true),
      ]);

      const docItems: OrderDocumentItem[] = [];
      const quotes = [];

      for (let i = 0; i < meta.items.length; i++) {
        const srcFile = resolvedSources[i];
        const itemMeta = meta.items[i];
        const totalPages = Math.max(1, Math.min(2000, Math.floor(Number(itemMeta.totalPages) || 1)));
        const s = itemMeta.settings;

        const sanitizedSettings: PrintDocumentSettings = {
          paperSize: s.paperSize === 'A3' ? 'A3' : 'A4',
          colorMode: s.colorMode === 'color' ? 'color' : 'bw',
          sides: s.sides === 'double' ? 'double' : 'single',
          orientation:
            s.orientation === 'portrait' || s.orientation === 'landscape' ? s.orientation : 'auto',
          detectedOrientation: s.detectedOrientation === 'landscape' ? 'landscape' : 'portrait',
          duplexEdge:
            s.duplexEdge === 'long-edge' || s.duplexEdge === 'short-edge' ? s.duplexEdge : 'auto',
          copies: Math.max(1, Math.min(500, Math.floor(Number(s.copies) || 1))),
          pageRange: String(s.pageRange || 'all').trim().slice(0, 80) || 'all',
          pagesPerSheet: [1, 2, 4, 6, 9, 16].includes(Number(s.pagesPerSheet))
            ? (Number(s.pagesPerSheet) as PrintDocumentSettings['pagesPerSheet'])
            : 1,
        };

        const quote = calculateDocumentQuote(totalPages, sanitizedSettings, pricingSnapshot);
        if (quote.rangeError) {
          await rollbackNewDriveFiles();
          return withCors(
            jsonResponse({ error: `Document "${srcFile.originalName}": ${quote.rangeError}` }, 400)
          );
        }
        quotes.push(quote);

        docItems.push({
          id: crypto.randomUUID(),
          originalName: srcFile.originalName.slice(0, 180),
          // Stores Google Drive File ID internally (stripped by sanitizeOrderForCustomer)
          storedFileName: srcFile.driveFileId,
          mimeType: srcFile.mimeType,
          sizeBytes: srcFile.sizeBytes,
          totalPages,
          selectedPagesCount: quote.selectedPagesCount,
          effectiveSheets: quote.totalPhysicalSheets,
          settings: sanitizedSettings,
          resolvedOrientation: quote.resolvedOrientation,
          resolvedDuplexEdge: quote.resolvedDuplexEdge,
          routedPrinterId: quote.routedPrinterId,
          routedPrinterName: quote.routedPrinterName,
          routingWarning: quote.routingWarning,
          quotedUnitRate: quote.unitRate,
          quotedLineTotal: quote.lineTotal,
          fileDeletedAt: null,
        });
      }

      let promoDiscountPercent = 0;
      let promoCodeApplied: string | null = null;
      const requestedCode = String(meta.promoCode || '').trim().toUpperCase();
      if (requestedCode) {
        const promo = activePromos.find(
          (p) => p.isActive && p.discountCode && p.discountCode.toUpperCase() === requestedCode
        );
        if (promo && promo.discountPercent > 0) {
          promoDiscountPercent = promo.discountPercent;
          promoCodeApplied = promo.discountCode.toUpperCase();
        }
      }

      const totals = calculateOrderTotals(quotes, pricingSnapshot, promoDiscountPercent);
      const orderId = generateOrderId();
      const now = new Date().toISOString();

      const order: PrintOrder = {
        id: orderId,
        branchId: branch.id,
        branchName: branch.name,
        customerName,
        customerPhone,
        customerEmail,
        documents: docItems,
        pricingSnapshot,
        subtotal: totals.subtotal,
        discountAmount: totals.discountAmount,
        promoCodeApplied,
        totalAmount: totals.totalAmount,
        paymentStatus: 'AWAITING_PAYMENT',
        printStatus: 'AWAITING_PAYMENT',
        payment: {
          provider: paymentSettings.webhookConfigured
            ? 'UPI_GATEWAY_WEBHOOK'
            : 'UPI_DIRECT_BANK_VERIFY',
          upiVpa: paymentSettings.upiVpa,
          merchantName: paymentSettings.merchantName,
          amount: totals.totalAmount,
          currency: 'INR',
          customerSubmittedUtr: null,
          verifiedBankUtr: null,
          verifiedAt: null,
          verifiedBy: null,
          verificationMethod: null,
          refundedAt: null,
          refundReason: null,
          refundReference: null,
        },
        printAttempts: 0,
        maxPrintAttempts: 3,
        activeClaimToken: null,
        claimedAt: null,
        reprintAuthorizedCount: 0,
        lastPrinterError: null,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
        auditLog: [
          {
            timestamp: now,
            actor: `Customer (${customerName})`,
            action: 'ORDER_CREATED',
            note: `Created order with ${docItems.length} document(s) for ${branch.name}. Awaiting verified UPI payment.`,
          },
        ],
      };

      if (!(await reservePaisaOrder(env, order))) {
        await rollbackNewDriveFiles();
        return withCors(jsonResponse({ error: 'Payment amount slots busy. Please try again later.' }, 409));
      }

      // Consume staged upload records now that the order owns those Google Drive file IDs
      for (const src of resolvedSources) {
        if (src.stagedIdToConsume) {
          await deleteStagedUpload(env.DB, src.stagedIdToConsume);
        }
      }

      const upiUri = `upi://pay?pa=${encodeURIComponent(order.payment.upiVpa)}&pn=${encodeURIComponent(order.payment.merchantName)}&am=${order.totalAmount.toFixed(2)}&cu=INR&tr=${encodeURIComponent(order.id)}&tn=${encodeURIComponent(`KB Smart Print ${order.id}`)}`;

      return withCors(
        jsonResponse(
          {
            order: sanitizeOrderForCustomer(order),
            upiUri,
            baseAmount: totals.totalAmount,
            paisaAdjustment: Math.round((order.totalAmount - totals.totalAmount) * 100) / 100,
            paymentExpiresAt: new Date(Date.parse(order.createdAt) + 15 * 60 * 1000).toISOString(),
            branchOnline: branch.agentStatus === 'online',
          },
          201
        )
      );
    } catch (err) {
      await rollbackNewDriveFiles();
      return withCors(
        jsonResponse({ error: (err as Error).message || 'Unable to create print order.' }, 500)
      );
    }
  }

  // Submit customer UTR reference (records only — never auto-verifies!)
  const utrMatch = pathname.match(/^\/api\/orders\/([^/]+)\/submit-utr$/);
  if (method === 'POST' && utrMatch) {
    const orderId = decodeURIComponent(utrMatch[1]);
    const order = await findOrderById(env.DB, orderId);
    if (!order) return withCors(jsonResponse({ error: 'Order not found.' }, 404));
    if (order.paymentStatus === 'VERIFIED') {
      return withCors(
        jsonResponse({
          order: sanitizeOrderForCustomer(order),
          message: 'Payment already verified.',
        })
      );
    }
    if (!['AWAITING_PAYMENT', 'SUBMITTED_PENDING_VERIFICATION'].includes(order.paymentStatus) ||
        order.printStatus !== 'AWAITING_PAYMENT') {
      return withCors(jsonResponse({ error: 'Order is not eligible for payment submission.' }, 409));
    }
    const body = await readJsonBody<{ utr?: string }>(request);
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    const utr = String(body.utr || '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .trim()
      .toUpperCase();
    if (utr.length < 8 || utr.length > 32) {
      return withCors(
        jsonResponse(
          {
            error:
              'Please enter a valid UPI Transaction Reference / UTR number (minimum 8 characters).',
          },
          400
        )
      );
    }

    const previousUpdatedAt = order.updatedAt;
    const now = new Date().toISOString();
    order.payment.customerSubmittedUtr = utr;
    order.paymentStatus = 'SUBMITTED_PENDING_VERIFICATION';
    order.updatedAt = now;
    order.auditLog.push({
      timestamp: now,
      actor: `Customer (${order.customerName})`,
      action: 'UTR_SUBMITTED',
      note: `Submitted UTR ${utr} for bank verification. Print job remains held until verified settlement.`,
    });
    const updated = await env.DB.prepare(`UPDATE orders SET payment_status = ?, updated_at = ?, order_json = ?
      WHERE id = ? AND payment_status IN ('AWAITING_PAYMENT', 'SUBMITTED_PENDING_VERIFICATION')
      AND print_status = 'AWAITING_PAYMENT' AND updated_at = ?`)
      .bind(order.paymentStatus, now, JSON.stringify(order), order.id, previousUpdatedAt).run();
    if (Number(updated.meta?.changes || 0) !== 1)
      return withCors(jsonResponse({ error: 'Order changed; refresh its status before retrying.' }, 409));

    return withCors(
      jsonResponse({
        order: sanitizeOrderForCustomer(order),
        message:
          'UTR reference recorded. Printing will start automatically once your UPI payment is confirmed by the payment gateway or verified in the shop bank account.',
      })
    );
  }

  // Track order by Order ID or phone number
  if (method === 'GET' && pathname === '/api/orders/track') {
    const orderId = (url.searchParams.get('orderId') || '').trim().toUpperCase();
    const phone = (url.searchParams.get('phone') || '').replace(/\D/g, '');

    if (orderId) {
      const order = await findOrderById(env.DB, orderId);
      if (!order) {
        return withCors(jsonResponse({ error: `Order "${orderId}" not found.` }, 404));
      }
      const branch = await findBranchByIdOrCode(env.DB, order.branchId);
      const expiry = Date.parse(order.createdAt) + 15 * 60 * 1000;
      const paymentExpired = !Number.isFinite(expiry) || Date.now() >= expiry;
      const canPay = !paymentExpired && order.paymentStatus === 'AWAITING_PAYMENT' && order.printStatus === 'AWAITING_PAYMENT';
      const upiUri = canPay ? `upi://pay?pa=${encodeURIComponent(order.payment.upiVpa)}&pn=${encodeURIComponent(order.payment.merchantName)}&am=${order.totalAmount.toFixed(2)}&cu=INR&tr=${encodeURIComponent(order.id)}&tn=${encodeURIComponent(`KB Smart Print ${order.id}`)}` : '';
      return withCors(
        jsonResponse({
          orders: [sanitizeOrderForCustomer(order)],
          upiUri,
          paymentExpired,
          paymentExpiresAt: Number.isFinite(expiry) ? new Date(expiry).toISOString() : null,
          branchOnline: branch?.agentStatus === 'online',
        })
      );
    }

    if (phone.length >= 10) {
      const matching = (await findOrdersByPhoneSuffix(env.DB, phone.slice(-10))).map(
        sanitizeOrderForCustomer
      );
      return withCors(jsonResponse({ orders: matching }));
    }

    return withCors(
      jsonResponse({ error: 'Provide an Order ID or 10-digit mobile number to track.' }, 400)
    );
  }

  // =========================================================================
  // VERIFIED UPI PAYMENT GATEWAY WEBHOOK (HMAC-SHA256 over raw body bytes)
  // =========================================================================
  // Notification bridge: evidence only, never a bank settlement authorization.
  if (method === 'POST' && pathname === '/api/webhooks/gpay-notification') {
    const secret = (env.GPAY_NOTIFICATION_SECRET || '').trim();
    const packageName = (env.GPAY_NOTIFICATION_PACKAGE || '').trim();
    if (secret.length < 32 || !packageName) return withCors(jsonResponse({ error: 'Notification bridge not configured.' }, 503));
    if (!safeCompareSecret(request.headers.get('x-webhook-secret') || '', secret)) {
      return withCors(jsonResponse({ error: 'Unauthorized.' }, 401));
    }
    const raw = await request.text();
    if (raw.length > 8192) return withCors(jsonResponse({ error: 'Payload too large.' }, 413));
    let body: { title?: string; text?: string; packageName?: string };
    try { body = JSON.parse(raw); } catch { return withCors(jsonResponse({ error: 'Invalid JSON.' }, 400)); }
    if (!body || body.packageName !== packageName || typeof body.title !== 'string' || typeof body.text !== 'string') {
      return withCors(jsonResponse({ error: 'Unexpected notification source or format.' }, 400));
    }
    const message = body.title + ' ' + body.text;
    if (!/\b(received|credited)\b/i.test(message) || /\b(failed|pending|requested|refund|reversed|debited|sent|not received)\b/i.test(message)) {
      return withCors(jsonResponse({ received: true, matched: false }));
    }
    const amounts = [...message.matchAll(/(?:₹|\bRs\.?\s*|\bINR\s*)([0-9]+(?:\.[0-9]{1,2})?)(?![0-9.,])/gi)];
    const values = [...new Set(amounts.map(m => Math.round(Number(m[1]) * 100)))];
    if (values.length !== 1 || !Number.isSafeInteger(values[0]) || values[0] <= 0) {
      return withCors(jsonResponse({ received: true, matched: false }));
    }
    const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const candidates = await env.DB.prepare(`SELECT id FROM orders WHERE round(total_amount * 100) = ?
      AND created_at >= ? AND payment_status IN ('AWAITING_PAYMENT','SUBMITTED_PENDING_VERIFICATION')
      AND print_status = 'AWAITING_PAYMENT' LIMIT 2`).bind(values[0], cutoff).all<{ id: string }>();
    if (candidates.results.length !== 1) return withCors(jsonResponse({ received: true, matched: false }));
    const orderId = candidates.results[0].id;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(packageName + '\\n' + message.trim()));
    const fingerprint = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    // Store only minimal evidence; no notification text or customer identifiers.
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS gpay_notification_evidence
      (fingerprint TEXT PRIMARY KEY, order_id TEXT NOT NULL, amount_paisa INTEGER NOT NULL, received_at TEXT NOT NULL)`).run();
    const inserted = await env.DB.prepare(`INSERT OR IGNORE INTO gpay_notification_evidence
      (fingerprint, order_id, amount_paisa, received_at) VALUES (?, ?, ?, ?)`)
      .bind(fingerprint, orderId, values[0], new Date().toISOString()).run();
    return withCors(jsonResponse({ received: true, matched: true, duplicate: !inserted.meta?.changes, verificationRequired: true }));
  }

  // Owner-only evidence review; notifications are never settlement proof.
  if (method === 'GET' && pathname === '/api/admin/payment-notification-evidence') {
    const { error } = await requireAdmin(request, env, ['owner']);
    if (error) return withCors(error);
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS gpay_notification_evidence
      (fingerprint TEXT PRIMARY KEY, order_id TEXT NOT NULL, amount_paisa INTEGER NOT NULL, received_at TEXT NOT NULL)`).run();
    const evidence = await env.DB.prepare(`SELECT e.order_id, e.amount_paisa, e.received_at,
      o.payment_status, o.print_status FROM gpay_notification_evidence e
      LEFT JOIN orders o ON o.id = e.order_id ORDER BY e.received_at DESC LIMIT 100`).all();
    return withCors(jsonResponse({ evidence: evidence.results || [], verificationRequired: true }));
  }

  if (method === 'POST' && pathname === '/api/payments/webhook') {
    const webhookSecret = (env.PAYMENT_WEBHOOK_SECRET || '').trim();
    if (!webhookSecret) {
      return withCors(
        jsonResponse(
          {
            error:
              'Payment webhook verification secret (PAYMENT_WEBHOOK_SECRET) is not configured on the Worker.',
          },
          503
        )
      );
    }

    const signature =
      request.headers.get('x-kb-payment-signature') ||
      request.headers.get('x-razorpay-signature') ||
      '';
    const rawBytes = new Uint8Array(await request.arrayBuffer());
    if (!signature || rawBytes.byteLength === 0) {
      return withCors(jsonResponse({ error: 'Missing webhook signature.' }, 401));
    }

    const expectedSig = await computeHmacHex(rawBytes, webhookSecret);
    if (!safeCompareSecret(signature, expectedSig)) {
      return withCors(jsonResponse({ error: 'Invalid webhook signature.' }, 401));
    }

    let payload: {
      orderId?: string;
      status?: string;
      amount?: number;
      bankUtr?: string;
      paidAt?: string;
    };
    try {
      payload = JSON.parse(new TextDecoder().decode(rawBytes));
    } catch {
      return withCors(jsonResponse({ error: 'Invalid JSON webhook payload.' }, 400));
    }

    const { orderId, status, amount, bankUtr, paidAt } = payload || {};
    if (!orderId || status !== 'CAPTURED' || !bankUtr) {
      return withCors(
        jsonResponse(
          { error: 'Webhook payload must include orderId, status=CAPTURED, and bankUtr.' },
          400
        )
      );
    }

    const order = await findOrderById(env.DB, orderId);
    if (!order) return withCors(jsonResponse({ error: 'Order not found.' }, 404));

    if (typeof amount !== 'number' || !Number.isFinite(amount) || Math.round(amount * 100) !== Math.round(order.totalAmount * 100) || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
      return withCors(
        jsonResponse({ error: 'Paid amount does not match quoted order total.' }, 400)
      );
    }

    if (order.paymentStatus !== 'VERIFIED') {
      const paidMs = typeof paidAt === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(paidAt) ? Date.parse(paidAt) : NaN;
      const createdMs = Date.parse(order.createdAt);
      if (!Number.isFinite(paidMs) || !Number.isFinite(createdMs) ||
          paidMs < createdMs || paidMs > createdMs + 15 * 60 * 1000 || paidMs > Date.now()) {
        return withCors(jsonResponse({ error: 'Payment timestamp missing or outside order payment window. Reconciliation required.' }, 409));
      }
      const branch = await findBranchByIdOrCode(env.DB, order.branchId);
      releaseOrderAfterVerifiedPayment(
        order,
        branch,
        bankUtr,
        'UPI Payment Gateway Webhook',
        'webhook_hmac'
      );
      if (!(await persistVerifiedRelease(env, order))) {
        return withCors(jsonResponse({ error: 'Duplicate UTR or order no longer eligible for payment approval.' }, 409));
      }
    }

    return withCors(
      jsonResponse({ received: true, orderId: order.id, printStatus: order.printStatus })
    );
  }

  // =========================================================================
  // WINDOWS PRINT AGENT API (100% API Compatibility)
  // =========================================================================
  if (method === 'POST' && pathname === '/api/agent/heartbeat') {
    const { branch, error } = await requirePrintAgent(request, env);
    if (error || !branch) return withCors(error!);

    const body = await readJsonBody<{
      agentVersion?: string;
      hostname?: string;
      printers?: Array<{
        modelId: string;
        status: string;
        portName?: string;
        driverName?: string;
        lastError?: string | null;
      }>;
    }>(request);
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    const now = new Date().toISOString();
    branch.agentStatus = 'online';
    branch.agentLastHeartbeatAt = now;
    branch.agentVersion = String(body.agentVersion || '1.1.0').slice(0, 32);
    if (typeof body.hostname === 'string' && body.hostname.trim()) {
      branch.agentHostname = body.hostname.trim().slice(0, 80);
    }

    const incomingPrinters = Array.isArray(body.printers) ? body.printers : [];
    const allowedStatuses = ['online', 'offline', 'busy', 'paper_jam', 'low_ink', 'error'];
    for (const reported of incomingPrinters) {
      const target = branch.printers.find((p) => p.modelId === reported.modelId);
      if (target) {
        if (allowedStatuses.includes(reported.status)) {
          target.status = reported.status as typeof target.status;
        }
        if (typeof reported.portName === 'string') {
          target.portName = reported.portName.trim().slice(0, 80) || null;
        }
        if (typeof reported.driverName === 'string') {
          target.driverName = reported.driverName.trim().slice(0, 120) || null;
        }
        target.lastUpdatedAt = now;
        target.lastError = reported.lastError ? String(reported.lastError).slice(0, 200) : null;
      }
    }

    await upsertBranch(env.DB, branch);

    // Recover QUEUED_AGENT_OFFLINE verified orders back to QUEUED
    const branchOrders = await listOrdersForBranch(env.DB, branch.id);
    let recovered = 0;
    for (const order of branchOrders) {
      if (order.paymentStatus === 'VERIFIED' && order.printStatus === 'QUEUED_AGENT_OFFLINE') {
        order.printStatus = 'QUEUED';
        order.updatedAt = now;
        order.auditLog.push({
          timestamp: now,
          actor: 'Windows Print Agent',
          action: 'QUEUE_RECOVERED',
          note: 'Shop computer reconnected; verified order moved back into active print queue.',
        });
        await saveOrder(env.DB, order);
        recovered++;
      }
    }

    return withCors(jsonResponse({ ok: true, recoveredOrders: recovered, serverTime: now }));
  }

  // Read-only authenticated release gate for the native Windows agent.
  if (method === 'POST' && pathname === '/api/agent/release-status') {
    const { branch, error } = await requirePrintAgent(request, env);
    if (error || !branch) return withCors(error!);
    const releaseRequest = await request.json().catch(() => null) as { protocolVersion?: unknown } | null;
    if (releaseRequest?.protocolVersion !== 3)
      return withCors(jsonResponse({ error: 'Unsupported native agent release protocol.' }, 400));
    return withCors(jsonResponse({ ok: true, branchId: branch.id, protocolVersion: 3,
      livePrintingEnabled: nativeReleaseEnabled(env.KB_LIVE_PRINTING, env.KB_LIVE_BRANCH_IDS, branch.id) }));
  }

  if (method === 'POST' && pathname === '/api/agent/jobs/claim') {
    const { branch, error } = await requirePrintAgent(request, env);
    if (error || !branch) return withCors(error!);
    // New native clients explicitly opt in to this gate; preserve existing legacy clients.
    const claimRequest = await request.json().catch(() => null) as { protocolVersion?: unknown } | null;
    if (!nativeClaimAllowed(claimRequest?.protocolVersion,
        nativeReleaseEnabled(env.KB_LIVE_PRINTING, env.KB_LIVE_BRANCH_IDS, branch.id)))
      return withCors(jsonResponse({ error: 'Native live printing is not enabled.' }, 403));

    const nowMs = Date.now();
    const branchOrders = await listOrdersForBranch(env.DB, branch.id);

    // Never automatically requeue a stale physical print claim: output may already exist.
    for (const order of branchOrders) {
      if (order.paymentStatus !== 'VERIFIED' || order.printStatus !== 'PRINTING' ||
          !order.claimedAt || nowMs - Date.parse(order.claimedAt) <= LEASE_TIMEOUT_MS) continue;
      const oldToken = order.activeClaimToken;
      const oldClaimedAt = order.claimedAt;
      order.printStatus = 'FAILED';
      order.lastPrinterError = 'Print outcome uncertain after agent interruption. Inspect printer before authorizing reprint.';
      order.updatedAt = new Date().toISOString();
      order.activeClaimToken = null;
      order.claimedAt = null;
      order.auditLog.push({ timestamp: order.updatedAt, actor: 'Queue Recovery',
        action: 'LEASE_EXPIRED_REVIEW', note: order.lastPrinterError });
      await env.DB.prepare(`UPDATE orders SET print_status = ?, active_claim_token = NULL,
        claimed_at = NULL, updated_at = ?, order_json = ?
        WHERE id = ? AND print_status = 'PRINTING' AND active_claim_token = ? AND claimed_at = ?`)
        .bind(order.printStatus, order.updatedAt, JSON.stringify(order), order.id, oldToken, oldClaimedAt).run();
    }

    // FIFO oldest verified QUEUED order first — with D1 atomic compare-and-swap lock
    for (const candidate of branchOrders) {
      if (
        candidate.paymentStatus !== 'VERIFIED' ||
        candidate.printStatus !== 'QUEUED' ||
        candidate.activeClaimToken ||
        candidate.printAttempts >= candidate.maxPrintAttempts
      ) {
        continue;
      }

      const now = new Date().toISOString();
      const claimToken = randomHex(20);
      candidate.printStatus = 'PRINTING';
      candidate.activeClaimToken = claimToken;
      candidate.claimedAt = now;
      candidate.printAttempts += 1;
      candidate.updatedAt = now;
      candidate.auditLog.push({
        timestamp: now,
        actor: 'Windows Print Agent',
        action: 'JOB_CLAIMED',
        note: `Claimed verified print job (attempt #${candidate.printAttempts}). Duplicate-print lock active.`,
      });

      const won = await atomicClaimOrder(env.DB, candidate, claimToken);
      if (won) {
        return withCors(jsonResponse({ order: candidate, claimToken }));
      }
    }

    return withCors(jsonResponse({ order: null }));
  }

  // Stream stored Google Drive document strictly to the Print Agent holding the active claimToken
  const agentFileMatch = pathname.match(/^\/api\/agent\/files\/([^/]+)\/([^/]+)$/);
  if (method === 'GET' && agentFileMatch) {
    const { branch, error } = await requirePrintAgent(request, env);
    if (error || !branch) return withCors(error!);

    const orderId = decodeURIComponent(agentFileMatch[1]);
    const docId = decodeURIComponent(agentFileMatch[2]);
    const claimToken = url.searchParams.get('claimToken') || '';

    const order = await findOrderById(env.DB, orderId);
    if (!order || order.branchId !== branch.id || order.paymentStatus !== 'VERIFIED') {
      return withCors(
        jsonResponse({ error: 'Order is not eligible for print file download.' }, 403)
      );
    }
    if (!order.activeClaimToken || !safeCompareSecret(claimToken, order.activeClaimToken)) {
      return withCors(jsonResponse({ error: 'Invalid or expired print claim token.' }, 403));
    }

    const doc = order.documents.find((d) => d.id === docId);
    if (!doc || !doc.storedFileName) {
      return withCors(
        jsonResponse({ error: 'Document file not found or already deleted.' }, 404)
      );
    }

    try {
      const driveRes = await downloadFileFromDrive(env, doc.storedFileName);
      return withCors(
        new Response(driveRes.body, {
          status: 200,
          headers: {
            'Content-Type': doc.mimeType || 'application/octet-stream',
            'Content-Disposition': `attachment; filename="${doc.originalName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`,
          },
        })
      );
    } catch (err) {
      return withCors(
        jsonResponse(
          { error: (err as Error).message || 'Stored document file is unavailable.' },
          404
        )
      );
    }
  }

  const renewMatch = pathname.match(/^\/api\/agent\/jobs\/([^/]+)\/renew$/);
  if (method === 'POST' && renewMatch) {
    const { branch, error } = await requirePrintAgent(request, env);
    if (error || !branch) return withCors(error!);
    const order = await findOrderById(env.DB, decodeURIComponent(renewMatch[1]));
    const body = await readJsonBody<{ claimToken?: string }>(request);
    if (!order || order.branchId !== branch.id || order.paymentStatus !== 'VERIFIED' ||
        order.printStatus !== 'PRINTING' || !order.activeClaimToken || !order.claimedAt ||
        !safeCompareSecret(String(body?.claimToken || ''), order.activeClaimToken) ||
        Date.now() - Date.parse(order.claimedAt) >= LEASE_TIMEOUT_MS) {
      return withCors(jsonResponse({ error: 'Print lease unavailable; reconciliation required.' }, 409));
    }
    const previous = order.claimedAt;
    order.claimedAt = new Date().toISOString();
    const result = await env.DB.prepare(`UPDATE orders SET claimed_at = ?, order_json = ?
      WHERE id = ? AND branch_id = ? AND payment_status = 'VERIFIED' AND print_status = 'PRINTING'
      AND active_claim_token = ? AND claimed_at = ?`)
      .bind(order.claimedAt, JSON.stringify(order), order.id, branch.id, order.activeClaimToken, previous).run();
    if (result.meta?.changes !== 1) return withCors(jsonResponse({ error: 'Print lease changed.' }, 409));
    return withCors(jsonResponse({ ok: true, claimedAt: order.claimedAt }));
  }

  const agentStatusMatch = pathname.match(/^\/api\/agent\/jobs\/([^/]+)\/status$/);
  if (method === 'POST' && agentStatusMatch) {
    const { branch, error } = await requirePrintAgent(request, env);
    if (error || !branch) return withCors(error!);

    const orderId = decodeURIComponent(agentStatusMatch[1]);
    const order = await findOrderById(env.DB, orderId);
    if (!order || order.branchId !== branch.id) {
      return withCors(jsonResponse({ error: 'Order not found.' }, 404));
    }

    const body = await readJsonBody<{
      claimToken?: string;
      status?: 'COMPLETED' | 'FAILED';
      message?: string;
    }>(request);
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    if (!order.activeClaimToken || !safeCompareSecret(String(body.claimToken || ''), order.activeClaimToken)) {
      return withCors(
        jsonResponse({ error: 'Duplicate-print protection: invalid claim token.' }, 403)
      );
    }

    if (order.printStatus !== 'PRINTING' || order.paymentStatus !== 'VERIFIED' ||
        (body.status !== 'COMPLETED' && body.status !== 'FAILED')) {
      return withCors(jsonResponse({ error: 'Invalid print status transition.' }, 409));
    }
    const previousToken = order.activeClaimToken;
    const now = new Date().toISOString();
    order.activeClaimToken = null;
    order.claimedAt = null;
    order.updatedAt = now;

    if (body.status === 'COMPLETED') {
      order.printStatus = 'COMPLETED';
      order.completedAt = now;
      order.lastPrinterError = null;
      for (const doc of order.documents) {
        const printer = branch.printers.find((p) => p.modelId === doc.routedPrinterId);
        if (printer) printer.jobsCompleted += 1;
      }

      order.auditLog.push({
        timestamp: now,
        actor: 'Windows Print Agent',
        action: 'PRINT_COMPLETED',
        note: String(body.message || 'All documents spooled and completed on shop printer.').slice(
          0,
          240
        ),
      });
    } else {
      order.printStatus = 'FAILED';
      order.lastPrinterError = String(body.message || 'Printer reported an error.').slice(0, 240);
      order.auditLog.push({
        timestamp: now,
        actor: 'Windows Print Agent',
        action: 'PRINT_FAILED',
        note: order.lastPrinterError,
      });
    }

    const result = await env.DB.prepare(`UPDATE orders SET print_status = ?, active_claim_token = NULL,
      claimed_at = NULL, updated_at = ?, order_json = ?
      WHERE id = ? AND branch_id = ? AND payment_status = 'VERIFIED'
      AND print_status = 'PRINTING' AND active_claim_token = ?`)
      .bind(order.printStatus, now, JSON.stringify(order), order.id, branch.id, previousToken).run();
    if (result.meta?.changes !== 1) {
      return withCors(jsonResponse({ error: 'Print claim changed; reconciliation required.' }, 409));
    }
    if (body.status === 'COMPLETED') await upsertBranch(env.DB, branch);
    return withCors(jsonResponse({ ok: true, printStatus: order.printStatus }));
  }

  // =========================================================================
  // ADMIN AUTHENTICATION & FIRST-RUN OWNER BOOTSTRAP
  // =========================================================================
  if (method === 'GET' && pathname === '/api/auth/status') {
    const staff = await listStaff(env.DB);
    const envPasscodeSet = Boolean(env.ADMIN_PASSCODE && env.ADMIN_PASSCODE.trim().length > 0);
    const hasClaimedOwner = staff.some((s) => s.role === 'owner' && s.isActive);

    let currentAdmin: SessionPayload | null = null;
    const authHeader = request.headers.get('Authorization') || '';
    if (authHeader.startsWith('Bearer ')) {
      currentAdmin = await verifySessionToken(
        authHeader.slice(7).trim(),
        getEffectiveSessionSecret(env)
      );
    }

    return withCors(
      jsonResponse({
        needsFirstRunSetup: !envPasscodeSet && !hasClaimedOwner,
        envPasscodeConfigured: envPasscodeSet,
        authenticated: Boolean(currentAdmin),
        admin: currentAdmin,
      })
    );
  }

  if (method === 'POST' && pathname === '/api/auth/bootstrap') {
    const staff = await listStaff(env.DB);
    const envPasscodeSet = Boolean(env.ADMIN_PASSCODE && env.ADMIN_PASSCODE.trim().length > 0);
    const hasClaimedOwner = staff.some((s) => s.role === 'owner' && s.isActive);

    if (envPasscodeSet || hasClaimedOwner) {
      return withCors(
        jsonResponse(
          { error: 'Owner account is already configured. Please sign in with your credentials.' },
          409
        )
      );
    }

    const body = await readJsonBody<{ username?: string; fullName?: string; password?: string }>(
      request
    );
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    const username = String(body.username || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '');
    const fullName = String(body.fullName || '').trim().slice(0, 80);
    const password = String(body.password || '');

    if (username.length < 3 || fullName.length < 2 || password.length < 8) {
      return withCors(
        jsonResponse(
          { error: 'Provide a username (3+ chars), full name, and strong password (8+ characters).' },
          400
        )
      );
    }

    const now = new Date().toISOString();
    const owner = {
      id: crypto.randomUUID(),
      username,
      fullName,
      role: 'owner' as StaffRole,
      branchIds: ['*'],
      isActive: true,
      passwordHash: await hashPassword(password),
      createdAt: now,
      lastLoginAt: now,
    };

    await upsertStaff(env.DB, owner);
    await createBackupSnapshot(env.DB, env, 'owner_bootstrap');

    const token = await signSessionToken(
      {
        staffId: owner.id,
        username: owner.username,
        fullName: owner.fullName,
        role: owner.role,
        branchIds: owner.branchIds,
      },
      getEffectiveSessionSecret(env)
    );

    return withCors(jsonResponse({ token, admin: toPublicStaff(owner) }, 201));
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody<{ username?: string; password?: string }>(request);
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!username || !password) {
      return withCors(jsonResponse({ error: 'Username and password are required.' }, 400));
    }

    const envPasscode = (env.ADMIN_PASSCODE || '').trim();
    if (
      envPasscode &&
      (username === 'owner' || username === 'admin') &&
      safeCompareSecret(password, envPasscode)
    ) {
      const token = await signSessionToken(
        {
          staffId: 'env-owner',
          username,
          fullName: 'KB Smart Print Owner',
          role: 'owner',
          branchIds: ['*'],
        },
        getEffectiveSessionSecret(env)
      );
      return withCors(
        jsonResponse({
          token,
          admin: {
            id: 'env-owner',
            username,
            fullName: 'KB Smart Print Owner',
            role: 'owner',
            branchIds: ['*'],
            isActive: true,
            createdAt: new Date().toISOString(),
            lastLoginAt: new Date().toISOString(),
          },
        })
      );
    }

    const member = await findStaffByUsername(env.DB, username);
    if (!member || !member.isActive || !(await verifyPassword(password, member.passwordHash))) {
      return withCors(jsonResponse({ error: 'Invalid username or password.' }, 401));
    }

    member.lastLoginAt = new Date().toISOString();
    await upsertStaff(env.DB, member);

    const token = await signSessionToken(
      {
        staffId: member.id,
        username: member.username,
        fullName: member.fullName,
        role: member.role,
        branchIds: member.branchIds,
      },
      getEffectiveSessionSecret(env)
    );

    return withCors(jsonResponse({ token, admin: toPublicStaff(member) }));
  }

  // =========================================================================
  // ADMIN DASHBOARD API (RBAC Protected)
  // =========================================================================
  if (method === 'GET' && pathname === '/api/admin/overview') {
    const { admin, error } = await requireAdmin(request, env, ['owner', 'manager', 'operator']);
    if (error || !admin) return withCors(error!);

    const [pricing, paymentSettings, allBranches, promotions, allOrders, staff, backups] =
      await Promise.all([
        getPricing(env.DB),
        getPaymentSettings(env.DB, env),
        listBranches(env.DB, false),
        listPromotions(env.DB, false),
        listOrders(env.DB),
        admin.role === 'owner' ? listStaff(env.DB) : Promise.resolve([]),
        admin.role === 'owner' ? listBackupSnapshots(env.DB) : Promise.resolve([]),
      ]);

    const allowedBranches =
      admin.role === 'owner' || admin.branchIds.includes('*')
        ? allBranches
        : allBranches.filter((b) => admin.branchIds.includes(b.id));
    const allowedBranchIds = new Set(allowedBranches.map((b) => b.id));
    const orders = allOrders.filter((o) => allowedBranchIds.has(o.branchId));

    const customerMap = new Map<
      string,
      {
        phone: string;
        name: string;
        email: string;
        totalOrders: number;
        verifiedSpend: number;
        lastOrderAt: string;
      }
    >();
    for (const o of orders) {
      const key = o.customerPhone.replace(/\D/g, '').slice(-10) || o.customerPhone;
      const existing = customerMap.get(key);
      const spend = o.paymentStatus === 'VERIFIED' ? o.totalAmount : 0;
      if (!existing) {
        customerMap.set(key, {
          phone: o.customerPhone,
          name: o.customerName,
          email: o.customerEmail,
          totalOrders: 1,
          verifiedSpend: spend,
          lastOrderAt: o.createdAt,
        });
      } else {
        existing.totalOrders += 1;
        existing.verifiedSpend = Number((existing.verifiedSpend + spend).toFixed(2));
        if (o.createdAt > existing.lastOrderAt) {
          existing.lastOrderAt = o.createdAt;
          existing.name = o.customerName;
        }
      }
    }

    return withCors(
      jsonResponse({
        pricing,
        paymentSettings,
        branches: allowedBranches.map((b) =>
          admin.role === 'owner' ? b : { ...b, agentKey: `${b.agentKey.slice(0, 12)}••••` }
        ),
        promotions,
        orders,
        customers: Array.from(customerMap.values()),
        staff: staff.map(toPublicStaff),
        backups,
      })
    );
  }

  // Order admin actions: verify-payment, reprint, mark-counter-completed, refund
  const adminOrderAction = pathname.match(
    /^\/api\/admin\/orders\/([^/]+)\/(verify-payment|reprint|mark-counter-completed|refund)$/
  );
  if (method === 'POST' && adminOrderAction) {
    const orderId = decodeURIComponent(adminOrderAction[1]);
    const action = adminOrderAction[2];
    const allowedRoles: StaffRole[] =
      action === 'mark-counter-completed' ? ['owner', 'manager', 'operator'] : ['owner', 'manager'];
    const { admin, error } = await requireAdmin(request, env, allowedRoles);
    if (error || !admin) return withCors(error!);

    const order = await findOrderById(env.DB, orderId);
    if (!order) return withCors(jsonResponse({ error: 'Order not found.' }, 404));

    if (
      admin.role !== 'owner' &&
      !admin.branchIds.includes('*') &&
      !admin.branchIds.includes(order.branchId)
    ) {
      return withCors(jsonResponse({ error: 'Not authorized for this branch.' }, 403));
    }

    const body = await readJsonBody<Record<string, unknown>>(request);
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    if (action === 'verify-payment') {
      const bankUtr = String(body.bankUtr || '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .trim()
        .slice(0, 36);
      if (bankUtr.length < 8) {
        return withCors(
          jsonResponse(
            {
              error:
                'Enter the verified Kotak Bank / Google Pay Business UTR/RRN (min 8 chars) before releasing the print job.',
            },
            400
          )
        );
      }
      if (order.paymentStatus === 'VERIFIED') {
        return withCors(jsonResponse({ error: 'Order payment is already verified.' }, 400));
      }
      const branch = await findBranchByIdOrCode(env.DB, order.branchId);
      releaseOrderAfterVerifiedPayment(
        order,
        branch,
        bankUtr,
        `${admin.fullName} (${admin.role})`,
        'admin_bank_reconciliation'
      );
      if (!(await persistVerifiedRelease(env, order))) {
        return withCors(jsonResponse({ error: 'Duplicate UTR or order no longer eligible for payment approval.' }, 409));
      }
      return withCors(jsonResponse({ order }));
    }

    if (action === 'reprint') {
      if (order.paymentStatus !== 'VERIFIED') {
        return withCors(
          jsonResponse({ error: 'Cannot reprint an order without verified payment.' }, 400)
        );
      }
      const reason = String(body.reason || '').trim().slice(0, 200);
      if (reason.length < 4) {
        return withCors(
          jsonResponse(
            { error: 'Provide a clear reason for controlled reprint (e.g., paper jam).' },
            400
          )
        );
      }
      if (!order.documents.every((d) => Boolean(d.storedFileName))) {
        return withCors(
          jsonResponse(
            {
              error:
                'One or more uploaded documents were already purged by the auto-deletion policy.',
            },
            400
          )
        );
      }
      const branch = await findBranchByIdOrCode(env.DB, order.branchId);
      const now = new Date().toISOString();
      order.reprintAuthorizedCount += 1;
      order.maxPrintAttempts += 2;
      order.activeClaimToken = null;
      order.claimedAt = null;
      order.lastPrinterError = null;
      order.printStatus = branch?.agentStatus === 'online' ? 'QUEUED' : 'QUEUED_AGENT_OFFLINE';
      order.updatedAt = now;
      order.auditLog.push({
        timestamp: now,
        actor: `${admin.fullName} (${admin.role})`,
        action: 'CONTROLLED_REPRINT_AUTHORIZED',
        note: `Authorized reprint #${order.reprintAuthorizedCount}. Reason: ${reason}`,
      });
      await saveOrder(env.DB, order);
      return withCors(jsonResponse({ order }));
    }

    if (action === 'mark-counter-completed') {
      if (order.paymentStatus !== 'VERIFIED') {
        return withCors(
          jsonResponse(
            { error: 'Order payment must be verified before marking completed.' },
            400
          )
        );
      }
      const note = String(body.note || 'Counter operator confirmed physical print handoff.').slice(
        0,
        200
      );
      const now = new Date().toISOString();
      order.printStatus = 'COMPLETED';
      order.activeClaimToken = null;
      order.claimedAt = null;
      order.completedAt = now;
      order.updatedAt = now;
      order.auditLog.push({
        timestamp: now,
        actor: `${admin.fullName} (${admin.role})`,
        action: 'COUNTER_PRINT_COMPLETED',
        note,
      });
      await saveOrder(env.DB, order);
      return withCors(jsonResponse({ order }));
    }

    if (action === 'refund') {
      const reason = String(body.reason || '').trim().slice(0, 200);
      const refundReference = String(body.refundReference || '').trim().slice(0, 60);
      if (reason.length < 4 || refundReference.length < 4) {
        return withCors(
          jsonResponse(
            { error: 'Enter both a refund reason and bank/UPI refund reference.' },
            400
          )
        );
      }
      const now = new Date().toISOString();
      order.paymentStatus = 'REFUNDED';
      order.printStatus = 'REFUNDED';
      order.activeClaimToken = null;
      order.claimedAt = null;
      order.payment.refundedAt = now;
      order.payment.refundReason = reason;
      order.payment.refundReference = refundReference;
      order.updatedAt = now;
      order.auditLog.push({
        timestamp: now,
        actor: `${admin.fullName} (${admin.role})`,
        action: 'ORDER_REFUNDED',
        note: `Refund Ref ${refundReference} — ${reason}`,
      });
      await saveOrder(env.DB, order);
      await createBackupSnapshot(env.DB, env, 'order_refund');
      return withCors(jsonResponse({ order }));
    }
  }

  // Update pricing rules (immutable snapshots on existing orders remain untouched)
  if (method === 'PUT' && pathname === '/api/admin/pricing') {
    const { admin, error } = await requireAdmin(request, env, ['owner']);
    if (error || !admin) return withCors(error!);

    const body = await readJsonBody<Partial<PricingRule>>(request);
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    const current = await getPricing(env.DB);
    const num = (v: unknown, fallback: number, min = 0.25, max = 500) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= min && n <= max ? Number(n.toFixed(2)) : fallback;
    };

    const next: PricingRule = {
      a4BwSingle: num(body.a4BwSingle, current.a4BwSingle),
      a4BwDouble: num(body.a4BwDouble, current.a4BwDouble),
      a4ColorSingle: num(body.a4ColorSingle, current.a4ColorSingle),
      a4ColorDouble: num(body.a4ColorDouble, current.a4ColorDouble),
      a3BwSingle: num(body.a3BwSingle, current.a3BwSingle),
      a3BwDouble: num(body.a3BwDouble, current.a3BwDouble),
      a3ColorSingle: num(body.a3ColorSingle, current.a3ColorSingle),
      a3ColorDouble: num(body.a3ColorDouble, current.a3ColorDouble),
      bulkDiscountMinSheets: Math.max(
        0,
        Math.min(10000, Math.floor(Number(body.bulkDiscountMinSheets ?? current.bulkDiscountMinSheets)))
      ),
      bulkDiscountPercent: Math.max(
        0,
        Math.min(50, Number(body.bulkDiscountPercent ?? current.bulkDiscountPercent))
      ),
      currency: 'INR',
      updatedAt: new Date().toISOString(),
      updatedBy: admin.fullName,
    };

    await savePricing(env.DB, next);
    await createBackupSnapshot(env.DB, env, 'pricing_update');
    return withCors(jsonResponse({ pricing: next }));
  }

  // Update UPI / Payment & Retention Settings
  if (method === 'PUT' && pathname === '/api/admin/payment-settings') {
    const { admin, error } = await requireAdmin(request, env, ['owner']);
    if (error || !admin) return withCors(error!);

    const body = await readJsonBody<Record<string, unknown>>(request);
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    const current = await getPaymentSettings(env.DB, env);
    const upiVpa = String(body.upiVpa || current.upiVpa).trim().slice(0, 80);
    if (!upiVpa.includes('@')) {
      return withCors(
        jsonResponse({ error: 'Enter a valid UPI VPA (e.g., kbsmartprint@kotak).' }, 400)
      );
    }

    const next = {
      ...current,
      upiVpa,
      merchantName: String(body.merchantName || current.merchantName).trim().slice(0, 80),
      bankName: String(body.bankName || current.bankName).trim().slice(0, 100),
      providerLabel: String(body.providerLabel || current.providerLabel).trim().slice(0, 100),
      fileRetentionHoursAfterComplete: Math.max(
        1,
        Math.min(168, Number(body.fileRetentionHoursAfterComplete || 24))
      ),
      fileRetentionHoursUnpaid: Math.max(
        1,
        Math.min(168, Number(body.fileRetentionHoursUnpaid || 48))
      ),
    };

    await savePaymentSettings(env.DB, next);
    await createBackupSnapshot(env.DB, env, 'payment_settings_update');
    return withCors(jsonResponse({ paymentSettings: next }));
  }

  // Branch Management
  if (method === 'POST' && pathname === '/api/admin/branches') {
    const { admin, error } = await requireAdmin(request, env, ['owner']);
    if (error || !admin) return withCors(error!);

    const body = await readJsonBody<Record<string, unknown>>(request);
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    const name = String(body.name || '').trim().slice(0, 100);
    const code = String(body.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 20);
    if (!name || !code) {
      return withCors(jsonResponse({ error: 'Branch name and unique branch code are required.' }, 400));
    }
    const existing = await findBranchByIdOrCode(env.DB, code);
    if (existing) {
      return withCors(jsonResponse({ error: `Branch code "${code}" already exists.` }, 409));
    }

    const now = new Date().toISOString();
    const suffix = randomHex(2);
    const id = `branch-${code.toLowerCase()}-${suffix}`;
    const branch: Branch = {
      id,
      code,
      name,
      address: String(body.address || '').trim().slice(0, 200),
      phone: String(body.phone || '').trim().slice(0, 30),
      city: String(body.city || '').trim().slice(0, 60),
      isActive: true,
      agentKey: generateAgentKey(),
      agentStatus: 'offline',
      agentLastHeartbeatAt: null,
      agentVersion: null,
      agentHostname: null,
      printers: [
        {
          id: `${id}-canon`,
          modelId: 'canon-ir-6575',
          name: 'Canon imageRUNNER ADVANCE 6575 III',
          windowsQueueName: String(
            body.canonQueueName || 'Canon imageRUNNER ADVANCE 6575 III'
          ).slice(0, 120),
          capabilities: { paperSizes: ['A4', 'A3'], colorModes: ['bw'], supportsDuplex: true },
          status: 'offline',
          lastUpdatedAt: null,
          lastError: 'Waiting for Windows Print Agent connection',
          jobsCompleted: 0,
        },
        {
          id: `${id}-epson`,
          modelId: 'epson-l3110',
          name: 'Epson L3110',
          windowsQueueName: String(body.epsonQueueName || 'EPSON L3110 Series').slice(0, 120),
          capabilities: { paperSizes: ['A4'], colorModes: ['color', 'bw'], supportsDuplex: false },
          status: 'offline',
          lastUpdatedAt: null,
          lastError: 'Waiting for Windows Print Agent connection',
          jobsCompleted: 0,
        },
      ],
      createdAt: now,
    };

    await upsertBranch(env.DB, branch);
    await createBackupSnapshot(env.DB, env, 'branch_created');
    return withCors(jsonResponse({ branch }, 201));
  }

  const branchZipMatch = pathname.match(/^\/api\/admin\/branches\/([^/]+)\/agent-zip$/);
  if (method === 'GET' && branchZipMatch) {
    const { admin, error } = await requireAdmin(request, env, ['owner', 'manager']);
    if (error || !admin) return withCors(error!);

    const branchId = decodeURIComponent(branchZipMatch[1]);
    const branch = await findBranchByIdOrCode(env.DB, branchId);
    if (!branch) return withCors(jsonResponse({ error: 'Branch not found.' }, 404));

    if (
      admin.role !== 'owner' &&
      !admin.branchIds.includes('*') &&
      !admin.branchIds.includes(branch.id)
    ) {
      return withCors(jsonResponse({ error: 'Not authorized for this branch.' }, 403));
    }

    const bytes = await buildWindowsPrintAgentZipBytes(branch, getBaseUrl(request, env));
    return withCors(
      new Response(bytes.buffer as ArrayBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="kb-windows-print-agent-${branch.code.toLowerCase()}.zip"`,
        },
      })
    );
  }

  if (method === 'GET' && pathname === '/api/admin/windows-suite-zip') {
    const { admin, error } = await requireAdmin(request, env, ['owner', 'manager']);
    if (error || !admin) return withCors(error!);

    const activeBranches = await listBranches(env.DB, true);
    const allowedBranches =
      admin.role === 'owner' || admin.branchIds.includes('*')
        ? activeBranches
        : activeBranches.filter((b) => admin.branchIds.includes(b.id));

    if (allowedBranches.length === 0) {
      return withCors(jsonResponse({ error: 'No active branches available for download.' }, 404));
    }

    const bytes = await buildMultiBranchWindowsSuiteZipBytes(
      allowedBranches,
      getBaseUrl(request, env)
    );
    return withCors(
      new Response(bytes.buffer as ArrayBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition':
            'attachment; filename="kb-smart-print-windows-2branch-suite.zip"',
        },
      })
    );
  }

  const branchUpdateMatch = pathname.match(/^\/api\/admin\/branches\/([^/]+)$/);
  if (method === 'PUT' && branchUpdateMatch) {
    const { admin, error } = await requireAdmin(request, env, ['owner']);
    if (error || !admin) return withCors(error!);

    const branchId = decodeURIComponent(branchUpdateMatch[1]);
    const branch = await findBranchByIdOrCode(env.DB, branchId);
    if (!branch) return withCors(jsonResponse({ error: 'Branch not found.' }, 404));

    const body = await readJsonBody<Record<string, unknown>>(request);
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    if (typeof body.name === 'string') branch.name = body.name.trim().slice(0, 100);
    if (typeof body.address === 'string') branch.address = body.address.trim().slice(0, 200);
    if (typeof body.phone === 'string') branch.phone = body.phone.trim().slice(0, 30);
    if (typeof body.city === 'string') branch.city = body.city.trim().slice(0, 60);
    if (typeof body.isActive === 'boolean') branch.isActive = body.isActive;
    if (typeof body.canonQueueName === 'string') {
      const p = branch.printers.find((x) => x.modelId === 'canon-ir-6575');
      if (p) p.windowsQueueName = body.canonQueueName.trim().slice(0, 120);
    }
    if (typeof body.epsonQueueName === 'string') {
      const p = branch.printers.find((x) => x.modelId === 'epson-l3110');
      if (p) p.windowsQueueName = body.epsonQueueName.trim().slice(0, 120);
    }
    if (body.rotateAgentKey === true) {
      branch.agentKey = generateAgentKey();
    }

    await upsertBranch(env.DB, branch);
    await createBackupSnapshot(env.DB, env, 'branch_updated');
    return withCors(jsonResponse({ branch }));
  }

  // Promotions Management
  if (method === 'POST' && pathname === '/api/admin/promotions') {
    const { admin, error } = await requireAdmin(request, env, ['owner', 'manager']);
    if (error || !admin) return withCors(error!);

    const body = await readJsonBody<Record<string, unknown>>(request);
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    const title = String(body.title || '').trim().slice(0, 120);
    if (!title) return withCors(jsonResponse({ error: 'Promotion title is required.' }, 400));

    const existingPromos = await listPromotions(env.DB, false);
    const promo: PromotionBanner = {
      id: `promo-${crypto.randomUUID().slice(0, 8)}`,
      title,
      subtitle: String(body.subtitle || '').trim().slice(0, 260),
      mediaType:
        body.mediaType === 'video' || body.mediaType === 'announcement' ? body.mediaType : 'image',
      mediaUrl: sanitizeUrl(String(body.mediaUrl || '')),
      discountCode: String(body.discountCode || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 20),
      discountPercent: Math.max(0, Math.min(50, Number(body.discountPercent || 0))),
      ctaLabel: String(body.ctaLabel || 'Apply Offer').trim().slice(0, 40),
      isActive: true,
      displayOrder: existingPromos.length + 1,
      createdAt: new Date().toISOString(),
    };
    await upsertPromotion(env.DB, promo);
    await createBackupSnapshot(env.DB, env, 'promo_created');
    return withCors(jsonResponse({ promotion: promo }, 201));
  }

  const promoMatch = pathname.match(/^\/api\/admin\/promotions\/([^/]+)$/);
  if (promoMatch && (method === 'PUT' || method === 'DELETE')) {
    const { admin, error } = await requireAdmin(request, env, ['owner', 'manager']);
    if (error || !admin) return withCors(error!);

    const promoId = decodeURIComponent(promoMatch[1]);
    if (method === 'DELETE') {
      await deletePromotion(env.DB, promoId);
      await createBackupSnapshot(env.DB, env, 'promo_deleted');
      return withCors(jsonResponse({ ok: true }));
    }

    const promos = await listPromotions(env.DB, false);
    const promo = promos.find((p) => p.id === promoId);
    if (!promo) return withCors(jsonResponse({ error: 'Promotion not found.' }, 404));

    const body = await readJsonBody<Record<string, unknown>>(request);
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    if (typeof body.title === 'string') promo.title = body.title.trim().slice(0, 120);
    if (typeof body.subtitle === 'string') promo.subtitle = body.subtitle.trim().slice(0, 260);
    if (
      body.mediaType === 'image' ||
      body.mediaType === 'video' ||
      body.mediaType === 'announcement'
    ) {
      promo.mediaType = body.mediaType;
    }
    if (typeof body.mediaUrl === 'string') promo.mediaUrl = sanitizeUrl(body.mediaUrl);
    if (typeof body.discountCode === 'string') {
      promo.discountCode = body.discountCode
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 20);
    }
    if (typeof body.discountPercent === 'number') {
      promo.discountPercent = Math.max(0, Math.min(50, body.discountPercent));
    }
    if (typeof body.ctaLabel === 'string') promo.ctaLabel = body.ctaLabel.trim().slice(0, 40);
    if (typeof body.isActive === 'boolean') promo.isActive = body.isActive;

    await upsertPromotion(env.DB, promo);
    await createBackupSnapshot(env.DB, env, 'promo_updated');
    return withCors(jsonResponse({ promotion: promo }));
  }

  // Staff Management (Owner only)
  if (method === 'POST' && pathname === '/api/admin/staff') {
    const { admin, error } = await requireAdmin(request, env, ['owner']);
    if (error || !admin) return withCors(error!);

    const body = await readJsonBody<Record<string, unknown>>(request);
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    const username = String(body.username || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '');
    const fullName = String(body.fullName || '').trim().slice(0, 80);
    const password = String(body.password || '');
    const role: StaffRole =
      body.role === 'owner' || body.role === 'manager' ? body.role : 'operator';

    if (username.length < 3 || fullName.length < 2 || password.length < 8) {
      return withCors(
        jsonResponse(
          { error: 'Username (3+ chars), full name, and password (8+ chars) required.' },
          400
        )
      );
    }

    const existing = await findStaffByUsername(env.DB, username);
    if (existing) {
      return withCors(jsonResponse({ error: `Username "${username}" already exists.` }, 409));
    }

    const branches = await listBranches(env.DB, false);
    const branchIds =
      role === 'owner'
        ? ['*']
        : Array.isArray(body.branchIds) && body.branchIds.length > 0
          ? body.branchIds.map(String)
          : [branches[0]?.id || '*'];

    const member = {
      id: crypto.randomUUID(),
      username,
      fullName,
      role,
      branchIds,
      isActive: true,
      passwordHash: await hashPassword(password),
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    };

    await upsertStaff(env.DB, member);
    await createBackupSnapshot(env.DB, env, 'staff_added');
    return withCors(jsonResponse({ staff: toPublicStaff(member) }, 201));
  }

  const staffMatch = pathname.match(/^\/api\/admin\/staff\/([^/]+)$/);
  if (method === 'PUT' && staffMatch) {
    const { admin, error } = await requireAdmin(request, env, ['owner']);
    if (error || !admin) return withCors(error!);

    const staffId = decodeURIComponent(staffMatch[1]);
    const member = await findStaffById(env.DB, staffId);
    if (!member) return withCors(jsonResponse({ error: 'Staff account not found.' }, 404));

    const body = await readJsonBody<Record<string, unknown>>(request);
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    if (typeof body.isActive === 'boolean') member.isActive = body.isActive;
    if (body.role === 'owner' || body.role === 'manager' || body.role === 'operator') {
      member.role = body.role;
    }
    if (Array.isArray(body.branchIds)) {
      member.branchIds = member.role === 'owner' ? ['*'] : body.branchIds.map(String);
    }
    if (typeof body.password === 'string' && body.password.length >= 8) {
      member.passwordHash = await hashPassword(body.password);
    }

    await upsertStaff(env.DB, member);
    await createBackupSnapshot(env.DB, env, 'staff_updated');
    return withCors(jsonResponse({ staff: toPublicStaff(member) }));
  }

  // Backups, Restore & File Retention
  if (method === 'POST' && pathname === '/api/admin/backups/create') {
    const { admin, error } = await requireAdmin(request, env, ['owner']);
    if (error || !admin) return withCors(error!);
    const body = await readJsonBody<{ reason?: string }>(request);
    const reason = String(body?.reason || 'manual_owner_backup');
    const backup = await createBackupSnapshot(env.DB, env, reason);
    const backups = await listBackupSnapshots(env.DB);
    return withCors(jsonResponse({ backup, backups }, 201));
  }

  if (method === 'GET' && pathname === '/api/admin/backups/download') {
    const { admin, error } = await requireAdmin(request, env, ['owner']);
    if (error || !admin) return withCors(error!);
    const snapshot = await exportFullDatabaseState(env.DB, env);
    const stamp = new Date().toISOString().slice(0, 10);
    return withCors(
      new Response(JSON.stringify(snapshot, null, 2), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="kb-smart-print-backup-${stamp}.json"`,
        },
      })
    );
  }

  if (method === 'POST' && pathname === '/api/admin/backups/recover-payment-ledger') {
    const { error } = await requireAdmin(request, env, ['owner']);
    if (error) return withCors(error);
    const body = await readJsonBody<{ fileName?: string }>(request);
    if (!body?.fileName) return withCors(jsonResponse({ error: 'Select an existing server backup.' }, 400));
    const row = await env.DB.prepare('SELECT snapshot_json FROM backups WHERE file_name = ? LIMIT 1')
      .bind(body.fileName).first<{ snapshot_json: string }>();
    if (!row) return withCors(jsonResponse({ error: 'Backup not found.' }, 404));
    try {
      const inserted = await recoverPaymentLedger(env.DB, JSON.parse(row.snapshot_json));
      return withCors(jsonResponse({ ok: true, inserted, ordersModified: false }));
    } catch (err) {
      return withCors(jsonResponse({ error: (err as Error).message }, 400));
    }
  }

  if (method === 'POST' && pathname === '/api/admin/backups/restore') {
    const { admin, error } = await requireAdmin(request, env, ['owner']);
    if (error || !admin) return withCors(error!);
    const body = await readJsonBody<{ fileName?: string; snapshotJson?: unknown }>(request);
    if (!body) return withCors(jsonResponse({ error: 'Invalid JSON request payload.' }, 400));

    try {
      if (body.fileName) {
        await restoreBackupByFileName(env.DB, env, String(body.fileName));
      } else if (body.snapshotJson) {
        await restoreFromDatabaseState(env.DB, env, body.snapshotJson);
      } else {
        return withCors(
          jsonResponse({ error: 'Specify a backup fileName or snapshotJson to restore.' }, 400)
        );
      }
      const backups = await listBackupSnapshots(env.DB);
      return withCors(jsonResponse({ ok: true, backups }));
    } catch (err) {
      return withCors(jsonResponse({ error: (err as Error).message }, 400));
    }
  }

  if (method === 'GET' && pathname === '/api/admin/storage/quota') {
    const { error } = await requireAdmin(request, env, ['owner']);
    if (error) return withCors(error);
    try {
      return withCors(jsonResponse(await getDriveQuota(env)));
    } catch {
      return withCors(jsonResponse({ error: 'Cloud storage capacity is unavailable.' }, 503));
    }
  }

  if (method === 'POST' && pathname === '/api/admin/files/cleanup') {
    const { admin, error } = await requireAdmin(request, env, ['owner', 'manager']);
    if (error || !admin) return withCors(error!);
    const result = await cleanupExpiredResources(env);
    return withCors(jsonResponse(result));
  }

  // Always return clean JSON for unknown /api/* routes
  return withCors(jsonResponse({ error: 'API endpoint not found.' }, 404));
}

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    _ctx: WorkerExecutionContext
  ): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname === '/api' || url.pathname === '/share-target') {
      try {
        return await handleApiRequest(request, env);
      } catch (err) {
        return jsonResponse(
          { error: (err as Error).message || 'Unexpected Worker server error.' },
          500
        );
      }
    }

    // Serve Vite SPA static assets via Cloudflare Workers Assets binding
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return jsonResponse({ error: 'Static assets binding is not configured.' }, 404);
  },

  async scheduled(
    _event: { scheduledTime: number; cron: string },
    env: WorkerEnv,
    ctx: WorkerExecutionContext
  ): Promise<void> {
    ctx.waitUntil(
      (async () => {
        await ensureSeeded(env.DB, env);
        await cleanupExpiredResources(env);
      })()
    );
  },
};
