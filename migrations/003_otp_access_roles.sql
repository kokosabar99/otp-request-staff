-- Jalankan sebelum deploy versi 2.0. Tidak menghapus akun, OTP, atau riwayat.
BEGIN;
ALTER TABLE staff DROP CONSTRAINT IF EXISTS staff_role_check;
ALTER TABLE whitelist DROP CONSTRAINT IF EXISTS whitelist_role_check;
UPDATE staff SET role='KASIR' WHERE role='STAFF';
UPDATE whitelist SET role='KASIR' WHERE role='STAFF';
ALTER TABLE staff ADD CONSTRAINT staff_role_check CHECK(role IN ('CS LINE','KAPTEN KASIR','CS LC','KASIR'));
ALTER TABLE whitelist ADD CONSTRAINT whitelist_role_check CHECK(role IN ('CS LINE','KAPTEN KASIR','CS LC','KASIR'));
ALTER TABLE categories ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'owner';
ALTER TABLE categories DROP CONSTRAINT IF EXISTS categories_visibility_check;
ALTER TABLE categories ADD CONSTRAINT categories_visibility_check CHECK(visibility IN ('owner','all'));
INSERT INTO categories(id,name,visibility) VALUES(gen_random_uuid(),'ALL STAFF','all') ON CONFLICT(name) DO NOTHING;
UPDATE categories SET visibility='all' WHERE upper(trim(name))='ALL STAFF';
COMMIT;
