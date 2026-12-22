/**
 * Migrasi data dari Neon → Supabase
 * Jalankan: node scripts/migrate-to-supabase.mjs
 */

// ── Konfigurasi ────────────────────────────────────────────────────────────
const NEON_URL = process.env.NEON_URL;
const SUPA_URL = process.env.SUPABASE_URL;
if (!NEON_URL || !SUPA_URL) {
  console.error('Set NEON_URL dan SUPABASE_URL secara lokal; jangan simpan credential dalam source code.');
  process.exit(1);
}
const SCHEMA   = 'otp_dashboard';

// Urutan insert sesuai foreign key dependency
const TABLES = [
  'shifts',
  'staff',
  'whitelist',
  'app_setup',
  'categories',
  'otp_accounts',
  'sessions',
  'login_limits',
  'attendance',
  'otp_requests',
  'audit_log',
  'staff_leaves',
  'pk_categories',
  'pk_notes',
];

// ── Helpers ────────────────────────────────────────────────────────────────
function log(msg)  { process.stdout.write('\n' + msg); }
function ok(msg)   { process.stdout.write(' ✅ ' + msg); }
function warn(msg) { process.stdout.write('\n  ⚠️  ' + msg); }
function fail(msg) { process.stdout.write('\n  ❌ ' + msg); }

function escapeValue(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') return String(val);
  if (val instanceof Date) return `'${val.toISOString()}'`;
  if (typeof val === 'object') return `'${JSON.stringify(val).replace(/'/g, "''")}'`;
  return `'${String(val).replace(/'/g, "''")}'`;
}

function buildInsert(schema, table, rows) {
  if (!rows.length) return null;
  const cols = Object.keys(rows[0]).map(c => `"${c}"`).join(', ');
  const values = rows.map(row =>
    '(' + Object.values(row).map(escapeValue).join(', ') + ')'
  ).join(',\n  ');
  return `INSERT INTO "${schema}"."${table}" (${cols}) VALUES\n  ${values}\nON CONFLICT DO NOTHING;`;
}

// ── Koneksi Neon pakai @neondatabase/serverless ────────────────────────────
async function makeNeonDb(connectionString) {
  const pg = await import('pg');
  const Pool = pg.default?.Pool || pg.Pool;
  const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: true } });
  return {
    query: async (sql, params = []) => {
      const result = await pool.query(sql, params);
      return result.rows;
    },
    end: () => pool.end(),
  };
}

// ── Koneksi Supabase pakai pg (node-postgres, TCP biasa) ───────────────────
async function makeSupaDb(connectionString) {
  const pg = await import('pg');
  const Pool = pg.default?.Pool || pg.Pool;
  const pool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: true },
  });
  return {
    query: async (sql, params = []) => {
      const result = await pool.query(sql, params);
      return result.rows;
    },
    end: () => pool.end(),
  };
}

