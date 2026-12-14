-- KB Smart Print – Cloudflare D1 (SQLite) Database Schema
-- Apply locally:  wrangler d1 migrations apply kb-smart-print-db --local
-- Apply remote:   wrangler d1 migrations apply kb-smart-print-db --remote

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  agent_key TEXT NOT NULL,
  agent_status TEXT NOT NULL DEFAULT 'offline',
  agent_last_heartbeat_at TEXT,
  agent_version TEXT,
  agent_hostname TEXT,
  printers_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS promotions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  media_type TEXT NOT NULL DEFAULT 'image',
  media_url TEXT NOT NULL DEFAULT '',
  discount_code TEXT NOT NULL DEFAULT '',
  discount_percent REAL NOT NULL DEFAULT 0,
  cta_label TEXT NOT NULL DEFAULT 'Apply Offer',
  is_active INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL,
  branch_ids_json TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  branch_name TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  customer_email TEXT NOT NULL DEFAULT '',
  payment_status TEXT NOT NULL,
  print_status TEXT NOT NULL,
  total_amount REAL NOT NULL,
  active_claim_token TEXT,
  claimed_at TEXT,
  print_attempts INTEGER NOT NULL DEFAULT 0,
  max_print_attempts INTEGER NOT NULL DEFAULT 3,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  order_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_branch_status
  ON orders (branch_id, payment_status, print_status, created_at);

CREATE INDEX IF NOT EXISTS idx_orders_phone
  ON orders (customer_phone);

-- Persistent 1 GB chunked upload sessions (survives across Worker isolates)
CREATE TABLE IF NOT EXISTS staged_uploads (
  id TEXT PRIMARY KEY,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  expected_size INTEGER NOT NULL,
  received_bytes INTEGER NOT NULL DEFAULT 0,
  drive_upload_url TEXT,
  drive_file_id TEXT,
  ready INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_staged_uploads_created
  ON staged_uploads (created_at);

-- Persistent Web Share Target staging (WhatsApp / Android Share Sheet)
CREATE TABLE IF NOT EXISTS share_bundles (
  share_id TEXT PRIMARY KEY,
  files_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Owner database snapshots stored inside D1
CREATE TABLE IF NOT EXISTS backups (
  id TEXT PRIMARY KEY,
  file_name TEXT NOT NULL UNIQUE,
  reason TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
