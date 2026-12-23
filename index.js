const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');
const { Pool } = require('pg');

const DATA_DIR = path.join(__dirname, '..', 'data');
const SQLITE_PATH = path.join(DATA_DIR, 'youngadmk.sqlite');

let mode = 'sqlite';
let pgPool = null;
let sqliteDb = null;

function persistSqlite() {
  if (mode !== 'sqlite' || !sqliteDb) return;
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const data = sqliteDb.export();
  fs.writeFileSync(SQLITE_PATH, Buffer.from(data));
}

// Convert $1, $2 ... placeholders to ? for sql.js when running in sqlite mode
function toSqliteQuery(sql, params = []) {
  const ordered = [];
  const converted = sql.replace(/\$(\d+)/g, (_, idx) => {
    ordered.push(params[Number(idx) - 1]);
    return '?';
  });
  return { sql: converted, params: ordered.length ? ordered : params };
}

async function initDatabase() {
  if (process.env.DATABASE_URL) {
    mode = 'postgres';
    pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.PGSSL === 'false' ? false : { rejectUnauthorized: false }
    });
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.postgres.sql'), 'utf8');
    await pgPool.query(schemaSql);
    return;
  }

  mode = 'sqlite';
  const SQL = await initSqlJs();
  if (fs.existsSync(SQLITE_PATH)) {
    const fileBuf = fs.readFileSync(SQLITE_PATH);
    sqliteDb = new SQL.Database(fileBuf);
  } else {
    sqliteDb = new SQL.Database();
  }

  sqliteDb.run(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS districts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name_en TEXT NOT NULL UNIQUE,
      name_ta TEXT NOT NULL,
      code TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS taluks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      district_id INTEGER NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
      name_en TEXT NOT NULL,
      name_ta TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(district_id, name_en)
    );
    CREATE TABLE IF NOT EXISTS constituencies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      district_id INTEGER NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
      name_en TEXT NOT NULL,
      name_ta TEXT NOT NULL,
      ac_number INTEGER,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(district_id, name_en)
    );
    CREATE TABLE IF NOT EXISTS wards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      district_id INTEGER NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
      taluk_id INTEGER REFERENCES taluks(id) ON DELETE SET NULL,
      constituency_id INTEGER REFERENCES constituencies(id) ON DELETE SET NULL,
      ward_number TEXT NOT NULL,
      town_village TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS id_sequences (
      seq_year INTEGER PRIMARY KEY,
      last_val INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      membership_id TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      date_of_birth TEXT NOT NULL,
      age INTEGER NOT NULL,
      gender TEXT NOT NULL,
      guardian_name TEXT NOT NULL,
      mobile_number TEXT UNIQUE,
      whatsapp_number TEXT NOT NULL,
      email TEXT,
      photo_path TEXT,
      state TEXT NOT NULL DEFAULT 'Tamil Nadu',
      district_id INTEGER REFERENCES districts(id) ON DELETE SET NULL,
      district_name TEXT NOT NULL,
      taluk_id INTEGER REFERENCES taluks(id) ON DELETE SET NULL,
      taluk_name TEXT NOT NULL,
      constituency_id INTEGER REFERENCES constituencies(id) ON DELETE SET NULL,
      constituency_name TEXT NOT NULL,
      town_village TEXT NOT NULL,
      ward_number TEXT NOT NULL,
      full_address TEXT NOT NULL,
      pin_code TEXT NOT NULL,
      occupation TEXT NOT NULL,
      education TEXT,
      status TEXT NOT NULL DEFAULT 'Registered',
      card_type TEXT NOT NULL DEFAULT 'Registration-Issued',
      otp_verified INTEGER NOT NULL DEFAULT 0,
      consent_accepted INTEGER NOT NULL DEFAULT 1,
      registration_date TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'super_admin',
      password_hash TEXT NOT NULL,
      reset_token TEXT,
      reset_expires TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS otp_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mobile_number TEXT NOT NULL,
      otp_code TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS eligibility_rules (
      id INTEGER PRIMARY KEY DEFAULT 1,
      min_age INTEGER NOT NULL DEFAULT 18,
      max_age INTEGER NOT NULL DEFAULT 40,
      require_otp INTEGER NOT NULL DEFAULT 1,
      allow_states TEXT NOT NULL DEFAULT 'Tamil Nadu,Puducherry',
      default_status TEXT NOT NULL DEFAULT 'Registered',
      card_issuance_label TEXT NOT NULL DEFAULT 'Registration-Issued Digital Card',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS admin_activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER REFERENCES admins(id) ON DELETE SET NULL,
      admin_username TEXT,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id TEXT,
      details TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  persistSqlite();
}

async function query(sql, params = []) {
  if (mode === 'postgres') {
    const res = await pgPool.query(sql, params);
    return res.rows;
  }

  const q = toSqliteQuery(sql, params);
  const stmt = sqliteDb.prepare(q.sql);
  stmt.bind(q.params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  if (/^\s*(INSERT|UPDATE|DELETE|CREATE|DROP|ALTER)/i.test(q.sql)) {
    persistSqlite();
  }
  return rows;
}

async function run(sql, params = []) {
  if (mode === 'postgres') {
    const res = await pgPool.query(sql, params);
    return { rowCount: res.rowCount, rows: res.rows };
  }

  const q = toSqliteQuery(sql, params);
  sqliteDb.run(q.sql, q.params);
  const lastIdRes = sqliteDb.exec('SELECT last_insert_rowid() AS id');
  const lastInsertId = lastIdRes[0]?.values?.[0]?.[0] || null;
  persistSqlite();
  return { lastInsertId, rows: [] };
}

async function getOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

// Collision-safe atomic Membership ID generator: YA-2026-000001
async function generateNextMembershipId(year = new Date().getFullYear()) {
  if (mode === 'postgres') {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'INSERT INTO id_sequences (seq_year, last_val) VALUES ($1, 0) ON CONFLICT (seq_year) DO NOTHING',
        [year]
      );
      const res = await client.query(
        'UPDATE id_sequences SET last_val = last_val + 1 WHERE seq_year = $1 RETURNING last_val',
        [year]
      );
      await client.query('COMMIT');
      const num = String(res.rows[0].last_val).padStart(6, '0');
      return `YA-${year}-${num}`;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  sqliteDb.run('BEGIN TRANSACTION');
  try {
    sqliteDb.run('INSERT OR IGNORE INTO id_sequences (seq_year, last_val) VALUES (?, 0)', [year]);
    sqliteDb.run('UPDATE id_sequences SET last_val = last_val + 1 WHERE seq_year = ?', [year]);
    const res = sqliteDb.exec('SELECT last_val FROM id_sequences WHERE seq_year = ?', [year]);
    sqliteDb.run('COMMIT');
    persistSqlite();
    const val = res[0].values[0][0];
    return `YA-${year}-${String(val).padStart(6, '0')}`;
  } catch (err) {
    sqliteDb.run('ROLLBACK');
    throw err;
  }
}

module.exports = {
  initDatabase,
  query,
  run,
  getOne,
  generateNextMembershipId,
  getMode: () => mode
};
