import type { SessionPayload, WorkerEnv } from './types.ts';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100_000;

// In-memory fallback secret if SESSION_SECRET is unset in dev/preview (never hardcoded)
let ephemeralFallbackSecret: string | null = null;

export function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function generateAgentKey(): string {
  return `kb_agent_${randomHex(20)}`;
}

export function getEffectiveSessionSecret(env: WorkerEnv): string {
  const configured = (env.SESSION_SECRET || '').trim();
  if (configured.length >= 16) {
    return configured;
  }
  if (!ephemeralFallbackSecret) {
    ephemeralFallbackSecret = randomHex(32);
  }
  return ephemeralFallbackSecret;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(str: string): Uint8Array {
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function safeCompareSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = encoder.encode(provided);
  const b = encoder.encode(expected);
  return timingSafeEqualBytes(a, b);
}

export async function hashPassword(password: string): Promise<string> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
    },
    keyMaterial,
    256
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToHex(saltBytes)}$${bytesToHex(new Uint8Array(derivedBits))}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') {
    return false;
  }
  const iterations = Number(parts[1]);
  const saltBytes = hexToBytes(parts[2]);
  const expectedBytes = hexToBytes(parts[3]);
  if (!Number.isInteger(iterations) || iterations < 10_000 || !saltBytes || !expectedBytes) {
    return false;
  }
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations,
    },
    keyMaterial,
    expectedBytes.length * 8
  );
  return timingSafeEqualBytes(new Uint8Array(derivedBits), expectedBytes);
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function computeHmacHex(rawBytes: Uint8Array, secret: string): Promise<string> {
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, rawBytes.buffer as ArrayBuffer);
  return bytesToHex(new Uint8Array(sig));
}

export async function signSessionToken(
  payload: Omit<SessionPayload, 'exp'>,
  secret: string
): Promise<string> {
  const full: SessionPayload = {
    ...payload,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = base64UrlEncode(encoder.encode(JSON.stringify(full)));
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(encoded));
  return `${encoded}.${base64UrlEncode(new Uint8Array(sig))}`;
}

export async function verifySessionToken(
  token: string,
  secret: string
): Promise<SessionPayload | null> {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [encoded, sigB64] = parts;
  if (!encoded || !sigB64) return null;

  try {
    const key = await importHmacKey(secret);
    const sigBytes = base64UrlDecode(sigB64);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes.buffer as ArrayBuffer,
      encoder.encode(encoded)
    );
    if (!valid) return null;

    const parsed = JSON.parse(decoder.decode(base64UrlDecode(encoded))) as SessionPayload;
    if (!parsed.exp || parsed.exp < Date.now() || !parsed.staffId || !parsed.role) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function generateOrderId(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const rand = new Uint16Array(1);
  crypto.getRandomValues(rand);
  const suffix = 1000 + (rand[0] % 9000);
  return `KB-${y}${m}${d}-${suffix}`;
}
