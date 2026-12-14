import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  buildMultiBranchWindowsSuiteZip,
  buildWindowsPrintAgentZip,
} from './server/agentPackage.ts';
import {
  UPLOADS_DIR,
  cleanupExpiredUploadedFiles,
  createBackupSnapshot,
  generateAgentKey,
  hashPassword,
  listBackupSnapshots,
  loadDatabase,
  refreshDynamicFlags,
  restoreBackupSnapshot,
  restoreFromJsonObject,
  saveDatabase,
  toPublicBranch,
  toPublicStaff,
  verifyPassword,
} from './server/db.ts';
import { calculateDocumentQuote, calculateOrderTotals } from './src/shared/pricing.ts';
import type {
  Branch,
  OrderDocumentItem,
  PricingRule,
  PrintDocumentSettings,
  PrintOrder,
  PromotionBanner,
  StaffRole,
} from './src/shared/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface SessionPayload {
  staffId: string;
  username: string;
  fullName: string;
  role: StaffRole;
  branchIds: string[];
  exp: number;
}

function signSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const full: SessionPayload = { ...payload, exp: Date.now() + SESSION_TTL_MS };
  const encoded = Buffer.from(JSON.stringify(full), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const actualBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  admin?: SessionPayload;
  agentBranch?: Branch;
}

function requireAdmin(roles?: StaffRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Admin authentication required' });
    }
    const token = authHeader.slice(7).trim();
    const session = verifySessionToken(token);
    if (!session) {
      return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    }
    if (roles && roles.length > 0 && !roles.includes(session.role)) {
      return res.status(403).json({ error: 'Insufficient role permissions for this action.' });
    }
    req.admin = session;
    next();
  };
}

function safeCompareSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function requirePrintAgent(req: AuthedRequest, res: Response, next: NextFunction) {
  const key = String(req.headers['x-agent-key'] || '');
  const branchId = String(req.headers['x-branch-id'] || '');
  if (!key || !branchId) {
    return res.status(401).json({ error: 'Missing X-Agent-Key or X-Branch-Id headers.' });
  }
  const db = loadDatabase();
  const branch = db.branches.find((b) => b.id === branchId || b.code === branchId);
  if (!branch) {
    return res.status(404).json({ error: 'Branch not found.' });
  }
  const masterKey = process.env.PRINT_AGENT_MASTER_KEY || '';
  const validBranchKey = safeCompareSecret(key, branch.agentKey);
  const validMasterKey = masterKey.length > 0 && safeCompareSecret(key, masterKey);
  if (!validBranchKey && !validMasterKey) {
    return res.status(403).json({ error: 'Invalid Print Agent API key.' });
  }
  req.agentBranch = branch;
  next();
}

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
  'application/octet-stream', // fallback when browser omits office MIME, checked alongside extension
]);

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB per document
const UPLOAD_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB chunks for reliable large uploads across proxies

interface StagedUploadRecord {
  id: string;
  originalName: string;
  storedFileName: string;
  diskPath: string;
  mimeType: string;
  expectedSize: number;
  receivedBytes: number;
  ready: boolean;
  createdAt: number;
}

const stagedUploads = new Map<string, StagedUploadRecord>();
const STAGED_UPLOAD_TTL_MS = 60 * 60 * 1000; // 60 minutes

function purgeStagedUpload(uploadId: string, deleteFile = true) {
  const rec = stagedUploads.get(uploadId);
  if (!rec) return;
  if (deleteFile) {
    try {
      if (fs.existsSync(rec.diskPath)) fs.unlinkSync(rec.diskPath);
    } catch {
      // ignore
    }
  }
  stagedUploads.delete(uploadId);
}

function cleanupExpiredStagedUploads() {
  const now = Date.now();
  for (const [id, rec] of stagedUploads.entries()) {
    if (now - rec.createdAt > STAGED_UPLOAD_TTL_MS) {
      purgeStagedUpload(id, true);
    }
  }
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.bin';
      cb(null, `${Date.now()}_${crypto.randomUUID()}${safeExt}`);
    },
  }),
  limits: {
    fileSize: MAX_UPLOAD_BYTES, // Up to 1 GB per document
    files: 20,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error(`Unsupported file type "${ext}". Allowed: PDF, Word, Excel, PowerPoint, JPG, PNG, WEBP.`));
      return;
    }
    if (!ALLOWED_MIMES.has(file.mimetype)) {
      cb(new Error(`Unsupported MIME type "${file.mimetype}".`));
      return;
    }
    cb(null, true);
  },
});

const SHARE_STAGING_DIR = path.resolve(UPLOADS_DIR, '..', 'share_staging');
fs.mkdirSync(SHARE_STAGING_DIR, { recursive: true });

interface StagedShareFile {
  originalName: string;
  mimeType: string;
  size: number;
  diskPath: string;
}

interface StagedShareBundle {
  shareId: string;
  createdAt: number;
  files: StagedShareFile[];
}

const shareStagingBundles = new Map<string, StagedShareBundle>();
const SHARE_TTL_MS = 10 * 60 * 1000; // 10 minutes auto-expiry

function purgeShareBundle(shareId: string) {
  const bundle = shareStagingBundles.get(shareId);
  if (!bundle) return;
  for (const f of bundle.files) {
    try {
      if (fs.existsSync(f.diskPath)) fs.unlinkSync(f.diskPath);
    } catch {
      // ignore
    }
  }
  shareStagingBundles.delete(shareId);
}

function cleanupExpiredShareBundles() {
  const now = Date.now();
  for (const [id, bundle] of shareStagingBundles.entries()) {
    if (now - bundle.createdAt > SHARE_TTL_MS) {
      purgeShareBundle(id);
    }
  }
}

const shareUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, SHARE_STAGING_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.bin';
      cb(null, `share_${Date.now()}_${crypto.randomUUID()}${safeExt}`);
    },
  }),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 10,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(null, false);
      return;
    }
    cb(null, true);
  },
});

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

function generateOrderId(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const suffix = crypto.randomInt(1000, 9999);
  return `KB-${y}${m}${d}-${suffix}`;
}

