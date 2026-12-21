DO $$
DECLARE
 master_id uuid;
BEGIN
 SELECT id INTO STRICT master_id
 FROM staff
 WHERE upper(btrim(name)) = 'FAISAL SABARYANTO'
   AND role = 'KAPTEN KASIR' AND active;

 UPDATE app_setup
 SET menu_visibility = jsonb_set(menu_visibility, '{_masterAdminId}', to_jsonb(master_id))
 WHERE singleton;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Pengaturan awal OTP Staff belum tersedia';
 END IF;
END $$;
