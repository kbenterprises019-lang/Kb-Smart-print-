import type { StaffRole } from '../src/shared/types.ts';

/**
 * Minimal Cloudflare D1 / Assets TypeScript interfaces so `worker/` typechecks
 * cleanly under `tsc --noEmit` without requiring `@cloudflare/workers-types`
 * to conflict with browser DOM types in `src/`.
 */
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<T[]>;
  exec(query: string): Promise<unknown>;
}

export interface AssetsFetcher {
  fetch(request: Request | string): Promise<Response>;
}

export interface WorkerEnv {
  DB: D1Database;
  ASSETS?: AssetsFetcher;
  APP_URL?: string;
  ALLOWED_ORIGINS?: string;
  SESSION_SECRET?: string;
  ADMIN_PASSCODE?: string;
  PAYMENT_WEBHOOK_SECRET?: string;
  GPAY_NOTIFICATION_SECRET?: string;
  GPAY_NOTIFICATION_PACKAGE?: string;
  UPI_PROVIDER_API_KEY?: string;
  PRINT_AGENT_MASTER_KEY?: string;
  KB_LIVE_PRINTING?: string;
  KB_LIVE_BRANCH_IDS?: string;
  // Google Drive backend storage (Service Account OR OAuth2 Refresh Token)
  GOOGLE_SERVICE_ACCOUNT_EMAIL?: string;
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?: string;
  GOOGLE_DRIVE_CLIENT_ID?: string;
  GOOGLE_DRIVE_CLIENT_SECRET?: string;
  GOOGLE_DRIVE_REFRESH_TOKEN?: string;
  GOOGLE_DRIVE_FOLDER_ID?: string;
}

export interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
}

export interface SessionPayload {
  staffId: string;
  username: string;
  fullName: string;
  role: StaffRole;
  branchIds: string[];
  exp: number;
}

export interface StagedUploadRow {
  id: string;
  original_name: string;
  mime_type: string;
  expected_size: number;
  received_bytes: number;
  drive_upload_url: string | null;
  drive_file_id: string | null;
  ready: number;
  created_at: number;
}
