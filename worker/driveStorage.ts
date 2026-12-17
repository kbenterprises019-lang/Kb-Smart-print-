import { base64UrlEncode } from './crypto.ts';
import type { WorkerEnv } from './types.ts';

const encoder = new TextEncoder();

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3/files';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive';

// Strict allowlist for Google Drive resumable upload session URLs (prevents SSRF)
const ALLOWED_UPLOAD_URL_PREFIX = 'https://www.googleapis.com/upload/drive/v3/';
const VALID_DRIVE_FILE_ID = /^[a-zA-Z0-9_-]{5,120}$/;

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
  cacheKey: string;
}

let cachedDriveToken: CachedToken | null = null;

export function isDriveStorageConfigured(env: WorkerEnv): boolean {
  const hasServiceAccount = Boolean(
    env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() && env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim()
  );
  const hasOAuthRefresh = Boolean(
    env.GOOGLE_DRIVE_CLIENT_ID?.trim() &&
      env.GOOGLE_DRIVE_CLIENT_SECRET?.trim() &&
      env.GOOGLE_DRIVE_REFRESH_TOKEN?.trim()
  );
  return hasServiceAccount || hasOAuthRefresh;
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const cleaned = pem
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function mintServiceAccountAccessToken(email: string, privateKeyPem: string): Promise<CachedToken> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(encoder.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claimSet = base64UrlEncode(
    encoder.encode(
      JSON.stringify({
        iss: email,
        scope: DRIVE_SCOPE,
        aud: GOOGLE_TOKEN_URL,
        iat: nowSec,
        exp: nowSec + 3600,
      })
    )
  );
  const signingInput = `${header}.${claimSet}`;

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(privateKeyPem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    encoder.encode(signingInput)
  );
  const assertion = `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  const text = (await res.text()).trim();
  let data: { access_token?: string; expires_in?: number; error_description?: string } = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  if (!res.ok || !data.access_token) {
    throw new Error(
      data.error_description || `Google Service Account token exchange failed (HTTP ${res.status}).`
    );
  }
  return {
    accessToken: data.access_token,
    expiresAtMs: Date.now() + Math.max(60, (data.expires_in || 3600) - 60) * 1000,
    cacheKey: `sa:${email}`,
  };
}

async function mintRefreshTokenAccessToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string
): Promise<CachedToken> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  const text = (await res.text()).trim();
  let data: { access_token?: string; expires_in?: number; error_description?: string } = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  if (!res.ok || !data.access_token) {
    throw new Error(
      data.error_description || `Google Drive OAuth token refresh failed (HTTP ${res.status}).`
    );
  }
  return {
    accessToken: data.access_token,
    expiresAtMs: Date.now() + Math.max(60, (data.expires_in || 3600) - 60) * 1000,
    cacheKey: `rt:${clientId}`,
  };
}

export async function getStorageDriveAccessToken(env: WorkerEnv): Promise<string> {
  const saEmail = (env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '').trim();
  const saKey = (env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || '').trim();
  const clientId = (env.GOOGLE_DRIVE_CLIENT_ID || '').trim();
  const clientSecret = (env.GOOGLE_DRIVE_CLIENT_SECRET || '').trim();
  const refreshToken = (env.GOOGLE_DRIVE_REFRESH_TOKEN || '').trim();

  const desiredKey = saEmail && saKey ? `sa:${saEmail}` : `rt:${clientId}`;
  if (
    cachedDriveToken &&
    cachedDriveToken.cacheKey === desiredKey &&
    cachedDriveToken.expiresAtMs > Date.now()
  ) {
    return cachedDriveToken.accessToken;
  }

  if (saEmail && saKey) {
    cachedDriveToken = await mintServiceAccountAccessToken(saEmail, saKey);
    return cachedDriveToken.accessToken;
  }

  if (clientId && clientSecret && refreshToken) {
    cachedDriveToken = await mintRefreshTokenAccessToken(clientId, clientSecret, refreshToken);
    return cachedDriveToken.accessToken;
  }

  throw new Error(
    'Google Drive document storage is not configured on this Worker. Set GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY (or GOOGLE_DRIVE_CLIENT_ID/SECRET/REFRESH_TOKEN) via `wrangler secret put`.'
  );
}

/**
 * Initiates a Google Drive Resumable Upload session capable of streaming up to 1 GB+
 * in 2 MB chunks (exact multiple of 256 KB as required by Google Drive API).
 */
export async function getDriveQuota(env: WorkerEnv): Promise<{ usedBytes: number; limitBytes: number; percent: number; status: 'normal' | 'warning' | 'cleanup' | 'restricted' }> {
  const token = await getStorageDriveAccessToken(env);
  const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=storageQuota', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Unable to check cloud storage capacity.');
  const data = await res.json() as { storageQuota?: { usage?: string; limit?: string } };
  const usedBytes = Number(data.storageQuota?.usage);
  const limitBytes = Number(data.storageQuota?.limit);
  if (!Number.isSafeInteger(usedBytes) || usedBytes < 0 || !Number.isSafeInteger(limitBytes) || limitBytes <= 0) {
    throw new Error('Cloud storage capacity is unavailable.');
  }
  const percent = usedBytes / limitBytes * 100;
  return { usedBytes, limitBytes, percent, status: percent >= 95 ? 'restricted' : percent >= 85 ? 'cleanup' : percent >= 70 ? 'warning' : 'normal' };
}

export async function initiateDriveResumableUpload(
  env: WorkerEnv,
  opts: { fileName: string; mimeType: string; totalSize: number }
): Promise<string> {
  const accessToken = await getStorageDriveAccessToken(env);
  const quota = await getDriveQuota(env);
  if (!Number.isSafeInteger(opts.totalSize) || opts.totalSize <= 0 ||
      quota.usedBytes + opts.totalSize > Math.floor(quota.limitBytes * 0.95)) {
    throw new Error('Cloud storage is temporarily full. Please try again later or contact the shop.');
  }
  const folderId = (env.GOOGLE_DRIVE_FOLDER_ID || '').trim();

  const metadata: Record<string, unknown> = {
    name: opts.fileName,
    mimeType: opts.mimeType || 'application/octet-stream',
  };
  if (folderId && VALID_DRIVE_FILE_ID.test(folderId)) {
    metadata.parents = [folderId];
  }

  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}?uploadType=resumable&supportsAllDrives=true&fields=id,name,size,mimeType`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': opts.mimeType || 'application/octet-stream',
        'X-Upload-Content-Length': String(opts.totalSize),
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!res.ok) {
    const errText = (await res.text()).slice(0, 240);
    throw new Error(`Could not initiate Google Drive resumable upload (HTTP ${res.status}): ${errText}`);
  }

  const uploadUrl = res.headers.get('Location') || '';
  if (!uploadUrl.startsWith(ALLOWED_UPLOAD_URL_PREFIX)) {
    throw new Error('Google Drive returned an invalid resumable upload URL.');
  }
  return uploadUrl;
}

