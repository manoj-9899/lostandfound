import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import { env } from './env.js';

let dbInstance = null;

export function getDb() {
  if (dbInstance) {
    return dbInstance;
  }

  const dbDir = path.dirname(env.dbPath);
  fs.mkdirSync(dbDir, { recursive: true });
  fs.mkdirSync(env.uploadsDir, { recursive: true });
  fs.mkdirSync(env.privateUploadsDir, { recursive: true });

  const db = new Database(env.dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  dbInstance = db;
  return dbInstance;
}

export function initializeDatabase() {
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      campus_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
      department TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('student', 'faculty', 'admin')),
      wallet_address TEXT UNIQUE COLLATE NOCASE,
      wallet_verified INTEGER NOT NULL DEFAULT 0 CHECK (wallet_verified IN (0, 1)),
      wallet_verified_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS wallet_nonces (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      wallet_address TEXT NOT NULL COLLATE NOCASE,
      nonce TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0 CHECK (used IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS revoked_tokens (
      jti TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      revoked_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_code TEXT NOT NULL UNIQUE,
      reporter_id INTEGER NOT NULL,
      report_type TEXT NOT NULL CHECK (report_type IN ('LOST', 'FOUND')),
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      location TEXT NOT NULL,
      date_occurred TEXT NOT NULL,
      image_path TEXT DEFAULT '',
      image_sha256 TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (
        status IN (
          'PENDING_REVIEW',
          'REJECTED_REPORT',
          'ACTIVE',
          'CLAIM_UNDER_REVIEW',
          'CLAIM_APPROVED',
          'HANDED_OVER',
          'CLOSED'
        )
      ),
      admin_notes TEXT DEFAULT '',
      record_hash TEXT NOT NULL,
      blockchain_tx_hash TEXT DEFAULT '',
      on_chain_registered INTEGER NOT NULL DEFAULT 0 CHECK (on_chain_registered IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      claimant_id INTEGER NOT NULL,
      proof_description TEXT NOT NULL,
      proof_image_path TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
        status IN ('PENDING', 'APPROVED', 'REJECTED')
      ),
      reviewed_by INTEGER,
      admin_notes TEXT DEFAULT '',
      decision_salt TEXT DEFAULT '',
      decision_hash TEXT DEFAULT '',
      blockchain_tx_hash TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at TEXT,
      FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE,
      FOREIGN KEY (claimant_id) REFERENCES users(id) ON DELETE RESTRICT,
      FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS handovers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL UNIQUE,
      claim_id INTEGER NOT NULL UNIQUE,
      verified_by_admin_id INTEGER NOT NULL,
      recipient_id INTEGER NOT NULL,
      handover_notes TEXT DEFAULT '',
      handover_salt TEXT DEFAULT '',
      handover_hash TEXT DEFAULT '',
      blockchain_tx_hash TEXT DEFAULT '',
      handed_over_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE RESTRICT,
      FOREIGN KEY (claim_id) REFERENCES claims(id) ON DELETE RESTRICT,
      FOREIGN KEY (verified_by_admin_id) REFERENCES users(id) ON DELETE RESTRICT,
      FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS blockchain_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_code TEXT NOT NULL,
      action TEXT NOT NULL CHECK (
        action IN ('REGISTER', 'CLAIM_APPROVED', 'CLAIM_REJECTED', 'HANDED_OVER', 'CLOSED')
      ),
      payload_hash TEXT NOT NULL,
      tx_hash TEXT UNIQUE,
      block_number INTEGER,
      admin_user_id INTEGER NOT NULL,
      actor_wallet TEXT NOT NULL,
      verified_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (item_code) REFERENCES items(item_code) ON DELETE CASCADE,
      FOREIGN KEY (admin_user_id) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      item_code TEXT DEFAULT '',
      type TEXT NOT NULL CHECK (
        type IN ('REPORT_STATUS', 'CLAIM_SUBMITTED', 'CLAIM_DECISION', 'HANDOVER_CONFIRMED')
      ),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS blockchain_intents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_code TEXT NOT NULL,
      claim_id INTEGER,
      action TEXT NOT NULL CHECK (
        action IN ('REGISTER', 'CLAIM_APPROVED', 'CLAIM_REJECTED', 'HANDED_OVER', 'CLOSED')
      ),
      payload_hash TEXT NOT NULL,
      salt TEXT DEFAULT '',
      metadata_json TEXT DEFAULT '{}',
      admin_user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (item_code) REFERENCES items(item_code) ON DELETE CASCADE,
      FOREIGN KEY (admin_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);
    CREATE INDEX IF NOT EXISTS idx_items_type_category ON items(report_type, category);
    CREATE INDEX IF NOT EXISTS idx_items_reporter ON items(reporter_id);
    CREATE INDEX IF NOT EXISTS idx_claims_item ON claims(item_id);
    CREATE INDEX IF NOT EXISTS idx_claims_claimant ON claims(claimant_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_claims_one_approved_per_item
      ON claims(item_id) WHERE status = 'APPROVED';
    CREATE INDEX IF NOT EXISTS idx_notifications_user_read
      ON notifications(user_id, is_read, created_at);
    CREATE INDEX IF NOT EXISTS idx_blockchain_intents_lookup
      ON blockchain_intents(item_code, action, admin_user_id);
    CREATE INDEX IF NOT EXISTS idx_revoked_tokens_exp ON revoked_tokens(expires_at);
  `);

  // Safe migration for existing Phase 2 databases that lack items.admin_notes
  const itemColumns = db.prepare('PRAGMA table_info(items)').all();
  if (!itemColumns.some((col) => col.name === 'admin_notes')) {
    db.exec("ALTER TABLE items ADD COLUMN admin_notes TEXT DEFAULT ''");
  }

  // Optional env-configured administrator bootstrap (never uses hardcoded defaults)
  if (env.adminBootstrap.email && env.adminBootstrap.password) {
    const existingAdmin = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(env.adminBootstrap.email);

    if (!existingAdmin) {
      const passwordHash = bcrypt.hashSync(env.adminBootstrap.password, 12);
      db.prepare(
        `INSERT INTO users (full_name, email, campus_id, department, password_hash, role)
         VALUES (?, ?, ?, ?, ?, 'admin')`
      ).run(
        env.adminBootstrap.fullName,
        env.adminBootstrap.email,
        env.adminBootstrap.campusId,
        'Campus Security & Student Affairs',
        passwordHash
      );
    }
  }

  return db;
}

export function closeDatabase() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