// ── Main ───────────────────────────────────────────────────────────────────
async function main() {
  log('='.repeat(60));
  log('  MIGRASI DATA: Neon → Supabase');
  log('='.repeat(60));

  // 1. Koneksi ke Neon
  log('\n[1/5] Menghubungkan ke Neon (sumber)...');
  let neon;
  try {
    neon = await makeNeonDb(NEON_URL);
    await neon.query('SELECT 1');
    ok('Terhubung ke Neon');
  } catch (e) {
    fail('Gagal konek ke Neon: ' + e.message);
    process.exit(1);
  }

  // 2. Koneksi ke Supabase
  log('\n[2/5] Menghubungkan ke Supabase (tujuan)...');
  let supa;
  try {
    supa = await makeSupaDb(SUPA_URL);
    await supa.query('SELECT 1');
    ok('Terhubung ke Supabase');
  } catch (e) {
    fail('Gagal konek ke Supabase: ' + e.message);
    process.exit(1);
  }

  // 3. Buat schema di Supabase
  log('\n[3/5] Membuat schema "' + SCHEMA + '" di Supabase...');
  try {
    await supa.query(`CREATE SCHEMA IF NOT EXISTS "${SCHEMA}"`);
    ok('Schema siap');
  } catch (e) {
    fail('Gagal buat schema: ' + e.message);
    process.exit(1);
  }

  // 4. Baca data dari Neon — deteksi schema aktif
  log('\n[4/5] Membaca data dari Neon...');
  let activeSchema = SCHEMA;
  try {
    const rows = await neon.query(
      `SELECT schema_name FROM information_schema.schemata WHERE schema_name = $1`,
      [SCHEMA]
    );
    if (!rows.length) {
      warn(`Schema "${SCHEMA}" tidak ada di Neon → mencoba "public"...`);
      activeSchema = 'public';
    }
  } catch (e) {
    warn('Tidak bisa cek schema: ' + e.message);
  }

  const exported = {};
  for (const table of TABLES) {
    try {
      const rows = await neon.query(`SELECT * FROM "${activeSchema}"."${table}"`);
      exported[table] = rows;
      ok(`${table}: ${rows.length} baris`);
    } catch (e) {
      if (e.message.includes('does not exist')) {
        warn(`${table}: tabel tidak ada di Neon, dilewati`);
      } else {
        warn(`${table}: ${e.message.substring(0, 100)}`);
      }
      exported[table] = [];
    }
  }

  // 5. Buat struktur tabel di Supabase
  log('\n[5/5] Membuat tabel & mengisi data di Supabase...');
  log('\n  → Membuat struktur tabel...');

  const ddl = [
    `CREATE TABLE IF NOT EXISTS "${SCHEMA}".shifts (
      id uuid PRIMARY KEY, name text NOT NULL UNIQUE CHECK(length(name) BETWEEN 1 AND 80),
      start_time time NOT NULL, end_time time NOT NULL,
      tolerance integer NOT NULL DEFAULT 0 CHECK(tolerance BETWEEN 0 AND 180),
      active boolean NOT NULL DEFAULT true
    )`,
    `CREATE TABLE IF NOT EXISTS "${SCHEMA}".staff (
      id uuid PRIMARY KEY, name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
      username text NOT NULL UNIQUE, password_hash text NOT NULL,
      role text NOT NULL CHECK(role IN ('KAPTEN KASIR','CS LINE','CS LC','KASIR')),
      shift_id uuid REFERENCES "${SCHEMA}".shifts(id),
      active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS "${SCHEMA}".whitelist (
      id uuid PRIMARY KEY, name text NOT NULL UNIQUE,
      role text NOT NULL CHECK(role IN ('KAPTEN KASIR','CS LINE','CS LC','KASIR')),
      shift_id uuid REFERENCES "${SCHEMA}".shifts(id),
      registered boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS whitelist_name_lower_idx ON "${SCHEMA}".whitelist(lower(name))`,
    `CREATE TABLE IF NOT EXISTS "${SCHEMA}".app_setup (
      singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
      otp_auto_approve_by uuid,
      menu_visibility jsonb NOT NULL DEFAULT '{}'::jsonb
    )`,
    `CREATE TABLE IF NOT EXISTS "${SCHEMA}".sessions (
      token_hash text PRIMARY KEY,
      staff_id uuid NOT NULL REFERENCES "${SCHEMA}".staff(id) ON DELETE CASCADE,
      expires_at timestamptz NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS sess_expiry_idx ON "${SCHEMA}".sessions(expires_at)`,
    `CREATE TABLE IF NOT EXISTS "${SCHEMA}".login_limits (
      key text PRIMARY KEY, attempts integer NOT NULL DEFAULT 1,
      window_start timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS "${SCHEMA}".attendance (
      id uuid PRIMARY KEY, staff_id uuid NOT NULL REFERENCES "${SCHEMA}".staff(id),
      work_date date NOT NULL, shift_id uuid NOT NULL REFERENCES "${SCHEMA}".shifts(id),
      clock_in timestamptz NOT NULL DEFAULT now(), clock_out timestamptz,
      late_minutes integer NOT NULL DEFAULT 0, UNIQUE(staff_id,work_date)
    )`,
    `CREATE INDEX IF NOT EXISTS att_date_idx ON "${SCHEMA}".attendance(work_date)`,
    `CREATE TABLE IF NOT EXISTS "${SCHEMA}".categories (
      id uuid PRIMARY KEY, name text NOT NULL UNIQUE,
      visibility text NOT NULL DEFAULT 'owner' CHECK(visibility IN ('owner','all','managers')),
      deleted_at timestamptz
    )`,
    `CREATE TABLE IF NOT EXISTS "${SCHEMA}".otp_accounts (
      id uuid PRIMARY KEY, label text NOT NULL, issuer text NOT NULL DEFAULT '',
      owner_id uuid REFERENCES "${SCHEMA}".staff(id),
      category_id uuid NOT NULL REFERENCES "${SCHEMA}".categories(id),
      secret_encrypted text NOT NULL,
      algorithm text NOT NULL DEFAULT 'SHA-1' CHECK(algorithm IN ('SHA-1','SHA-256','SHA-512')),
      digits integer NOT NULL DEFAULT 6 CHECK(digits IN (6,8)),
      period integer NOT NULL DEFAULT 30 CHECK(period BETWEEN 15 AND 120),
      audience text NOT NULL DEFAULT 'owner' CHECK(audience IN ('owner','all','managers')),
      active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
      legacy_staff_name text
    )`,
    `CREATE TABLE IF NOT EXISTS "${SCHEMA}".otp_requests (
      id uuid PRIMARY KEY, staff_id uuid NOT NULL REFERENCES "${SCHEMA}".staff(id),
      account_id uuid NOT NULL REFERENCES "${SCHEMA}".otp_accounts(id),
      status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','expired','cancelled')),
      created_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL DEFAULT now()+interval '5 minutes',
      decided_by uuid REFERENCES "${SCHEMA}".staff(id), decided_at timestamptz,
      requester_hidden_at timestamptz,
      auto_approve_pending boolean NOT NULL DEFAULT false
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS otp_pending_unique ON "${SCHEMA}".otp_requests(staff_id,account_id) WHERE status='pending'`,
    `CREATE TABLE IF NOT EXISTS "${SCHEMA}".audit_log (
      id uuid PRIMARY KEY, staff_id uuid REFERENCES "${SCHEMA}".staff(id),
      action text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS "${SCHEMA}".staff_leaves (
      id uuid PRIMARY KEY, staff_id uuid NOT NULL REFERENCES "${SCHEMA}".staff(id),
      start_date date NOT NULL, end_date date NOT NULL,
      created_by uuid NOT NULL REFERENCES "${SCHEMA}".staff(id),
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
      cancelled_at timestamptz,
      CONSTRAINT leave_dates_ordered CHECK (end_date >= start_date)
    )`,
    `CREATE INDEX IF NOT EXISTS staff_leaves_range_idx ON "${SCHEMA}".staff_leaves(staff_id,start_date,end_date) WHERE cancelled_at IS NULL`,
    `CREATE TABLE IF NOT EXISTS "${SCHEMA}".pk_categories (
      id uuid PRIMARY KEY, name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80)
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS pk_categories_name_unique ON "${SCHEMA}".pk_categories (lower(name))`,
    `CREATE TABLE IF NOT EXISTS "${SCHEMA}".pk_notes (
      id uuid PRIMARY KEY, category_id uuid NOT NULL REFERENCES "${SCHEMA}".pk_categories(id),
      title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
      body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 15000),
      created_by_name text NOT NULL, edited_by_name text,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS pk_notes_category_idx ON "${SCHEMA}".pk_notes (category_id)`,
    // Kolom tambahan yang mungkin ada di Neon tapi tidak di schema awal
    `ALTER TABLE "${SCHEMA}".otp_accounts ADD COLUMN IF NOT EXISTS legacy_staff_name text`,
  ];

  for (const stmt of ddl) {
    try {
      await supa.query(stmt);
    } catch (e) {
      if (!e.message.includes('already exists')) {
        warn('DDL skip: ' + e.message.substring(0, 80));
      }
    }
  }
  ok('Struktur tabel siap');

  // Insert data
  let totalRows = 0;
  for (const table of TABLES) {
    const rows = exported[table];
    if (!rows || !rows.length) {
      log(`  → ${table}: kosong`);
      continue;
    }
    const chunkSize = 50;
    let inserted = 0;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const sql = buildInsert(SCHEMA, table, chunk);
      if (!sql) continue;
      try {
        await supa.query(sql);
        inserted += chunk.length;
      } catch (e) {
        warn(`${table} [${i}~${i + chunkSize}]: ${e.message.substring(0, 120)}`);
      }
    }
    ok(`${table}: ${inserted}/${rows.length} baris`);
    totalRows += inserted;
  }

  await neon.end();
  await supa.end();

  // ── Ringkasan ─────────────────────────────────────────────────────────────
  log('\n' + '='.repeat(60));
  log(`  ✅ SELESAI — ${totalRows} baris berhasil dipindahkan ke Supabase`);
  log('='.repeat(60));
  log('\n📋 LANGKAH SELANJUTNYA:');
  log('\n  1. Buat file .env di root project:');
  log('     DATABASE_URL=<secret Supabase dari environment>');
  log('     DB_SCHEMA=otp_dashboard');
  log('     OTP_ENCRYPTION_KEY=<SAMA PERSIS dengan key di Neon lama>');
  log('     SETUP_TOKEN=<token lama>\n');
  log('  2. npm run dev → test login');
  log('  3. Kalau semua oke → suspend/delete project Neon lama');
  log('  4. ⚠️  GANTI PASSWORD Supabase secepatnya!\n');
}

main().catch(e => {
  fail('Migrasi gagal. Periksa konfigurasi dan koneksi database.');
  // Do not print full connection errors; they may contain credentials.
  process.exit(1);
});