/**
 * Uploads a single chunk to an active Google Drive resumable upload session.
 * Returns `{ complete: true, driveFileId }` when the final byte is acknowledged,
 * or `{ complete: false, nextOffset }` when Google responds with HTTP 308.
 */
export async function uploadDriveResumableChunk(
  uploadUrl: string,
  chunk: Uint8Array,
  startOffset: number,
  totalSize: number,
  mimeType: string
): Promise<{ complete: boolean; driveFileId?: string; nextOffset: number }> {
  if (!uploadUrl.startsWith(ALLOWED_UPLOAD_URL_PREFIX)) {
    throw new Error('Invalid Google Drive upload session URL.');
  }
  const endOffset = startOffset + chunk.byteLength - 1;
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': mimeType || 'application/octet-stream',
      'Content-Range': `bytes ${startOffset}-${endOffset}/${totalSize}`,
    },
    body: chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) as ArrayBuffer,
  });

  if (res.status === 308) {
    const rangeHeader = res.headers.get('Range');
    let nextOffset = endOffset + 1;
    if (rangeHeader) {
      const m = rangeHeader.match(/bytes=0-(\d+)/);
      if (m) {
        nextOffset = Number(m[1]) + 1;
      }
    }
    return { complete: false, nextOffset };
  }

  if (res.ok) {
    const raw = (await res.text()).trim();
    let parsed: { id?: string } = {};
    try {
      parsed = raw ? JSON.parse(raw) : {};
    } catch {
      parsed = {};
    }
    if (!parsed.id || !VALID_DRIVE_FILE_ID.test(parsed.id)) {
      throw new Error('Google Drive completed upload without returning a valid file ID.');
    }
    return { complete: true, driveFileId: parsed.id, nextOffset: totalSize };
  }

  const errBody = (await res.text()).slice(0, 240);
  throw new Error(`Google Drive chunk upload failed (HTTP ${res.status}): ${errBody}`);
}