function getBaseUrl(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);

  // Optional CORS support when frontend is deployed separately (e.g., GitHub Pages)
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (allowedOrigins.length > 0) {
    app.use((req, res, next) => {
      const origin = (req.headers.origin || '').replace(/\/+$/, '');
      if (origin && (allowedOrigins.includes('*') || allowedOrigins.includes(origin))) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Agent-Key,X-Branch-Id');
      }
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
    });
  }

  // Raw body capture for payment webhook HMAC verification
  app.use(
    express.json({
      limit: '10mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  // Periodic private file retention cleanup (every 30 minutes)
  setInterval(() => {
    try {
      cleanupExpiredUploadedFiles();
      cleanupExpiredShareBundles();
      cleanupExpiredStagedUploads();
    } catch (err) {
      console.error('File retention cleanup error:', err);
    }
  }, 30 * 60 * 1000);

  // =========================================================================
  // PWA WEB SHARE TARGET (Direct WhatsApp / Android Share Sheet Receiver)
  // =========================================================================

  app.post('/share-target', (req, res) => {
    cleanupExpiredShareBundles();
    if (shareStagingBundles.size >= 40) {
      const oldestKey = shareStagingBundles.keys().next().value;
      if (oldestKey) purgeShareBundle(oldestKey);
    }

    shareUpload.array('files', 10)(req, res, (err) => {
      if (err) {
        return res.redirect(303, '/?view=print&shareError=1');
      }
      const uploaded = (req.files as Express.Multer.File[]) || [];
      if (uploaded.length === 0) {
        return res.redirect(303, '/?view=print');
      }

      const shareId = crypto.randomBytes(16).toString('hex');
      shareStagingBundles.set(shareId, {
        shareId,
        createdAt: Date.now(),
        files: uploaded.map((f) => ({
          originalName: path.basename(f.originalname || 'shared-file').slice(0, 180),
          mimeType: f.mimetype || 'application/octet-stream',
          size: f.size,
          diskPath: f.path,
        })),
      });

      return res.redirect(303, `/?view=print&shareId=${shareId}`);
    });
  });

  app.get('/api/share-target/:shareId', (req, res) => {
    cleanupExpiredShareBundles();
    const { shareId } = req.params;
    if (!/^[a-f0-9]{32}$/.test(shareId)) {
      return res.status(400).json({ error: 'Invalid share reference.' });
    }
    const bundle = shareStagingBundles.get(shareId);
    if (!bundle) {
      return res.status(404).json({ error: 'Shared files expired or already imported.' });
    }
    return res.json({
      shareId: bundle.shareId,
      files: bundle.files.map((f, index) => ({
        index,
        name: f.originalName,
        mimeType: f.mimeType,
        size: f.size,
      })),
    });
  });

  app.get('/api/share-target/:shareId/:index', (req, res) => {
    cleanupExpiredShareBundles();
    const { shareId, index } = req.params;
    if (!/^[a-f0-9]{32}$/.test(shareId) || !/^\d+$/.test(index)) {
      return res.status(400).json({ error: 'Invalid shared file request.' });
    }
    const bundle = shareStagingBundles.get(shareId);
    const fileItem = bundle?.files[Number(index)];
    if (!fileItem || !fs.existsSync(fileItem.diskPath)) {
      return res.status(404).json({ error: 'Shared file not found.' });
    }
    res.setHeader('Content-Type', fileItem.mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${fileItem.originalName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`
    );
    return res.sendFile(fileItem.diskPath);
  });

  app.delete('/api/share-target/:shareId', (req, res) => {
    const { shareId } = req.params;
    if (/^[a-f0-9]{32}$/.test(shareId)) {
      purgeShareBundle(shareId);
    }
    return res.json({ ok: true });
  });

  // =========================================================================
  // PUBLIC CUSTOMER API
  // =========================================================================

  app.get('/api/public/bootstrap', (_req, res) => {
    const db = loadDatabase();
    res.json({
      pricing: db.pricing,
      branches: db.branches.filter((b) => b.isActive).map(toPublicBranch),
      promotions: db.promotions
        .filter((p) => p.isActive)
        .sort((a, b) => a.displayOrder - b.displayOrder),
      paymentSettings: db.paymentSettings,
    });
  });

  // =========================================================================
  // LARGE FILE CHUNKED UPLOAD (UP TO 1 GB) & GOOGLE DRIVE SERVER STREAMING
  // =========================================================================

  app.post('/api/uploads/init', (req, res) => {
    const originalName = String(req.body?.fileName || '').trim().slice(0, 180);
    const mimeType = String(req.body?.mimeType || 'application/octet-stream').trim();
    const totalSize = Number(req.body?.totalSize || 0);

    if (!originalName) {
      return res.status(400).json({ error: 'fileName is required.' });
    }
    const ext = path.extname(originalName).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return res.status(400).json({
        error: `Unsupported file type "${ext}". Allowed: PDF, Word, Excel, PowerPoint, JPG, PNG, WEBP.`,
      });
    }
    if (!Number.isFinite(totalSize) || totalSize <= 0 || totalSize > MAX_UPLOAD_BYTES) {
      return res.status(400).json({
        error: 'File size must be greater than 0 bytes and up to 1 GB.',
      });
    }

    const uploadId = crypto.randomBytes(16).toString('hex');
    const storedFileName = `${Date.now()}_${crypto.randomUUID()}${ext}`;
    const diskPath = path.join(UPLOADS_DIR, storedFileName);
    fs.writeFileSync(diskPath, Buffer.alloc(0));

    stagedUploads.set(uploadId, {
      id: uploadId,
      originalName,
      storedFileName,
      diskPath,
      mimeType: ALLOWED_MIMES.has(mimeType) ? mimeType : 'application/octet-stream',
      expectedSize: totalSize,
      receivedBytes: 0,
      ready: false,
      createdAt: Date.now(),
    });

    return res.status(201).json({
      uploadId,
      chunkSize: UPLOAD_CHUNK_BYTES,
      maxFileBytes: MAX_UPLOAD_BYTES,
    });
  });

  app.post(
    '/api/uploads/:uploadId/chunk',
    express.raw({ type: '*/*', limit: '12mb' }),
    async (req, res) => {
      const uploadId = String(req.params.uploadId || '');
      if (!/^[a-f0-9]{32}$/.test(uploadId)) {
        return res.status(400).json({ error: 'Invalid uploadId.' });
      }
      const rec = stagedUploads.get(uploadId);
      if (!rec || rec.ready) {
        return res.status(404).json({ error: 'Upload session not found or already completed.' });
      }
      const chunk = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (chunk.length === 0) {
        return res.status(400).json({ error: 'Empty chunk received.' });
      }
      if (rec.receivedBytes + chunk.length > MAX_UPLOAD_BYTES) {
        purgeStagedUpload(uploadId, true);
        return res.status(413).json({ error: 'File exceeds maximum 1 GB upload limit.' });
      }
      try {
        const offsetHeader = req.headers['x-chunk-offset'];
        const parsedOffset = offsetHeader !== undefined ? Number(offsetHeader) : NaN;
        if (Number.isInteger(parsedOffset) && parsedOffset >= 0 && parsedOffset <= MAX_UPLOAD_BYTES) {
          if (parsedOffset + chunk.length > MAX_UPLOAD_BYTES) {
            purgeStagedUpload(uploadId, true);
            return res.status(413).json({ error: 'File exceeds maximum 1 GB upload limit.' });
          }
          const fh = await fs.promises.open(rec.diskPath, 'r+');
          try {
            await fh.write(chunk, 0, chunk.length, parsedOffset);
          } finally {
            await fh.close();
          }
          rec.receivedBytes = Math.max(rec.receivedBytes, parsedOffset + chunk.length);
        } else {
          await fs.promises.appendFile(rec.diskPath, chunk);
          rec.receivedBytes += chunk.length;
        }
        return res.json({
          ok: true,
          uploadId,
          receivedBytes: rec.receivedBytes,
          expectedSize: rec.expectedSize,
        });
      } catch (err) {
        purgeStagedUpload(uploadId, true);
        return res.status(500).json({
          error: (err as Error).message || 'Failed to write upload chunk.',
        });
      }
    }
  );

  app.post('/api/uploads/:uploadId/complete', (req, res) => {
    const uploadId = String(req.params.uploadId || '');
    if (!/^[a-f0-9]{32}$/.test(uploadId)) {
      return res.status(400).json({ error: 'Invalid uploadId.' });
    }
    const rec = stagedUploads.get(uploadId);
    if (!rec) {
      return res.status(404).json({ error: 'Upload session not found.' });
    }
    if (rec.receivedBytes <= 0 || !fs.existsSync(rec.diskPath)) {
      purgeStagedUpload(uploadId, true);
      return res.status(400).json({ error: 'No uploaded bytes received for this file.' });
    }
    rec.ready = true;
    return res.json({
      stagedUploadId: rec.id,
      originalName: rec.originalName,
      mimeType: rec.mimeType,
      sizeBytes: rec.receivedBytes,
    });
  });

  // Stream a Google Drive file (up to 1 GB) directly to disk using client's Google OAuth Bearer token
  app.post('/api/drive/import', async (req, res) => {
    const authHeader = String(req.headers.authorization || '');
    if (!authHeader.startsWith('Bearer ') || authHeader.length < 20) {
      return res.status(401).json({ error: 'Google Drive authorization token is required.' });
    }
    const fileId = String(req.body?.fileId || '').trim();
    if (!/^[a-zA-Z0-9_-]{5,120}$/.test(fileId)) {
      return res.status(400).json({ error: 'Invalid Google Drive fileId.' });
    }
    const rawName = String(req.body?.fileName || 'drive-document.pdf').trim().slice(0, 170);
    const sourceMime = String(req.body?.mimeType || 'application/octet-stream').trim();

    const isGoogleWorkspaceDoc =
      sourceMime === 'application/vnd.google-apps.document' ||
      sourceMime === 'application/vnd.google-apps.spreadsheet' ||
      sourceMime === 'application/vnd.google-apps.presentation';

    const finalName = isGoogleWorkspaceDoc
      ? rawName.toLowerCase().endsWith('.pdf')
        ? rawName
        : `${rawName}.pdf`
      : rawName;
    const ext = path.extname(finalName).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return res.status(400).json({
        error: `Unsupported Drive file type "${ext}". Allowed: PDF, Google Docs/Sheets/Slides, Word, Excel, PowerPoint, JPG, PNG, WEBP.`,
      });
    }

    const downloadUrl = isGoogleWorkspaceDoc
      ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=application/pdf`
      : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;

    const uploadId = crypto.randomBytes(16).toString('hex');
    const storedFileName = `${Date.now()}_${crypto.randomUUID()}${ext}`;
    const diskPath = path.join(UPLOADS_DIR, storedFileName);

    try {
      const driveRes = await fetch(downloadUrl, {
        headers: { Authorization: authHeader },
      });
      if (!driveRes.ok || !driveRes.body) {
        return res.status(driveRes.status === 401 ? 401 : 400).json({
          error: `Google Drive download failed (HTTP ${driveRes.status}). Please re-sign in with Google and try again.`,
        });
      }

      const contentLengthHeader = Number(driveRes.headers.get('content-length') || 0);
      if (contentLengthHeader > MAX_UPLOAD_BYTES) {
        return res.status(413).json({ error: 'Google Drive file exceeds the 1 GB limit.' });
      }

      const writeStream = fs.createWriteStream(diskPath);
      const reader = driveRes.body.getReader();
      let receivedBytes = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          receivedBytes += value.byteLength;
          if (receivedBytes > MAX_UPLOAD_BYTES) {
            writeStream.destroy();
            if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
            return res.status(413).json({ error: 'Google Drive file exceeds the 1 GB limit.' });
          }
          if (!writeStream.write(Buffer.from(value))) {
            await new Promise<void>((resolve, reject) => {
              writeStream.once('drain', resolve);
              writeStream.once('error', reject);
            });
          }
        }
        await new Promise<void>((resolve, reject) => {
          writeStream.end(() => resolve());
          writeStream.once('error', reject);
        });
      } catch (streamErr) {
        writeStream.destroy();
        if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
        throw streamErr;
      }

      if (receivedBytes <= 0) {
        if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
        return res.status(400).json({ error: 'Downloaded Google Drive file was empty.' });
      }

      const resolvedMime = isGoogleWorkspaceDoc
        ? 'application/pdf'
        : ALLOWED_MIMES.has(sourceMime)
          ? sourceMime
          : 'application/octet-stream';

      stagedUploads.set(uploadId, {
        id: uploadId,
        originalName: finalName,
        storedFileName,
        diskPath,
        mimeType: resolvedMime,
        expectedSize: receivedBytes,
        receivedBytes,
        ready: true,
        createdAt: Date.now(),
      });

      return res.json({
        stagedUploadId: uploadId,
        originalName: finalName,
        mimeType: resolvedMime,
        sizeBytes: receivedBytes,
      });
    } catch (err) {
      if (fs.existsSync(diskPath)) {
        try {
          fs.unlinkSync(diskPath);
        } catch {
          // ignore
        }
      }
      return res.status(500).json({
        error: (err as Error).message || 'Could not stream file from Google Drive.',
      });
    }
  });

  app.post('/api/orders', (req, res) => {
    upload.array('files', 20)(req, res, (uploadErr) => {
      if (uploadErr) {
        return res.status(400).json({ error: uploadErr.message || 'File upload failed.' });
      }

      const uploadedFiles = (req.files as Express.Multer.File[]) || [];
      const cleanupUploadedOnError = () => {
        for (const f of uploadedFiles) {
          try {
            fs.unlinkSync(f.path);
          } catch {
            // ignore
          }
        }
      };

      try {
        const db = loadDatabase();
        const metadataRaw = String(req.body.metadata || '');
        if (!metadataRaw) {
          cleanupUploadedOnError();
          return res.status(400).json({ error: 'Order metadata is required.' });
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
          cleanupUploadedOnError();
          return res.status(400).json({ error: 'Order metadata payload is malformed JSON.' });
        }

        const branch = db.branches.find(
          (b) => b.isActive && (b.id === meta.branchId || b.code === meta.branchId)
        );
        if (!branch) {
          cleanupUploadedOnError();
          return res.status(400).json({ error: 'Selected branch is invalid or inactive.' });
        }

        const rawName = String(meta.customerName || '').trim().slice(0, 80);
        const customerName = rawName.length >= 2 ? rawName : 'Walk-in Customer';
        const customerPhone = String(meta.customerPhone || '').replace(/[^\d+\s-]/g, '').trim().slice(0, 20);
        const customerEmail = String(meta.customerEmail || '').trim().slice(0, 100);

        if (!Array.isArray(meta.items) || meta.items.length === 0) {
          cleanupUploadedOnError();
          return res.status(400).json({
            error: 'At least one uploaded document with print settings is required.',
          });
        }

        const resolvedSources: Array<{
          originalName: string;
          storedFileName: string;
          mimeType: string;
          sizeBytes: number;
          stagedIdToConsume?: string;
        }> = [];
        let multipartIdx = 0;

        for (const itemMeta of meta.items) {
          if (itemMeta.stagedUploadId) {
            const staged = stagedUploads.get(itemMeta.stagedUploadId);
            if (!staged || !staged.ready || !fs.existsSync(staged.diskPath)) {
              cleanupUploadedOnError();
              return res.status(400).json({
                error: 'One of the large/Google Drive uploaded files expired. Please re-attach it.',
              });
            }
            resolvedSources.push({
              originalName: staged.originalName,
              storedFileName: staged.storedFileName,
              mimeType: staged.mimeType,
              sizeBytes: staged.receivedBytes,
              stagedIdToConsume: staged.id,
            });
          } else {
            const file = uploadedFiles[multipartIdx++];
            if (!file) {
              cleanupUploadedOnError();
              return res.status(400).json({
                error: 'Each uploaded document must include matching print settings.',
              });
            }
            resolvedSources.push({
              originalName: file.originalname,
              storedFileName: path.basename(file.filename),
              mimeType: file.mimetype,
              sizeBytes: file.size,
            });
          }
        }

        // Snapshot current pricing rule immutably for this order
        const pricingSnapshot: PricingRule = { ...db.pricing };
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
            pagesPerSheet: [1, 2, 4, 6, 9].includes(Number(s.pagesPerSheet))
              ? (Number(s.pagesPerSheet) as PrintDocumentSettings['pagesPerSheet'])
              : 1,
          };

          const quote = calculateDocumentQuote(totalPages, sanitizedSettings, pricingSnapshot);
          if (quote.rangeError) {
            cleanupUploadedOnError();
            return res.status(400).json({
              error: `Document "${srcFile.originalName}": ${quote.rangeError}`,
            });
          }
          quotes.push(quote);

          docItems.push({
            id: crypto.randomUUID(),
            originalName: srcFile.originalName.slice(0, 180),
            storedFileName: srcFile.storedFileName,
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

        // Release staged map handles (files now belong to the saved order)
        for (const src of resolvedSources) {
          if (src.stagedIdToConsume) {
            stagedUploads.delete(src.stagedIdToConsume);
          }
        }

        // Validate optional promo code strictly against active shop promotions
        let promoDiscountPercent = 0;
        let promoCodeApplied: string | null = null;
        const requestedCode = String(meta.promoCode || '').trim().toUpperCase();
        if (requestedCode) {
          const promo = db.promotions.find(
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
            provider: db.paymentSettings.webhookConfigured
              ? 'UPI_GATEWAY_WEBHOOK'
              : 'UPI_DIRECT_BANK_VERIFY',
            upiVpa: db.paymentSettings.upiVpa,
            merchantName: db.paymentSettings.merchantName,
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

        db.orders.unshift(order);
        saveDatabase(db, false);

        const upiUri = `upi://pay?pa=${encodeURIComponent(order.payment.upiVpa)}&pn=${encodeURIComponent(order.payment.merchantName)}&am=${order.totalAmount.toFixed(2)}&cu=INR&tr=${encodeURIComponent(order.id)}&tn=${encodeURIComponent(`KB Smart Print ${order.id}`)}`;

        return res.status(201).json({
          order: sanitizeOrderForCustomer(order),
          upiUri,
          branchOnline: branch.agentStatus === 'online',
        });
      } catch (err) {
        cleanupUploadedOnError();
        console.error('Create order error:', err);
        return res.status(500).json({ error: 'Unable to create print order.' });
      }
    });
  });

  // Submit customer UTR reference for reconciliation ONLY (NEVER auto-verifies or releases print job!)
  app.post('/api/orders/:orderId/submit-utr', (req, res) => {
    const db = loadDatabase();
    const order = db.orders.find((o) => o.id === req.params.orderId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    if (order.paymentStatus === 'VERIFIED') {
      return res.json({ order: sanitizeOrderForCustomer(order), message: 'Payment already verified.' });
    }

    const utr = String(req.body?.utr || '').replace(/[^a-zA-Z0-9]/g, '').trim().slice(0, 32);
    if (utr.length < 8) {
      return res.status(400).json({
        error: 'Please enter a valid UPI Transaction Reference / UTR number (minimum 8 characters).',
      });
    }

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

    saveDatabase(db, false);

    return res.json({
      order: sanitizeOrderForCustomer(order),
      message:
        'UTR reference recorded. Printing will start automatically once your UPI payment is confirmed by the payment gateway or verified in the shop bank account.',
    });
  });

  // Track order by Order ID or phone number
  app.get('/api/orders/track', (req, res) => {
    const orderId = String(req.query.orderId || '').trim().toUpperCase();
    const phone = String(req.query.phone || '').replace(/\D/g, '');
    const db = loadDatabase();

    if (orderId) {
      const order = db.orders.find((o) => o.id.toUpperCase() === orderId);
      if (!order) {
        return res.status(404).json({ error: `Order "${orderId}" not found.` });
      }
      const branch = db.branches.find((b) => b.id === order.branchId);
      const upiUri = `upi://pay?pa=${encodeURIComponent(order.payment.upiVpa)}&pn=${encodeURIComponent(order.payment.merchantName)}&am=${order.totalAmount.toFixed(2)}&cu=INR&tr=${encodeURIComponent(order.id)}&tn=${encodeURIComponent(`KB Smart Print ${order.id}`)}`;
      return res.json({
        orders: [sanitizeOrderForCustomer(order)],
        upiUri,
        branchOnline: branch?.agentStatus === 'online',
      });
    }

    if (phone.length >= 10) {
      const matching = db.orders
        .filter((o) => o.customerPhone.replace(/\D/g, '').endsWith(phone.slice(-10)))
        .slice(0, 15)
        .map(sanitizeOrderForCustomer);
      return res.json({ orders: matching });
    }

    return res.status(400).json({ error: 'Provide an Order ID or 10-digit mobile number to track.' });
  });

  // =========================================================================
  // VERIFIED UPI PAYMENT GATEWAY WEBHOOK (HMAC-SHA256)
  // =========================================================================

  app.post('/api/payments/webhook', (req, res) => {
    const webhookSecret = process.env.PAYMENT_WEBHOOK_SECRET || '';
    if (!webhookSecret) {
      return res.status(503).json({
        error:
          'Payment webhook verification secret (PAYMENT_WEBHOOK_SECRET) is not configured on the server.',
      });
    }

    const signature = String(req.headers['x-kb-payment-signature'] || req.headers['x-razorpay-signature'] || '');
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    if (!signature || !rawBody) {
      return res.status(401).json({ error: 'Missing webhook signature.' });
    }

    const expectedSig = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    if (!safeCompareSecret(signature, expectedSig)) {
      return res.status(401).json({ error: 'Invalid webhook signature.' });
    }

    const { orderId, status, amount, bankUtr } = req.body as {
      orderId?: string;
      status?: string;
      amount?: number;
      bankUtr?: string;
    };

    if (!orderId || status !== 'CAPTURED' || !bankUtr) {
      return res.status(400).json({ error: 'Webhook payload must include orderId, status=CAPTURED, and bankUtr.' });
    }

    const db = loadDatabase();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    if (typeof amount === 'number' && Math.abs(amount - order.totalAmount) > 0.01) {
      return res.status(400).json({ error: 'Paid amount does not match quoted order total.' });
    }

    if (order.paymentStatus !== 'VERIFIED') {
      releaseOrderAfterVerifiedPayment(db, order, bankUtr, 'UPI Payment Gateway Webhook', 'webhook_hmac');
      saveDatabase(db, false);
    }

    return res.json({ received: true, orderId: order.id, printStatus: order.printStatus });
  });

  // =========================================================================
  // WINDOWS PRINT AGENT API (Authenticated per-branch key)
  // =========================================================================

  app.post('/api/agent/heartbeat', requirePrintAgent, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const branch = db.branches.find((b) => b.id === req.agentBranch!.id);
    if (!branch) return res.status(404).json({ error: 'Branch not found.' });

    const now = new Date().toISOString();
    branch.agentStatus = 'online';
    branch.agentLastHeartbeatAt = now;
    branch.agentVersion = String(req.body?.agentVersion || '1.1.0').slice(0, 32);
    if (typeof req.body?.hostname === 'string' && req.body.hostname.trim()) {
      branch.agentHostname = req.body.hostname.trim().slice(0, 80);
    }

    const incomingPrinters = Array.isArray(req.body?.printers) ? req.body.printers : [];
    for (const reported of incomingPrinters) {
      const target = branch.printers.find((p) => p.modelId === reported.modelId);
      if (target) {
        const allowedStatuses = ['online', 'offline', 'busy', 'paper_jam', 'low_ink', 'error'];
        if (allowedStatuses.includes(reported.status)) {
          target.status = reported.status;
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

    // Queue recovery: transition QUEUED_AGENT_OFFLINE orders back to QUEUED when agent reconnects
    let recovered = 0;
    for (const order of db.orders) {
      if (
        order.branchId === branch.id &&
        order.paymentStatus === 'VERIFIED' &&
        order.printStatus === 'QUEUED_AGENT_OFFLINE'
      ) {
        order.printStatus = 'QUEUED';
        order.updatedAt = now;
        order.auditLog.push({
          timestamp: now,
          actor: 'Windows Print Agent',
          action: 'QUEUE_RECOVERED',
          note: 'Shop computer reconnected; verified order moved back into active print queue.',
        });
        recovered++;
      }
    }

    saveDatabase(db, false);
    return res.json({ ok: true, recoveredOrders: recovered, serverTime: now });
  });

  // Atomic claim with duplicate-print protection
  app.post('/api/agent/jobs/claim', requirePrintAgent, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const branch = db.branches.find((b) => b.id === req.agentBranch!.id);
    if (!branch) return res.status(404).json({ error: 'Branch not found.' });

    const nowMs = Date.now();
    const LEASE_TIMEOUT_MS = 5 * 60 * 1000;

    // Recover stale crashed print leases automatically
    for (const order of db.orders) {
      if (
        order.branchId === branch.id &&
        order.paymentStatus === 'VERIFIED' &&
        order.printStatus === 'PRINTING' &&
        order.claimedAt &&
        nowMs - Date.parse(order.claimedAt) > LEASE_TIMEOUT_MS
      ) {
        if (order.printAttempts < order.maxPrintAttempts) {
          order.printStatus = 'QUEUED';
          order.activeClaimToken = null;
          order.claimedAt = null;
          order.auditLog.push({
            timestamp: new Date().toISOString(),
            actor: 'Queue Recovery',
            action: 'LEASE_EXPIRED_REQUEUE',
            note: 'Previous print claim timed out; re-queued safely.',
          });
        } else {
          order.printStatus = 'FAILED';
          order.lastPrinterError = 'Exceeded maximum automatic print retry attempts.';
        }
      }
    }

    // Only claim orders that have VERIFIED payment and are QUEUED (FIFO oldest first)
    const eligible = [...db.orders]
      .reverse()
      .find(
        (o) =>
          o.branchId === branch.id &&
          o.paymentStatus === 'VERIFIED' &&
          o.printStatus === 'QUEUED' &&
          !o.activeClaimToken &&
          o.printAttempts < o.maxPrintAttempts
      );

    if (!eligible) {
      return res.json({ order: null });
    }

    const now = new Date().toISOString();
    const claimToken = crypto.randomBytes(20).toString('hex');
    eligible.printStatus = 'PRINTING';
    eligible.activeClaimToken = claimToken;
    eligible.claimedAt = now;
    eligible.printAttempts += 1;
    eligible.updatedAt = now;
    eligible.auditLog.push({
      timestamp: now,
      actor: 'Windows Print Agent',
      action: 'JOB_CLAIMED',
      note: `Claimed verified print job (attempt #${eligible.printAttempts}). Duplicate-print lock active.`,
    });

    saveDatabase(db, false);
    return res.json({ order: eligible, claimToken });
  });

  // Serve private uploaded file ONLY to the authenticated Print Agent holding the active claim token
  app.get('/api/agent/files/:orderId/:docId', requirePrintAgent, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const claimToken = String(req.query.claimToken || '');
    const order = db.orders.find(
      (o) => o.id === req.params.orderId && o.branchId === req.agentBranch!.id
    );
    if (!order || order.paymentStatus !== 'VERIFIED') {
      return res.status(403).json({ error: 'Order is not eligible for print file download.' });
    }
    if (!order.activeClaimToken || !safeCompareSecret(claimToken, order.activeClaimToken)) {
      return res.status(403).json({ error: 'Invalid or expired print claim token.' });
    }

    const doc = order.documents.find((d) => d.id === req.params.docId);
    if (!doc || !doc.storedFileName) {
      return res.status(404).json({ error: 'Document file not found or already deleted.' });
    }

    const safeFile = path.basename(doc.storedFileName);
    const fullPath = path.resolve(UPLOADS_DIR, safeFile);
    if (!fullPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Stored document file is unavailable.' });
    }

    return res.sendFile(fullPath);
  });

  app.post('/api/agent/jobs/:orderId/status', requirePrintAgent, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const order = db.orders.find(
      (o) => o.id === req.params.orderId && o.branchId === req.agentBranch!.id
    );
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const { claimToken, status, message } = req.body as {
      claimToken?: string;
      status?: 'COMPLETED' | 'FAILED';
      message?: string;
    };

    if (!order.activeClaimToken || !safeCompareSecret(String(claimToken || ''), order.activeClaimToken)) {
      return res.status(403).json({ error: 'Duplicate-print protection: invalid claim token.' });
    }

    const now = new Date().toISOString();
    order.activeClaimToken = null;
    order.claimedAt = null;
    order.updatedAt = now;

    if (status === 'COMPLETED') {
      order.printStatus = 'COMPLETED';
      order.completedAt = now;
      order.lastPrinterError = null;
      const branch = db.branches.find((b) => b.id === order.branchId);
      if (branch) {
        for (const doc of order.documents) {
          const printer = branch.printers.find((p) => p.modelId === doc.routedPrinterId);
          if (printer) printer.jobsCompleted += 1;
        }
      }
      order.auditLog.push({
        timestamp: now,
        actor: 'Windows Print Agent',
        action: 'PRINT_COMPLETED',
        note: String(message || 'All documents spooled and completed on shop printer.').slice(0, 240),
      });
    } else {
      order.printStatus = 'FAILED';
      order.lastPrinterError = String(message || 'Printer reported an error.').slice(0, 240);
      order.auditLog.push({
        timestamp: now,
        actor: 'Windows Print Agent',
        action: 'PRINT_FAILED',
        note: order.lastPrinterError,
      });
    }

    saveDatabase(db, false);
    return res.json({ ok: true, printStatus: order.printStatus });
  });

  // =========================================================================
  // ADMIN AUTHENTICATION & FIRST-RUN OWNER BOOTSTRAP
  // =========================================================================

  app.get('/api/auth/status', (req, res) => {
    const db = loadDatabase();
    const envPasscodeSet = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const hasClaimedOwner = db.staff.some((s) => s.role === 'owner' && s.isActive);

    let currentAdmin: SessionPayload | null = null;
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      currentAdmin = verifySessionToken(authHeader.slice(7).trim());
    }

    return res.json({
      needsFirstRunSetup: !envPasscodeSet && !hasClaimedOwner,
      envPasscodeConfigured: envPasscodeSet,
      authenticated: Boolean(currentAdmin),
      admin: currentAdmin,
    });
  });

  // First-run owner claim (atomically locks once an owner exists or ADMIN_PASSCODE is set)
  app.post('/api/auth/bootstrap', (req, res) => {
    const db = loadDatabase();
    const envPasscodeSet = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const hasClaimedOwner = db.staff.some((s) => s.role === 'owner' && s.isActive);

    if (envPasscodeSet || hasClaimedOwner) {
      return res.status(409).json({
        error: 'Owner account is already configured. Please sign in with your credentials.',
      });
    }

    const username = String(req.body?.username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const fullName = String(req.body?.fullName || '').trim().slice(0, 80);
    const password = String(req.body?.password || '');

    if (username.length < 3 || fullName.length < 2 || password.length < 8) {
      return res.status(400).json({
        error: 'Provide a username (3+ chars), full name, and strong password (8+ characters).',
      });
    }

    const now = new Date().toISOString();
    const owner = {
      id: crypto.randomUUID(),
      username,
      fullName,
      role: 'owner' as StaffRole,
      branchIds: ['*'],
      isActive: true,
      passwordHash: hashPassword(password),
      createdAt: now,
      lastLoginAt: now,
    };

    db.staff.push(owner);
    saveDatabase(db, 'owner_bootstrap');

    const token = signSessionToken({
      staffId: owner.id,
      username: owner.username,
      fullName: owner.fullName,
      role: owner.role,
      branchIds: owner.branchIds,
    });

    return res.status(201).json({
      token,
      admin: toPublicStaff(owner),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const db = loadDatabase();
    const username = String(req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    // Configured process.env.ADMIN_PASSCODE always overrides for 'owner' / 'admin' login
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (
      envPasscode &&
      (username === 'owner' || username === 'admin') &&
      safeCompareSecret(password, envPasscode)
    ) {
      const token = signSessionToken({
        staffId: 'env-owner',
        username,
        fullName: 'KB Smart Print Owner',
        role: 'owner',
        branchIds: ['*'],
      });
      return res.json({
        token,
        admin: {
          id: 'env-owner',
          username,
          fullName: 'KB Smart Print Owner',
          role: 'owner',
          branchIds: ['*'],
          isActive: true,
          createdAt: db.initializedAt,
          lastLoginAt: new Date().toISOString(),
        },
      });
    }

    const staff = db.staff.find((s) => s.username === username && s.isActive);
    if (!staff || !verifyPassword(password, staff.passwordHash)) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    staff.lastLoginAt = new Date().toISOString();
    saveDatabase(db, false);

    const token = signSessionToken({
      staffId: staff.id,
      username: staff.username,
      fullName: staff.fullName,
      role: staff.role,
      branchIds: staff.branchIds,
    });

    return res.json({
      token,
      admin: toPublicStaff(staff),
    });
  });

  // =========================================================================
  // ADMIN DASHBOARD API (RBAC Protected)
  // =========================================================================

  app.get('/api/admin/overview', requireAdmin(['owner', 'manager', 'operator']), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    refreshDynamicFlags(db);
    const admin = req.admin!;
    const allowedBranches =
      admin.role === 'owner' || admin.branchIds.includes('*')
        ? db.branches
        : db.branches.filter((b) => admin.branchIds.includes(b.id));
    const allowedBranchIds = new Set(allowedBranches.map((b) => b.id));
    const orders = db.orders.filter((o) => allowedBranchIds.has(o.branchId));

    // Aggregate customers
    const customerMap = new Map<
      string,
      { phone: string; name: string; email: string; totalOrders: number; verifiedSpend: number; lastOrderAt: string }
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

    res.json({
      pricing: db.pricing,
      paymentSettings: db.paymentSettings,
      branches: allowedBranches.map((b) =>
        admin.role === 'owner' ? b : { ...b, agentKey: `${b.agentKey.slice(0, 12)}••••` }
      ),
      promotions: db.promotions.sort((a, b) => a.displayOrder - b.displayOrder),
      orders,
      customers: Array.from(customerMap.values()),
      staff: admin.role === 'owner' ? db.staff.map(toPublicStaff) : [],
      backups: admin.role === 'owner' ? listBackupSnapshots() : [],
    });
  });

  // Verify bank UPI payment after reconciling Kotak Bank / Google Pay Business statement
  app.post('/api/admin/orders/:orderId/verify-payment', requireAdmin(['owner', 'manager']), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const order = db.orders.find((o) => o.id === req.params.orderId);
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const bankUtr = String(req.body?.bankUtr || '').replace(/[^a-zA-Z0-9]/g, '').trim().slice(0, 36);
    if (bankUtr.length < 8) {
      return res.status(400).json({
        error: 'Enter the verified Kotak Bank / Google Pay Business UTR/RRN (min 8 chars) before releasing the print job.',
      });
    }

    if (order.paymentStatus === 'VERIFIED') {
      return res.status(400).json({ error: 'Order payment is already verified.' });
    }

    releaseOrderAfterVerifiedPayment(
      db,
      order,
      bankUtr,
      `${req.admin!.fullName} (${req.admin!.role})`,
      'admin_bank_reconciliation'
    );
    saveDatabase(db, false);
    return res.json({ order });
  });

  // Controlled reprint (requires verified payment & explicit reason; preserves duplicate-print audit trail)
  app.post('/api/admin/orders/:orderId/reprint', requireAdmin(['owner', 'manager']), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const order = db.orders.find((o) => o.id === req.params.orderId);
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    if (order.paymentStatus !== 'VERIFIED') {
      return res.status(400).json({ error: 'Cannot reprint an order without verified payment.' });
    }

    const reason = String(req.body?.reason || '').trim().slice(0, 200);
    if (reason.length < 4) {
      return res.status(400).json({ error: 'Provide a clear reason for controlled reprint (e.g., paper jam).' });
    }

    const hasRemainingFiles = order.documents.every((d) => Boolean(d.storedFileName));
    if (!hasRemainingFiles) {
      return res.status(400).json({
        error: 'One or more uploaded documents were already purged by the auto-deletion policy.',
      });
    }

    const branch = db.branches.find((b) => b.id === order.branchId);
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
      actor: `${req.admin!.fullName} (${req.admin!.role})`,
      action: 'CONTROLLED_REPRINT_AUTHORIZED',
      note: `Authorized reprint #${order.reprintAuthorizedCount}. Reason: ${reason}`,
    });

    saveDatabase(db, false);
    return res.json({ order });
  });

  // Record counter-assisted print completion (e.g., manual A3 colour or verified counter handoff)
  app.post('/api/admin/orders/:orderId/mark-counter-completed', requireAdmin(['owner', 'manager', 'operator']), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const order = db.orders.find((o) => o.id === req.params.orderId);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.paymentStatus !== 'VERIFIED') {
      return res.status(400).json({ error: 'Order payment must be verified before marking completed.' });
    }

    const note = String(req.body?.note || 'Counter operator confirmed physical print handoff.').slice(0, 200);
    const now = new Date().toISOString();
    order.printStatus = 'COMPLETED';
    order.activeClaimToken = null;
    order.claimedAt = null;
    order.completedAt = now;
    order.updatedAt = now;
    order.auditLog.push({
      timestamp: now,
      actor: `${req.admin!.fullName} (${req.admin!.role})`,
      action: 'COUNTER_PRINT_COMPLETED',
      note,
    });

    saveDatabase(db, false);
    return res.json({ order });
  });

  // Refund order
  app.post('/api/admin/orders/:orderId/refund', requireAdmin(['owner', 'manager']), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const order = db.orders.find((o) => o.id === req.params.orderId);
    if (!order) return res.status(404).json({ error: 'Order not found.' });

    const reason = String(req.body?.reason || '').trim().slice(0, 200);
    const refundReference = String(req.body?.refundReference || '').trim().slice(0, 60);
    if (reason.length < 4 || refundReference.length < 4) {
      return res.status(400).json({ error: 'Enter both a refund reason and bank/UPI refund reference.' });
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
      actor: `${req.admin!.fullName} (${req.admin!.role})`,
      action: 'ORDER_REFUNDED',
      note: `Refund Ref ${refundReference} — ${reason}`,
    });

    saveDatabase(db, 'order_refund');
    return res.json({ order });
  });

  // Update editable printing prices (never alters existing paid/created orders' pricingSnapshot!)
  app.put('/api/admin/pricing', requireAdmin(['owner']), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as Partial<PricingRule>;
    const num = (v: unknown, fallback: number, min = 0.25, max = 500) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= min && n <= max ? Number(n.toFixed(2)) : fallback;
    };

    db.pricing = {
      a4BwSingle: num(body.a4BwSingle, db.pricing.a4BwSingle),
      a4BwDouble: num(body.a4BwDouble, db.pricing.a4BwDouble),
      a4ColorSingle: num(body.a4ColorSingle, db.pricing.a4ColorSingle),
      a4ColorDouble: num(body.a4ColorDouble, db.pricing.a4ColorDouble),
      a3BwSingle: num(body.a3BwSingle, db.pricing.a3BwSingle),
      a3BwDouble: num(body.a3BwDouble, db.pricing.a3BwDouble),
      a3ColorSingle: num(body.a3ColorSingle, db.pricing.a3ColorSingle),
      a3ColorDouble: num(body.a3ColorDouble, db.pricing.a3ColorDouble),
      bulkDiscountMinSheets: Math.max(0, Math.min(10000, Math.floor(Number(body.bulkDiscountMinSheets ?? db.pricing.bulkDiscountMinSheets)))),
      bulkDiscountPercent: Math.max(0, Math.min(50, Number(body.bulkDiscountPercent ?? db.pricing.bulkDiscountPercent))),
      currency: 'INR',
      updatedAt: new Date().toISOString(),
      updatedBy: req.admin!.fullName,
    };

    saveDatabase(db, 'pricing_update');
    return res.json({ pricing: db.pricing });
  });

  // Update UPI / Payment & Retention Settings
  app.put('/api/admin/payment-settings', requireAdmin(['owner']), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const body = req.body || {};
    const upiVpa = String(body.upiVpa || db.paymentSettings.upiVpa).trim().slice(0, 80);
    if (!upiVpa.includes('@')) {
      return res.status(400).json({ error: 'Enter a valid UPI VPA (e.g., kbsmartprint@kotak).' });
    }
    db.paymentSettings = {
      ...db.paymentSettings,
      upiVpa,
      merchantName: String(body.merchantName || db.paymentSettings.merchantName).trim().slice(0, 80),
      bankName: String(body.bankName || db.paymentSettings.bankName).trim().slice(0, 100),
      providerLabel: String(body.providerLabel || db.paymentSettings.providerLabel).trim().slice(0, 100),
      fileRetentionHoursAfterComplete: Math.max(1, Math.min(168, Number(body.fileRetentionHoursAfterComplete || 24))),
      fileRetentionHoursUnpaid: Math.max(1, Math.min(168, Number(body.fileRetentionHoursUnpaid || 48))),
    };
    saveDatabase(db, 'payment_settings_update');
    return res.json({ paymentSettings: db.paymentSettings });
  });

  // Branch Management
  app.post('/api/admin/branches', requireAdmin(['owner']), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const name = String(req.body?.name || '').trim().slice(0, 100);
    const code = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
    const address = String(req.body?.address || '').trim().slice(0, 200);
    const phone = String(req.body?.phone || '').trim().slice(0, 30);
    const city = String(req.body?.city || '').trim().slice(0, 60);

    if (!name || !code) {
      return res.status(400).json({ error: 'Branch name and unique branch code are required.' });
    }
    if (db.branches.some((b) => b.code === code)) {
      return res.status(409).json({ error: `Branch code "${code}" already exists.` });
    }

    const now = new Date().toISOString();
    const id = `branch-${code.toLowerCase()}-${crypto.randomInt(100, 999)}`;
    const branch: Branch = {
      id,
      code,
      name,
      address,
      phone,
      city,
      isActive: true,
      agentKey: generateAgentKey(),
      agentStatus: 'offline',
      agentLastHeartbeatAt: null,
      agentVersion: null,
      printers: [
        {
          id: `${id}-canon`,
          modelId: 'canon-ir-6575',
          name: 'Canon imageRUNNER ADVANCE 6575 III',
          windowsQueueName: String(req.body?.canonQueueName || 'Canon imageRUNNER ADVANCE 6575 III').slice(0, 120),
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
          windowsQueueName: String(req.body?.epsonQueueName || 'EPSON L3110 Series').slice(0, 120),
          capabilities: { paperSizes: ['A4'], colorModes: ['color', 'bw'], supportsDuplex: false },
          status: 'offline',
          lastUpdatedAt: null,
          lastError: 'Waiting for Windows Print Agent connection',
          jobsCompleted: 0,
        },
      ],
      createdAt: now,
    };

    db.branches.push(branch);
    saveDatabase(db, 'branch_created');
    return res.status(201).json({ branch });
  });

  app.put('/api/admin/branches/:branchId', requireAdmin(['owner']), (req, res) => {
    const db = loadDatabase();
    const branch = db.branches.find((b) => b.id === req.params.branchId);
    if (!branch) return res.status(404).json({ error: 'Branch not found.' });

    if (typeof req.body?.name === 'string') branch.name = req.body.name.trim().slice(0, 100);
    if (typeof req.body?.address === 'string') branch.address = req.body.address.trim().slice(0, 200);
    if (typeof req.body?.phone === 'string') branch.phone = req.body.phone.trim().slice(0, 30);
    if (typeof req.body?.city === 'string') branch.city = req.body.city.trim().slice(0, 60);
    if (typeof req.body?.isActive === 'boolean') branch.isActive = req.body.isActive;
    if (typeof req.body?.canonQueueName === 'string') {
      const p = branch.printers.find((x) => x.modelId === 'canon-ir-6575');
      if (p) p.windowsQueueName = req.body.canonQueueName.trim().slice(0, 120);
    }
    if (typeof req.body?.epsonQueueName === 'string') {
      const p = branch.printers.find((x) => x.modelId === 'epson-l3110');
      if (p) p.windowsQueueName = req.body.epsonQueueName.trim().slice(0, 120);
    }
    if (req.body?.rotateAgentKey === true) {
      branch.agentKey = generateAgentKey();
    }

    saveDatabase(db, 'branch_updated');
    return res.json({ branch });
  });

  // Download ready-to-install Windows Print Agent ZIP package for a branch
  app.get('/api/admin/branches/:branchId/agent-zip', requireAdmin(['owner', 'manager']), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const branch = db.branches.find((b) => b.id === req.params.branchId);
    if (!branch) return res.status(404).json({ error: 'Branch not found.' });

    const admin = req.admin!;
    if (admin.role !== 'owner' && !admin.branchIds.includes('*') && !admin.branchIds.includes(branch.id)) {
      return res.status(403).json({ error: 'Not authorized for this branch.' });
    }

    try {
      const zipBuffer = await buildWindowsPrintAgentZip(branch, getBaseUrl(req));
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="kb-windows-print-agent-${branch.code.toLowerCase()}.zip"`
      );
      return res.send(zipBuffer);
    } catch (err) {
      console.error('Agent ZIP error:', err);
      return res.status(500).json({ error: 'Failed to generate Windows Print Agent ZIP package.' });
    }
  });

  // Download complete Multi-Branch Windows Installer Suite (All Branches + Central Admin Launcher)
  app.get('/api/admin/windows-suite-zip', requireAdmin(['owner', 'manager']), async (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const admin = req.admin!;
    const allowedBranches =
      admin.role === 'owner' || admin.branchIds.includes('*')
        ? db.branches.filter((b) => b.isActive)
        : db.branches.filter((b) => b.isActive && admin.branchIds.includes(b.id));

    if (allowedBranches.length === 0) {
      return res.status(404).json({ error: 'No active branches available for download.' });
    }

    try {
      const zipBuffer = await buildMultiBranchWindowsSuiteZip(allowedBranches, getBaseUrl(req));
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="kb-smart-print-windows-2branch-suite.zip"'
      );
      return res.send(zipBuffer);
    } catch (err) {
      console.error('Multi-branch Windows Suite ZIP error:', err);
      return res.status(500).json({ error: 'Failed to generate Multi-Branch Windows Suite ZIP.' });
    }
  });

  // Promotional Banners Management (Shop-only promotions)
  app.post('/api/admin/promotions', requireAdmin(['owner', 'manager']), (req, res) => {
    const db = loadDatabase();
    const title = String(req.body?.title || '').trim().slice(0, 120);
    const subtitle = String(req.body?.subtitle || '').trim().slice(0, 260);
    const mediaType =
      req.body?.mediaType === 'video' || req.body?.mediaType === 'announcement'
        ? req.body.mediaType
        : 'image';
    const mediaUrl = sanitizeUrl(req.body?.mediaUrl || '');
    const discountCode = String(req.body?.discountCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
    const discountPercent = Math.max(0, Math.min(50, Number(req.body?.discountPercent || 0)));
    const ctaLabel = String(req.body?.ctaLabel || 'Apply Offer').trim().slice(0, 40);

    if (!title) return res.status(400).json({ error: 'Promotion title is required.' });

    const promo: PromotionBanner = {
      id: `promo-${crypto.randomUUID().slice(0, 8)}`,
      title,
      subtitle,
      mediaType,
      mediaUrl,
      discountCode,
      discountPercent,
      ctaLabel,
      isActive: true,
      displayOrder: db.promotions.length + 1,
      createdAt: new Date().toISOString(),
    };
    db.promotions.push(promo);
    saveDatabase(db, 'promo_created');
    return res.status(201).json({ promotion: promo });
  });

  app.put('/api/admin/promotions/:promoId', requireAdmin(['owner', 'manager']), (req, res) => {
    const db = loadDatabase();
    const promo = db.promotions.find((p) => p.id === req.params.promoId);
    if (!promo) return res.status(404).json({ error: 'Promotion not found.' });

    if (typeof req.body?.title === 'string') promo.title = req.body.title.trim().slice(0, 120);
    if (typeof req.body?.subtitle === 'string') promo.subtitle = req.body.subtitle.trim().slice(0, 260);
    if (req.body?.mediaType === 'image' || req.body?.mediaType === 'video' || req.body?.mediaType === 'announcement') {
      promo.mediaType = req.body.mediaType;
    }
    if (typeof req.body?.mediaUrl === 'string') promo.mediaUrl = sanitizeUrl(req.body.mediaUrl);
    if (typeof req.body?.discountCode === 'string') {
      promo.discountCode = req.body.discountCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
    }
    if (typeof req.body?.discountPercent === 'number') {
      promo.discountPercent = Math.max(0, Math.min(50, req.body.discountPercent));
    }
    if (typeof req.body?.ctaLabel === 'string') promo.ctaLabel = req.body.ctaLabel.trim().slice(0, 40);
    if (typeof req.body?.isActive === 'boolean') promo.isActive = req.body.isActive;

    saveDatabase(db, 'promo_updated');
    return res.json({ promotion: promo });
  });

  app.delete('/api/admin/promotions/:promoId', requireAdmin(['owner', 'manager']), (req, res) => {
    const db = loadDatabase();
    db.promotions = db.promotions.filter((p) => p.id !== req.params.promoId);
    saveDatabase(db, 'promo_deleted');
    return res.json({ ok: true });
  });

  // Staff Permissions Management (Owner only)
  app.post('/api/admin/staff', requireAdmin(['owner']), (req, res) => {
    const db = loadDatabase();
    const username = String(req.body?.username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const fullName = String(req.body?.fullName || '').trim().slice(0, 80);
    const password = String(req.body?.password || '');
    const role: StaffRole =
      req.body?.role === 'owner' || req.body?.role === 'manager' ? req.body.role : 'operator';
    const branchIds =
      role === 'owner'
        ? ['*']
        : Array.isArray(req.body?.branchIds) && req.body.branchIds.length > 0
          ? req.body.branchIds.map(String)
          : [db.branches[0]?.id || '*'];

    if (username.length < 3 || fullName.length < 2 || password.length < 8) {
      return res.status(400).json({ error: 'Username (3+ chars), full name, and password (8+ chars) required.' });
    }
    if (db.staff.some((s) => s.username === username)) {
      return res.status(409).json({ error: `Username "${username}" already exists.` });
    }

    const member = {
      id: crypto.randomUUID(),
      username,
      fullName,
      role,
      branchIds,
      isActive: true,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    };
    db.staff.push(member);
    saveDatabase(db, 'staff_added');
    return res.status(201).json({ staff: toPublicStaff(member) });
  });

  app.put('/api/admin/staff/:staffId', requireAdmin(['owner']), (req, res) => {
    const db = loadDatabase();
    const member = db.staff.find((s) => s.id === req.params.staffId);
    if (!member) return res.status(404).json({ error: 'Staff account not found.' });

    if (typeof req.body?.isActive === 'boolean') member.isActive = req.body.isActive;
    if (req.body?.role === 'owner' || req.body?.role === 'manager' || req.body?.role === 'operator') {
      member.role = req.body.role;
    }
    if (Array.isArray(req.body?.branchIds)) {
      member.branchIds = member.role === 'owner' ? ['*'] : req.body.branchIds.map(String);
    }
    if (typeof req.body?.password === 'string' && req.body.password.length >= 8) {
      member.passwordHash = hashPassword(req.body.password);
    }

    saveDatabase(db, 'staff_updated');
    return res.json({ staff: toPublicStaff(member) });
  });

  // Backups, Restore & File Retention
  app.post('/api/admin/backups/create', requireAdmin(['owner']), (req, res) => {
    const reason = String(req.body?.reason || 'manual_owner_backup');
    const meta = createBackupSnapshot(reason);
    return res.status(201).json({ backup: meta, backups: listBackupSnapshots() });
  });

  app.get('/api/admin/backups/download', requireAdmin(['owner']), (_req, res) => {
    const db = loadDatabase();
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="kb-smart-print-backup-${stamp}.json"`);
    return res.send(JSON.stringify(db, null, 2));
  });

  app.post('/api/admin/backups/restore', requireAdmin(['owner']), (req, res) => {
    try {
      if (req.body?.fileName) {
        restoreBackupSnapshot(String(req.body.fileName));
      } else if (req.body?.snapshotJson) {
        restoreFromJsonObject(req.body.snapshotJson);
      } else {
        return res.status(400).json({ error: 'Specify a backup fileName or snapshotJson to restore.' });
      }
      return res.json({ ok: true, backups: listBackupSnapshots() });
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/admin/files/cleanup', requireAdmin(['owner', 'manager']), (_req, res) => {
    const result = cleanupExpiredUploadedFiles();
    return res.json(result);
  });

  // Always return JSON for unmatched /api/* routes (never fall through to HTML SPA index)
  app.use('/api', (_req, res) => {
    return res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Return clean JSON on malformed JSON request bodies or unhandled Express/Multer errors
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!err) return next();
    const errorObj = err as { status?: number; type?: string; message?: string };
    const status = typeof errorObj.status === 'number' && errorObj.status >= 400 ? errorObj.status : 400;
    if (req.path.startsWith('/api')) {
      const msg =
        errorObj.type === 'entity.parse.failed'
          ? 'Invalid JSON request payload.'
          : errorObj.message || 'Server request error.';
      return res.status(status).json({ error: msg });
    }
    return next(err);
  });

  // =========================================================================
  // VITE MIDDLEWARE (DEV) OR STATIC DIST (PROD)
  // =========================================================================

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`KB Smart Print Server listening on http://0.0.0.0:${PORT}`);
  });
}

function sanitizeOrderForCustomer(order: PrintOrder) {
  return {
    ...order,
    activeClaimToken: null,
    documents: order.documents.map((d) => ({
      ...d,
      storedFileName: null, // Never expose server filesystem names to customer clients
    })),
  };
}

function releaseOrderAfterVerifiedPayment(
  db: ReturnType<typeof loadDatabase>,
  order: PrintOrder,
  bankUtr: string,
  verifiedBy: string,
  method: 'webhook_hmac' | 'admin_bank_reconciliation'
) {
  refreshDynamicFlags(db);
  const branch = db.branches.find((b) => b.id === order.branchId);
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

startServer();