/**
 * Uploads a single small file directly to Google Drive via a 1-step resumable PUT.
 */
export async function uploadSmallFileToDrive(
  env: WorkerEnv,
  opts: { fileName: string; mimeType: string; bytes: Uint8Array }
): Promise<{ driveFileId: string }> {
  const uploadUrl = await initiateDriveResumableUpload(env, {
    fileName: opts.fileName,
    mimeType: opts.mimeType,
    totalSize: opts.bytes.byteLength,
  });
  const result = await uploadDriveResumableChunk(
    uploadUrl,
    opts.bytes,
    0,
    opts.bytes.byteLength,
    opts.mimeType
  );
  if (!result.complete || !result.driveFileId) {
    throw new Error('Google Drive did not finalize small file upload.');
  }
  return { driveFileId: result.driveFileId };
}

/**
 * Streams a file directly from a customer's Google Drive into the shop's Google Drive
 * in bounded 2 MB chunks (keeps Worker memory tiny even for files up to 1 GB).
 */
export async function streamCustomerDriveToShopDrive(
  env: WorkerEnv,
  opts: {
    customerAuthHeader: string;
    sourceFileId: string;
    finalName: string;
    sourceMime: string;
    isGoogleWorkspaceDoc: boolean;
    maxBytes: number;
  }
): Promise<{ driveFileId: string; sizeBytes: number; resolvedMime: string }> {
  if (!VALID_DRIVE_FILE_ID.test(opts.sourceFileId)) {
    throw new Error('Invalid Google Drive fileId.');
  }

  const downloadUrl = opts.isGoogleWorkspaceDoc
    ? `${DRIVE_API_BASE}/${encodeURIComponent(opts.sourceFileId)}/export?mimeType=application/pdf`
    : `${DRIVE_API_BASE}/${encodeURIComponent(opts.sourceFileId)}?alt=media&supportsAllDrives=true`;

  const resolvedMime = opts.isGoogleWorkspaceDoc
    ? 'application/pdf'
    : opts.sourceMime || 'application/octet-stream';

  // Fetch file metadata first when not a workspace export so we know exact totalSize for resumable PUT
  let knownTotalSize = 0;
  if (!opts.isGoogleWorkspaceDoc) {
    const metaRes = await fetch(
      `${DRIVE_API_BASE}/${encodeURIComponent(opts.sourceFileId)}?fields=size&supportsAllDrives=true`,
      { headers: { Authorization: opts.customerAuthHeader } }
    );
    if (metaRes.ok) {
      const metaText = (await metaRes.text()).trim();
      try {
        const meta = metaText ? (JSON.parse(metaText) as { size?: string }) : {};
        knownTotalSize = Number(meta.size || 0);
      } catch {
        knownTotalSize = 0;
      }
    }
  }

  if (knownTotalSize > opts.maxBytes) {
    throw new Error('Google Drive file exceeds the 1 GB limit.');
  }

  const driveRes = await fetch(downloadUrl, {
    headers: { Authorization: opts.customerAuthHeader },
  });
  if (!driveRes.ok || !driveRes.body) {
    throw new Error(`Google Drive download failed (HTTP ${driveRes.status}).`);
  }

  const contentLength = Number(driveRes.headers.get('content-length') || knownTotalSize || 0);
  if (contentLength > opts.maxBytes) {
    throw new Error('Google Drive file exceeds the 1 GB limit.');
  }

  // If total size is known (>0), stream in 2 MB chunks directly into shop Drive resumable upload!
  if (contentLength > 0) {
    const uploadUrl = await initiateDriveResumableUpload(env, {
      fileName: opts.finalName,
      mimeType: resolvedMime,
      totalSize: contentLength,
    });

    const CHUNK_TARGET = 2 * 1024 * 1024; // 2 MB (8 * 256 KB)
    const reader = driveRes.body.getReader();
    const pending: Uint8Array[] = [];
    let pendingBytes = 0;
    let uploadedOffset = 0;
    let finalDriveId: string | undefined;

    const flushBuffer = async (exactLength: number) => {
      const merged = new Uint8Array(exactLength);
      let pos = 0;
      while (pos < exactLength && pending.length > 0) {
        const head = pending[0];
        const needed = exactLength - pos;
        if (head.byteLength <= needed) {
          merged.set(head, pos);
          pos += head.byteLength;
          pending.shift();
        } else {
          merged.set(head.subarray(0, needed), pos);
          pending[0] = head.subarray(needed);
          pos += needed;
        }
      }
      pendingBytes -= exactLength;
      const chunkResult = await uploadDriveResumableChunk(
        uploadUrl,
        merged,
        uploadedOffset,
        contentLength,
        resolvedMime
      );
      uploadedOffset += exactLength;
      if (chunkResult.complete && chunkResult.driveFileId) {
        finalDriveId = chunkResult.driveFileId;
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      if (uploadedOffset + pendingBytes + value.byteLength > opts.maxBytes) {
        throw new Error('Google Drive file exceeds the 1 GB limit.');
      }
      pending.push(value);
      pendingBytes += value.byteLength;
      while (pendingBytes >= CHUNK_TARGET) {
        await flushBuffer(CHUNK_TARGET);
      }
    }

    if (pendingBytes > 0) {
      await flushBuffer(pendingBytes);
    }

    if (!finalDriveId) {
      throw new Error('Shop Google Drive storage did not finalize streamed file.');
    }

    return {
      driveFileId: finalDriveId,
      sizeBytes: uploadedOffset,
      resolvedMime,
    };
  }

  // Fallback for Workspace exports (Docs/Sheets/Slides exported as PDF without Content-Length)
  const arrayBuf = await driveRes.arrayBuffer();
  const bytes = new Uint8Array(arrayBuf);
  if (bytes.byteLength === 0) {
    throw new Error('Downloaded Google Drive file was empty.');
  }
  if (bytes.byteLength > opts.maxBytes) {
    throw new Error('Google Drive file exceeds the 1 GB limit.');
  }
  const uploaded = await uploadSmallFileToDrive(env, {
    fileName: opts.finalName,
    mimeType: resolvedMime,
    bytes,
  });
  return {
    driveFileId: uploaded.driveFileId,
    sizeBytes: bytes.byteLength,
    resolvedMime,
  };
}

/**
 * Streams a stored document from Google Drive back to an authenticated Windows Print Agent.
 */
export async function downloadFileFromDrive(
  env: WorkerEnv,
  driveFileId: string
): Promise<Response> {
  if (!VALID_DRIVE_FILE_ID.test(driveFileId)) {
    throw new Error('Invalid stored Google Drive file ID.');
  }
  const accessToken = await getStorageDriveAccessToken(env);
  const res = await fetch(
    `${DRIVE_API_BASE}/${encodeURIComponent(driveFileId)}?alt=media&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Could not retrieve stored file from Google Drive (HTTP ${res.status}).`);
  }
  return res;
}

/**
 * Deletes an expired or abandoned file from Google Drive during retention cleanup.
 */
export async function deleteFileFromDrive(env: WorkerEnv, driveFileId: string): Promise<boolean> {
  if (!VALID_DRIVE_FILE_ID.test(driveFileId)) return false;
  try {
    const accessToken = await getStorageDriveAccessToken(env);
    const res = await fetch(
      `${DRIVE_API_BASE}/${encodeURIComponent(driveFileId)}?supportsAllDrives=true`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}
