import {handleStaffPermissions} from './staff-permissions.js';
import {handleBackground,backgroundMetaSQL,publicAuthTheme} from './dashboard-background.js';
import {cleanupScopes,inventoryQuery,scopeDelete} from './data-maintenance.js';
import {schemaClient} from './db-schema.js';
import {buildOtpAuthUri} from '../public/otp-export.js';
import {matchRecoveryAccounts} from '../public/otp-recovery-match.js';
import { validLeaveDates } from '../public/leave-rules.js';
import {createPostgres} from './postgres.js';
import {sha,randomToken,equal,passwordHash,passwordCheck,decode32,encrypt,decrypt,decryptStoredSecret,isLegacySecret,totp,shiftWindow} from './security.js';
const chatNumber = `COALESCE(
      substring(lower(a.label) from '(?:^|[^a-z0-9])agent([0-9]{1,6})-[a-z0-9_-]+@chatgacor[.]com(?:$|[^a-z0-9._-])'),
      substring(lower(a.issuer) from '(?:^|[^a-z0-9])agent([0-9]{1,6})-[a-z0-9_-]+@chatgacor[.]com(?:$|[^a-z0-9._-])')
     )::integer`;
const otpViewed = `EXISTS (
     SELECT 1 FROM audit_log log
     WHERE log.staff_id=r.staff_id AND log.action='otp.viewed:'||r.id::text
    )`;
const liveChatRequest = `(r.status NOT IN ('rejected','cancelled') OR ${otpViewed})`;
const managers=['KAPTEN KASIR','CS LINE'];
const roles=[...managers,'CS LC','KASIR'];
const pkRoles=[...managers,'CS LC'];
const menuIds=['dashboard','otp','shift','whitelist','staff','recap','attendance','permission','permission-management','request','live-chat','data-management','background'];
function fail(message,status=400){throw Object.assign(new Error(message),{status});}
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...headers}});
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(x);
function str(v,max=120){if(typeof v!=='string'||!v.trim()||v.trim().length>max)fail('Lengkapi data dengan benar.');return v.trim();}
function recipient(id){if(id==='__all__')return {owner_id:null,audience:'all'};if(id==='__managers__')return {owner_id:null,audience:'managers'};if(!uuid(id))fail('Pilih tujuan OTP yang valid.');return {owner_id:id,audience:'owner'};}
function pw(v){if(typeof v!=='string'||v.length<1||v.length>128)fail('Password harus 1–128 karakter.');return v;}
function shiftData(b){str(b.name,80);if(!/^\d{2}:\d{2}$/.test(b.start_time)||!/^\d{2}:\d{2}$/.test(b.end_time))fail('Format jam tidak valid.');for(const t of [b.start_time,b.end_time])if(+t.slice(0,2)>23||+t.slice(3)>59)fail('Jam tidak valid.');b.tolerance=0;}
export async function api(request,env,sql){
 const url=new URL(request.url),p=url.pathname,m=request.method;
 if(m!=='GET'&&m!=='HEAD' && request.headers.get('Origin')!==url.origin)fail('Origin ditolak.',403);
 let b={};if(!['GET','HEAD'].includes(m)&&!(p==='/api/background/upload'&&m==='POST')){if(!request.headers.get('Content-Type')?.includes('application/json'))fail('Gunakan JSON.',415);const raw=await request.text();if(raw.length>(p==='/api/accounts/import'||p==='/api/accounts/recover'||p.startsWith('/api/pk')?100000:20000))fail('Data terlalu besar.',413);try{b=JSON.parse(raw);}catch{fail('JSON tidak valid.');}}
 const query=(q,a=[])=>sql.query(q,a);
 const audit=async(user,action)=>query('INSERT INTO audit_log(id,staff_id,action) VALUES($1,$2,$3)',[crypto.randomUUID(),user.id,action]);
 const limit=async key=>{const r=await query(`INSERT INTO login_limits(key) VALUES($1) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN login_limits.window_start<now()-interval '15 minutes' THEN 1 ELSE login_limits.attempts+1 END,window_start=CASE WHEN login_limits.window_start<now()-interval '15 minutes' THEN now() ELSE login_limits.window_start END RETURNING attempts`,[key]);if(r[0].attempts>10)fail('Terlalu banyak percobaan. Coba lagi dalam 15 menit.',429);};
 if(p==='/api/auth-theme'&&m==='GET')return publicAuthTheme(sql);
 if(p==='/api/setup'&&m==='POST'){
  if(!env.SETUP_TOKEN || !await equal(String(b.token||''),env.SETUP_TOKEN))fail('Token pengaturan tidak sesuai.',403);
  const name=str(b.name),username=str(b.username,40).toLowerCase();if(!/^[a-z0-9_.-]{3,40}$/.test(username))fail('Username minimal 3 karakter: huruf, angka, titik, _ atau -.');
  const hash=await passwordHash(pw(b.password));
  const r=await query(`WITH lock AS (INSERT INTO app_setup(singleton) VALUES(true) ON CONFLICT DO NOTHING RETURNING singleton), s AS (INSERT INTO shifts(id,name,start_time,end_time) SELECT $1,'Pagi','07:45','19:45' FROM lock RETURNING id), n AS (INSERT INTO shifts(id,name,start_time,end_time) SELECT $2,'Malam','19:45','07:45' FROM lock), u AS (INSERT INTO staff(id,name,username,password_hash,role,shift_id) SELECT $3,$4,$5,$6,'KAPTEN KASIR',s.id FROM s RETURNING id) SELECT id FROM u`,[crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID(),name,username,hash]);
  if(!r.length)fail('Pengaturan awal sudah selesai.',409);return json({ok:true});
 }
 if(p==='/api/login'&&m==='POST'){
  const username=str(b.username,40).toLowerCase();await limit('login:'+await sha((request.headers.get('CF-Connecting-IP')||'local')+':'+username));
  const [user]=await query('SELECT * FROM staff WHERE username=$1 AND active=true',[username]);
  const dummy='pbkdf2$100000$MDEyMzQ1Njc4OWFiY2RlZg==$a';
  if(!await passwordCheck(String(b.password||''),user?.password_hash||dummy)||!user)fail('Username atau password salah.',401);
  const token=randomToken();await query("INSERT INTO sessions VALUES($1,$2,now()+interval '12 hours')",[await sha(token),user.id]);
  return json({ok:true},200,{'Set-Cookie':`__Host-wdbos=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200`});
 }
 if(p==='/api/register/check-name'&&m==='POST'){
  await limit('register-check:'+await sha(request.headers.get('CF-Connecting-IP')||'local'));
  const name=str(b.name);
  const [row]=await query("SELECT w.registered,EXISTS(SELECT 1 FROM staff s WHERE lower(s.name)=lower(w.name)) account_exists FROM whitelist w WHERE lower(w.name)=lower($1)",[name]);
  const eligible=!!row&&!row.registered&&!row.account_exists;
  return json({eligible,message:eligible?'Nama terdaftar di whitelist. Silakan lanjutkan pendaftaran.':row?'Nama sudah memiliki akun. Silakan masuk atau hubungi pengelola.':'Nama tidak ada di whitelist. Hubungi CS LINE atau KAPTEN KASIR.'});
 }
 if(p==='/api/register'&&m==='POST'){
  await limit('register:'+await sha(request.headers.get('CF-Connecting-IP')||'local'));
  const name=str(b.name),username=str(b.username,40).toLowerCase();if(!/^[a-z0-9_.-]{3,40}$/.test(username))fail('Username tidak valid.');
  const hash=await passwordHash(pw(b.password));
  const r=await query(`WITH w AS (UPDATE whitelist SET registered=true WHERE lower(name)=lower($1) AND registered=false RETURNING *) INSERT INTO staff(id,name,username,password_hash,role,shift_id) SELECT $2,w.name,$3,$4,w.role,NULL FROM w RETURNING id`,[name,crypto.randomUUID(),username,hash]);if(!r.length)fail('Nama belum masuk whitelist atau sudah terdaftar.',403);return json({ok:true});
 }
 const token=request.headers.get('Cookie')?.match(/(?:^|; )__Host-wdbos=([^;]+)/)?.[1];
 const [user]=token?await query(`SELECT u.id,u.name,u.username,u.role,u.shift_id,u.active,
   EXISTS(SELECT 1 FROM staff_leaves l WHERE l.cancelled_at IS NULL AND l.start_date <= (now() AT TIME ZONE 'Asia/Jakarta')::date AND EXISTS(SELECT 1 FROM staff st WHERE st.id=l.staff_id AND st.archived_at IS NULL) AND NOT EXISTS(SELECT 1 FROM audit_log a WHERE a.action='leave.shift-released:'||l.id::text)) AS release_pending
   FROM sessions s JOIN staff u ON u.id=s.staff_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active=true`,[await sha(decodeURIComponent(token))]):[];
 if(!user)fail('Silakan login terlebih dahulu.',401);
 const releaseLeaveShifts=async()=>{
  const [,released]=await sql.transaction([
   sql.query("SELECT l.id FROM staff_leaves l WHERE l.cancelled_at IS NULL AND l.start_date <= (now() AT TIME ZONE 'Asia/Jakarta')::date AND EXISTS(SELECT 1 FROM staff st WHERE st.id=l.staff_id AND st.archived_at IS NULL) ORDER BY l.id FOR UPDATE"),
   sql.query(`WITH claimed AS (
    INSERT INTO audit_log(id,staff_id,action)
    SELECT gen_random_uuid(),l.staff_id,'leave.shift-released:'||l.id::text FROM staff_leaves l
    WHERE l.cancelled_at IS NULL AND l.start_date <= (now() AT TIME ZONE 'Asia/Jakarta')::date
    AND EXISTS(SELECT 1 FROM staff st WHERE st.id=l.staff_id AND st.archived_at IS NULL)
    AND NOT EXISTS(SELECT 1 FROM audit_log a WHERE a.action='leave.shift-released:'||l.id::text)
    RETURNING staff_id
   ) UPDATE staff SET shift_id=NULL WHERE id IN(SELECT staff_id FROM claimed) RETURNING id`)
  ]);
  if(released.some(s=>s.id===user.id))user.shift_id=null;
 };
 if(user.release_pending)await releaseLeaveShifts();
 delete user.release_pending;
 const hiddenRequestLocks=()=>managers.includes(user.role)?[]:query("SELECT account_id,max(expires_at) AS expires_at FROM otp_requests WHERE staff_id=$1 AND requester_hidden_at IS NOT NULL AND expires_at>now() GROUP BY account_id",[user.id]);
 const admin=()=>{if(!managers.includes(user.role))fail('Akses khusus Kapten Kasir dan CS Line.',403);};
 if(p==='/api/permissions'||p.startsWith('/api/permissions/'))return handleStaffPermissions(request,sql,user,admin,b);
 if(p==='/api/background'||p.startsWith('/api/background/'))return handleBackground(request,sql,user,admin,b);
 if(p==='/api/logout'&&m==='POST'){await query('DELETE FROM sessions WHERE token_hash=$1',[await sha(decodeURIComponent(token))]);return json({ok:true},200,{'Set-Cookie':'__Host-wdbos=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0'});}
 if(p==='/api/password'&&m==='POST'){
  await limit('password:'+user.id);const [row]=await query('SELECT password_hash FROM staff WHERE id=$1',[user.id]);if(!await passwordCheck(String(b.current||''),row.password_hash))fail('Password lama salah.',403);
  await sql.transaction([sql.query('UPDATE staff SET password_hash=$1 WHERE id=$2',[await passwordHash(pw(b.password)),user.id]),sql.query('DELETE FROM sessions WHERE staff_id=$1',[user.id])]);return json({ok:true});
 }
 if(p==='/api/requests/auto-approve'&&m==='PUT'){
  admin();
  if(typeof b.enabled!=='boolean')fail('Status Auto Approve tidak valid.');
  await sql.transaction([
   sql.query('INSERT INTO app_setup(singleton,otp_auto_approve_by) VALUES(true,$1) ON CONFLICT(singleton) DO UPDATE SET otp_auto_approve_by=EXCLUDED.otp_auto_approve_by',[b.enabled?user.id:null]),
   sql.query('INSERT INTO audit_log(id,staff_id,action) VALUES($1,$2,$3)',[crypto.randomUUID(),user.id,'request.auto-approve.'+(b.enabled?'enabled':'disabled')])
  ]);
  return json({autoApprove:b.enabled});
 }
 if(p==='/api/menu-visibility'&&m==='PUT'){
  const {role,menu,enabled}=b||{};
  const valid=roles.includes(role)&&(['control-center','pk','pk-category-delete'].includes(menu)||menuIds.includes(menu));
  if(!valid||typeof enabled!=='boolean')fail('Pengaturan menu tidak valid.');
  if(menu==='pk-category-delete')admin();
  if(enabled&&['permission-management','background','data-management'].includes(menu)&&!managers.includes(role))fail('Menu ini khusus Kapten Kasir dan CS Line.',403);
  const key=role+':'+menu;
  try{
   const [settings]=await query(`UPDATE app_setup
    SET menu_visibility=menu_visibility||jsonb_build_object($1::text,$2::boolean)
    WHERE singleton AND (
      ($5::boolean AND menu_visibility->>'_masterAdminId'=$3::text)
      OR COALESCE((menu_visibility->>$4::text)::boolean,$5::boolean)
    )
    RETURNING menu_visibility - '_masterAdminId' AS menu_visibility`,[key,enabled,user.id,user.role+':control-center',managers.includes(user.role)]);
   if(!settings)fail('Control Center dinonaktifkan untuk role Anda.',403);
   return json({menuVisibility:settings.menu_visibility});
  }catch(error){
   if(error.code==='42703')fail('Jalankan migrasi Control Center sebelum menyimpan pengaturan.',503);
   throw error;
  }
 }
 if(p==='/api/pk'||p.startsWith('/api/pk/')){
  const [settings]=await query("SELECT to_jsonb(setup)->'menu_visibility' AS visibility FROM app_setup setup WHERE singleton");
  const visibility=settings?.visibility;
  if(!(visibility?.[user.role+':pk']??pkRoles.includes(user.role))&&!(managers.includes(user.role)&&visibility?._masterAdminId===user.id))fail('Kumpulan PK dinonaktifkan untuk role Anda.',403);
  try{
   if(p==='/api/pk'&&m==='GET'){
    const [categories,notes]=await sql.transaction([
     sql.query('SELECT id,name FROM pk_categories ORDER BY lower(name),id'),
     sql.query('SELECT id,category_id,title,body,created_by_name,edited_by_name FROM pk_notes ORDER BY updated_at DESC,id')
    ],{readOnly:true});
    return json({categories,notes});
   }
   if(p==='/api/pk/categories'&&m==='POST'){
    const [category]=await query('INSERT INTO pk_categories(id,name) VALUES($1,$2) RETURNING id,name',[crypto.randomUUID(),str(b?.name,80)]);
    return json(category,201);
   }
   if(p.startsWith('/api/pk/categories/')&&m==='DELETE'){
    if(!(visibility?.[user.role+':pk-category-delete']??managers.includes(user.role)))fail('Izin hapus kategori PK dinonaktifkan untuk role Anda.',403);
    const id=p.slice('/api/pk/categories/'.length);
    if(!uuid(id))fail('ID kategori PK tidak valid.');
    try{
     const [category]=await query('DELETE FROM pk_categories WHERE id=$1 RETURNING id',[id]);
     if(!category)fail('Kategori PK tidak ditemukan.',404);
    }catch(error){
     if(error.code==='23503')fail('Kategori masih berisi PK. Pindahkan PK ke kategori lain terlebih dahulu.',409);
     throw error;
    }
    return json({ok:true});
   }
   if((p==='/api/pk'&&m==='POST')||(p.startsWith('/api/pk/')&&m==='PUT')){
    const creating=m==='POST',id=creating?crypto.randomUUID():p.split('/').at(-1);
    if(!uuid(id)||!uuid(b?.category_id))fail('Pilih kategori PK yang valid.');
    const title=str(b.title,160);
    if(typeof b.body!=='string'||!b.body.trim()||b.body.length>15000)fail('Isi PK wajib diisi, maksimal 15.000 karakter.');
    const values=[id,b.category_id,title,b.body,user.name];
    const [note]=await query(creating
     ?'INSERT INTO pk_notes(id,category_id,title,body,created_by_name) VALUES($1,$2,$3,$4,$5) RETURNING id,category_id,title,body,created_by_name,edited_by_name'
     :'UPDATE pk_notes SET category_id=$2,title=$3,body=$4,edited_by_name=$5,updated_at=now() WHERE id=$1 RETURNING id,category_id,title,body,created_by_name,edited_by_name',values);
    if(!note)fail('PK tidak ditemukan.',404);
    return json(note,creating?201:200);
   }
   if(p.startsWith('/api/pk/')&&m==='DELETE'){
    const id=p.split('/').at(-1);
    if(!uuid(id))fail('ID PK tidak valid.');
    const [note]=await query('DELETE FROM pk_notes WHERE id=$1 RETURNING id',[id]);
    if(!note)fail('PK tidak ditemukan.',404);
    return json({ok:true});
   }
  }catch(error){
   if(error.code==='42P01')fail('Jalankan migrasi Kumpulan PK terlebih dahulu.',503);
   throw error;
  }
 }
 if(p==='/api/state'&&m==='GET'){
  const isAdmin=managers.includes(user.role);
  const accountsVersion=/^[a-f0-9]{32}$/.test(url.searchParams.get('accountsVersion')||'')?url.searchParams.get('accountsVersion'):'';
  const [shifts,staff,whitelist,categories,accountResult,attendance,requests,leaves,settings,shiftRoster,liveChatRows]=await sql.transaction([
   sql.query('SELECT * FROM shifts ORDER BY start_time'),
   sql.query(isAdmin?'SELECT id,name,username,role,shift_id,active,archived_at FROM staff ORDER BY name':'SELECT id,name,username,role,shift_id,active FROM staff WHERE id=$1',isAdmin?[]:[user.id]),
   sql.query(isAdmin?'SELECT * FROM whitelist ORDER BY name':'SELECT id FROM whitelist WHERE false'),
   sql.query(isAdmin?'SELECT * FROM categories WHERE deleted_at IS NULL ORDER BY name':"SELECT c.* FROM categories c WHERE c.deleted_at IS NULL AND EXISTS(SELECT 1 FROM otp_accounts a WHERE a.category_id=c.id AND a.active=true AND c.deleted_at IS NULL AND((c.visibility<>'managers' AND ((a.audience='owner' AND a.owner_id=$1) OR a.audience='all')))) ORDER BY name",isAdmin?[]:[user.id]),
   sql.query(`WITH account_rows AS (SELECT a.id,a.label,a.issuer,a.owner_id,a.category_id,a.algorithm,a.digits,a.period,a.audience,(a.audience='all') all_staff,CASE WHEN a.audience='all' THEN 'ALL STAFF' WHEN a.audience='managers' THEN 'CS LINE & KAPTEN KASIR' ELSE COALESCE(s.name,to_jsonb(a)->>'legacy_staff_name') END owner_name,(a.secret_encrypted LIKE 'legacyhex$%') legacy_encrypted FROM otp_accounts a JOIN categories c ON c.id=a.category_id LEFT JOIN staff s ON s.id=a.owner_id WHERE a.active=true AND c.deleted_at IS NULL AND($1::boolean OR (c.visibility<>'managers' AND ((a.audience='owner' AND a.owner_id=$2) OR a.audience='all')))),
   packed AS (SELECT COALESCE(jsonb_agg(to_jsonb(account_rows) ORDER BY label,id),'[]'::jsonb) AS payload FROM account_rows),
   versioned AS (SELECT payload,md5(payload::text||$3::boolean::text) AS version FROM packed)
   SELECT version,CASE WHEN version=$4::text THEN NULL ELSE payload END AS accounts FROM versioned`,[isAdmin,user.id,!!env.LEGACY_OTP_ENCRYPTION_KEY,accountsVersion]),
   sql.query("SELECT * FROM attendance WHERE work_date >= (now() AT TIME ZONE 'Asia/Jakarta')::date-1 AND($1::boolean OR staff_id=$2) ORDER BY clock_in DESC",[isAdmin,user.id]),
   sql.query(isAdmin?"SELECT * FROM otp_requests WHERE (status='pending' AND expires_at>now() OR created_at>now()-interval '1 day') ORDER BY created_at DESC":"SELECT r.* FROM otp_requests r JOIN otp_accounts a ON a.id=r.account_id JOIN categories c ON c.id=a.category_id WHERE r.requester_hidden_at IS NULL AND r.staff_id=$1 AND r.created_at>now()-interval '1 day' AND a.active=true AND c.deleted_at IS NULL AND((c.visibility<>'managers' AND ((a.audience='owner' AND a.owner_id=$1) OR a.audience='all'))) ORDER BY r.created_at DESC",isAdmin?[]:[user.id]),
   sql.query("SELECT l.id,l.staff_id,l.start_date,l.end_date,s.name staff_name,s.role FROM staff_leaves l JOIN staff s ON s.id=l.staff_id WHERE l.cancelled_at IS NULL AND s.active=true AND l.end_date >= (now() AT TIME ZONE 'Asia/Jakarta')::date ORDER BY l.start_date,l.staff_id",[]),
   sql.query(`SELECT CASE WHEN $1::boolean THEN otp_auto_approve_by END AS otp_auto_approve_by,to_jsonb(setup)->'menu_visibility' AS menu_visibility,EXISTS(SELECT 1 FROM staff_permissions p WHERE p.staff_id=$2 AND p.ended_at IS NULL) AS own_permission_active,${backgroundMetaSQL} AS background FROM app_setup setup WHERE singleton`,[isAdmin,user.id]),
   sql.query(isAdmin?'SELECT NULL WHERE false':`SELECT u.name,u.role,s.name AS shift_name,s.start_time,s.end_time
    FROM staff u JOIN shifts s ON s.id=u.shift_id
    WHERE u.active AND s.active AND NOT EXISTS(
     SELECT 1 FROM staff_leaves l WHERE l.staff_id=u.id AND l.cancelled_at IS NULL
      AND (now() AT TIME ZONE 'Asia/Jakarta')::date BETWEEN l.start_date AND l.end_date
    ) ORDER BY u.name`),
   sql.query(['CS LINE','KAPTEN KASIR','CS LC'].includes(user.role)?`WITH clock AS (
    SELECT to_timestamp($1::double precision/1000) AS instant
   ), schedules AS (
    SELECT s.id,clock.instant,
     CASE WHEN s.end_time<=s.start_time THEN 'night' ELSE 'morning' END AS shift,
     CASE WHEN s.end_time<=s.start_time THEN interval '12 hours' ELSE interval '0 hours' END AS cutoff
    FROM shifts s CROSS JOIN clock
   ), first_requests AS (
    SELECT u.id AS staff_id,u.name,schedule.shift,lc.number,min(r.created_at) AS first_requested_at
    FROM otp_requests r JOIN otp_accounts a ON a.id=r.account_id
    JOIN staff u ON u.id=r.staff_id JOIN categories c ON c.id=a.category_id
    JOIN schedules schedule ON schedule.id=u.shift_id
    CROSS JOIN LATERAL (SELECT ${chatNumber} AS number) lc
    WHERE lc.number>0 AND u.active AND a.active AND c.deleted_at IS NULL
     AND r.created_at>=((date_trunc('day',(schedule.instant AT TIME ZONE 'Asia/Jakarta')-schedule.cutoff)+schedule.cutoff) AT TIME ZONE 'Asia/Jakarta')
    GROUP BY schedule.shift,u.id,u.name,lc.number
    HAVING bool_or(${liveChatRequest})
   ), live_chat_rows AS (
    SELECT name,shift,array_agg(number ORDER BY number) AS numbers,
     jsonb_object_agg(number,first_requested_at) AS "firstRequests",min(number) AS sort_number,staff_id
    FROM first_requests GROUP BY shift,staff_id,name
    UNION ALL
    SELECT u.name,schedule.shift,NULL,NULL,NULL,u.id
    FROM staff u JOIN schedules schedule ON schedule.id=u.shift_id
    WHERE u.active AND u.role IN ('CS LINE','CS LC') AND EXISTS (
     SELECT 1 FROM attendance a
     WHERE a.staff_id=u.id AND a.shift_id=schedule.id AND a.clock_in<=schedule.instant
      AND ((a.clock_in AT TIME ZONE 'Asia/Jakarta')-schedule.cutoff)::date=
       ((schedule.instant AT TIME ZONE 'Asia/Jakarta')-schedule.cutoff)::date
    ) AND NOT EXISTS (SELECT 1 FROM first_requests r WHERE r.staff_id=u.id)
    AND NOT EXISTS (
     SELECT 1 FROM staff_leaves l WHERE l.staff_id=u.id AND l.cancelled_at IS NULL
      AND (schedule.instant AT TIME ZONE 'Asia/Jakarta')::date BETWEEN l.start_date AND l.end_date
    )
   )
   SELECT name,shift,numbers,"firstRequests" FROM live_chat_rows
   ORDER BY shift,sort_number NULLS LAST,name,staff_id`:'SELECT NULL WHERE false',['CS LINE','KAPTEN KASIR','CS LC'].includes(user.role)?[Date.now()]:[])
  ],{readOnly:true});const {_masterAdminId,...menuVisibility}=settings[0]?.menu_visibility||{};
  return json({user,background:settings[0]?.background||null,isMasterAdmin:isAdmin&&_masterAdminId===user.id,ownPermissionActive:!!settings[0]?.own_permission_active,menuVisibility,autoApprove:!!settings[0]?.otp_auto_approve_by,shifts,staff:staff.filter(s=>!s.archived_at),archivedStaff:staff.filter(s=>s.archived_at).map(({id,name,role})=>({id,name,role})),whitelist,categories,accountsVersion:accountResult[0].version,accounts:accountResult[0].accounts===null?null:accountResult[0].accounts.map(a=>({...a,lockedLegacy:a.legacy_encrypted&&!env.LEGACY_OTP_ENCRYPTION_KEY})),attendance,requests,leaves,shiftRoster,liveChat:liveChatRows.filter(row=>row.numbers!==null),liveChatPending:liveChatRows.filter(row=>row.numbers===null).map(({name,shift})=>({name,shift})),hiddenRequestLocks:await hiddenRequestLocks(),serverTime:Date.now()});
 }
 // Count only staff activity histories; accounts and system records are not cleanup scopes.
 if(p==='/api/data-management'&&m==='GET'){
  admin();const beforeDate=url.searchParams.get('before'),todayWib=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'});
  if(!validLeaveDates(beforeDate,beforeDate)||beforeDate>todayWib)fail('Pilih batas tanggal tidak melewati hari ini.');
  const entries=Object.entries(cleanupScopes);
  // One consistent database snapshot instead of many sequential network round trips.
  const auditBefore=new Date().toISOString();
  const rows=await query(inventoryQuery(),[beforeDate,auditBefore]),byId=new Map(rows.map(row=>[row.id,row]));
  // Empty legacy fields keep older already-open dashboard tabs functional until refreshed.
  return json({before:beforeDate,auditBefore,scopes:entries.map(([id,scope])=>({id,table:scope.table,total:byId.get(id).total,eligible:byId.get(id).eligible})),
    inventory:[],archivedStaff:null});
 }
 if(/^\/api\/data-management\/[^/]+$/.test(p)&&m==='DELETE'){
  admin();const id=p.split('/').at(-1),scope=Object.hasOwn(cleanupScopes,id)?cleanupScopes[id]:null;
  if(!scope)fail('Jenis data tidak dapat dihapus dari menu ini.',404);
  const todayWib=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'});
  if(scope.date&&(!validLeaveDates(b.before,b.before)||b.before>todayWib))fail('Pilih batas tanggal tidak melewati hari ini.');
  if(b.confirm!==true||!Number.isSafeInteger(b.expected)||b.expected<1)fail('Perlu konfirmasi dan jumlah data terbaru.');
  if(scope.snapshot&&(typeof b.auditBefore!=='string'||!Number.isFinite(Date.parse(b.auditBefore))||Date.parse(b.auditBefore)>new Date().getTime()))fail('Muat ulang jumlah log sebelum menghapus.');
  const params=[...(scope.date?[b.before]:scope.snapshot?[b.auditBefore]:[]),b.expected,user.id,'maintenance.deleted:'+id];
  const [result]=await query(scopeDelete(scope),params);
  if(result.expected!==b.expected)fail('Jumlah data berubah. Periksa ulang jumlah sebelum menghapus.',409);
  return json({ok:true,deleted:result.deleted});
 }
 if(p==='/api/shifts'&&m==='POST'){admin();shiftData(b);await query('INSERT INTO shifts(id,name,start_time,end_time,tolerance) VALUES($1,$2,$3,$4,$5)',[crypto.randomUUID(),b.name,b.start_time,b.end_time,+b.tolerance]);await audit(user,'shift.created');return json({ok:true});}
 if(p.startsWith('/api/shifts/')){
  admin();const id=p.split('/').at(-1);if(!uuid(id))fail('ID tidak valid.');
  if(m==='PUT'){shiftData(b);await query('UPDATE shifts SET name=$1,start_time=$2,end_time=$3,tolerance=$4,active=$5 WHERE id=$6',[b.name,b.start_time,b.end_time,+b.tolerance,b.active!==false,id]);}
  else if(m==='DELETE'){await query('UPDATE shifts SET active=false WHERE id=$1',[id]);}else fail('Metode tidak tersedia.',405);return json({ok:true});
 }
 if(p==='/api/whitelist'&&m==='POST'){
  admin();if(Object.keys(b).some(k=>!['name','role'].includes(k)))fail('Whitelist hanya menerima nama dan role. Atur shift dan akun melalui menu Staff.');if(!roles.includes(b.role))fail('Role staff wajib dipilih.');
  const name=str(b.name);const existing=await query('SELECT id FROM staff WHERE lower(name)=lower($1)',[name]);if(existing.length)fail('Nama ini sudah memiliki akun staff. Edit melalui menu Staff.',409);
  await query("INSERT INTO whitelist(id,name,role,shift_id) VALUES($1,$2,$3,NULL)",[crypto.randomUUID(),name,b.role]);return json({ok:true});
 }
 if(/^\/api\/whitelist\/[^/]+\/register$/.test(p)&&m==='POST'){
  admin();const id=p.split('/')[3];if(!uuid(id))fail('ID whitelist tidak valid.');
  if(Object.keys(b).some(key=>!['username','password'].includes(key)))fail('Pendaftaran hanya menerima username dan password.');
  const username=str(b.username,40).toLowerCase();if(!/^[a-z0-9_.-]{3,40}$/.test(username))fail('Username minimal 3 karakter: huruf, angka, titik, _ atau -.');
  const hash=await passwordHash(pw(b.password));
  const result=await query(`WITH w AS (UPDATE whitelist SET registered=true WHERE id=$1 AND registered=false AND NOT EXISTS(SELECT 1 FROM staff s WHERE lower(s.name)=lower(whitelist.name)) RETURNING name,role), created AS (INSERT INTO staff(id,name,username,password_hash,role,shift_id) SELECT $2,w.name,$3,$4,w.role,NULL FROM w RETURNING id), logged AS (INSERT INTO audit_log(id,staff_id,action) SELECT $5,$6,'staff.registered-from-whitelist:'||id::text FROM created) SELECT id FROM created`,[id,crypto.randomUUID(),username,hash,crypto.randomUUID(),user.id]);
  if(!result.length)fail('Nama whitelist tidak ditemukan atau sudah terdaftar.',409);return json({ok:true});
 }
 if((/^\/api\/whitelist\/[^/]+$/.test(p)||/^\/api\/staff\/[^/]+$/.test(p))&&m==='DELETE'){
  admin();const id=p.split('/').at(-1),byWhitelist=p.startsWith('/api/whitelist/');
  if(!uuid(id))fail('ID tidak valid.');
  // A single atomic statement preserves all historical foreign keys and revokes access.
  // Lock the chosen whitelist and staff; ambiguous names are rejected, never guessed.
  const [, [result]]=await sql.transaction([
   sql.query(byWhitelist?'SELECT id FROM whitelist WHERE id=$1 FOR UPDATE':'SELECT id FROM staff WHERE id=$1 FOR UPDATE',[id]),
   sql.query(`WITH wl AS MATERIALIZED (
    SELECT w.id,w.name FROM whitelist w WHERE $2::boolean AND w.id=$1 FOR UPDATE
   ), targets AS MATERIALIZED (
    SELECT s.id,s.name FROM staff s WHERE s.archived_at IS NULL
    AND ( ($2::boolean AND EXISTS(SELECT 1 FROM wl w WHERE lower(btrim(w.name))=lower(btrim(s.name)))) OR (NOT $2::boolean AND s.id=$1))
    FOR UPDATE
   ), guard AS (
    SELECT (CASE WHEN $2::boolean THEN EXISTS(SELECT 1 FROM wl) ELSE EXISTS(SELECT 1 FROM targets) END)
     AND (SELECT count(*) FROM targets)<=1
     AND NOT EXISTS(SELECT 1 FROM targets t WHERE t.id=$3 OR t.id::text=(SELECT menu_visibility->>'_masterAdminId' FROM app_setup WHERE singleton)) AS ok
   ), removed AS (
    DELETE FROM whitelist w WHERE (SELECT ok FROM guard) AND
    (($2::boolean AND w.id=$1) OR (NOT $2::boolean AND EXISTS(SELECT 1 FROM targets t WHERE lower(btrim(t.name))=lower(btrim(w.name)))))
    RETURNING w.id
   ), archived AS (
    UPDATE staff s SET active=false,archived_at=now() WHERE (SELECT ok FROM guard) AND s.id IN(SELECT id FROM targets) RETURNING s.id
   ), revoked AS (
    DELETE FROM sessions ss WHERE ss.staff_id IN(SELECT id FROM archived) RETURNING ss.token_hash
   ), cleared AS (
    UPDATE app_setup SET otp_auto_approve_by=NULL WHERE otp_auto_approve_by IN(SELECT id FROM archived) RETURNING singleton
   ), cancelled AS (
    UPDATE otp_requests r SET status='cancelled',expires_at=LEAST(expires_at,now()),decided_by=$3,decided_at=now(),auto_approve_pending=false
     WHERE r.staff_id IN(SELECT id FROM archived) AND r.status='pending' RETURNING r.id
   ), logged AS (
    INSERT INTO audit_log(id,staff_id,action) SELECT gen_random_uuid(),$3,'staff.archived:'||id::text FROM archived
   ) SELECT (SELECT count(*)::integer FROM wl) AS found_whitelist,(SELECT count(*)::integer FROM targets) AS matched,
    (SELECT ok FROM guard) AS ok,(SELECT count(*)::integer FROM removed) AS removed,(SELECT count(*)::integer FROM archived) AS archived`,[id,byWhitelist,user.id])]);
  if((byWhitelist&&!result.found_whitelist)||(!byWhitelist&&!result.matched))fail('Data tidak ditemukan.',404);
  if(result.matched>1)fail('Terdapat beberapa akun dengan nama yang sama. Hapus staff berdasarkan akun pada menu Staff.',409);
  if(!result.ok)fail('Akun sendiri atau Admin Master tidak boleh dihapus.',403);
  return json({ok:true,removed:result.removed,archived:result.archived});
 }
 if(p.startsWith('/api/staff/')&&m==='PUT'){
  admin();const id=p.split('/').at(-1);if(!uuid(id))fail('ID tidak valid.');
  // Managers may change their own shift only. Keep their role, credentials,
  // active status, session and historical attendance intact (including Master Admin).
  if(id===user.id){
   if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==1||!uuid(b.shift_id))fail('Untuk akun sendiri, pilih shift aktif saja.');
   const [shift]=await query('SELECT id FROM shifts WHERE id=$1 AND active=true',[b.shift_id]);
   if(!shift)fail('Shift tidak tersedia atau sudah nonaktif.');
   const rows=await query(`UPDATE staff SET shift_id=$1 WHERE id=$2 AND active=true AND archived_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM staff_leaves l WHERE l.staff_id=$2 AND l.cancelled_at IS NULL AND (now() AT TIME ZONE 'Asia/Jakarta')::date BETWEEN start_date AND end_date)
    AND EXISTS (SELECT 1 FROM shifts s WHERE s.id=$1 AND s.active=true) RETURNING id`,[b.shift_id,user.id]);
   if(!rows.length)fail('Shift tidak dapat diubah saat sedang cuti atau shift tidak tersedia.',409);
   if(user.shift_id!==b.shift_id)await audit(user,'staff.shift_self_updated:'+id);
   return json({ok:true});
  }
  const [target]=await query('SELECT id,name,username,role FROM staff WHERE id=$1 AND archived_at IS NULL',[id]);if(!target)fail('Staff tidak ditemukan.',404);
  const [master]=await query("SELECT to_jsonb(setup)->'menu_visibility'->>'_masterAdminId' AS id FROM app_setup setup WHERE singleton");
  if(target.id===master?.id)fail('Akun Admin Master hanya dapat mengubah passwordnya sendiri.',403);
  if(!roles.includes(b.role)||b.shift_id&&!uuid(b.shift_id))fail('Role atau shift tidak valid.');
  const name=b.name===undefined?target.name:str(b.name),username=b.username===undefined?target.username:str(b.username,40).toLowerCase();
  if(!/^[a-z0-9_.-]{3,40}$/.test(username))fail('Username minimal 3 karakter: huruf, angka, titik, _ atau -.');
  if(name.toLowerCase()!==target.name.toLowerCase()&&(await query('SELECT id FROM staff WHERE id<>$1 AND lower(btrim(name))=lower(btrim($2))',[id,name])).length)fail('Nama staff sudah digunakan.',409);
  const reset=b.password!==undefined&&b.password!=='';if(reset)pw(b.password);
  if(reset||username!==target.username){
   await limit('staff-credentials:'+user.id);const [manager]=await query('SELECT password_hash FROM staff WHERE id=$1',[user.id]);
   if(!await passwordCheck(String(b.admin_password||''),manager.password_hash))fail('Masukkan password akun pengelola Anda untuk mengubah username atau password staff.',403);
  }
  const hash=reset?await passwordHash(b.password):null;
  await sql.transaction([
   sql.query('UPDATE staff SET name=$1,username=$2,role=$3,shift_id=$4,active=$5,password_hash=COALESCE($6,password_hash) WHERE id=$7 AND archived_at IS NULL',[name,username,b.role,b.shift_id||null,b.active!==false,hash,id]),
   sql.query('UPDATE whitelist SET name=$1,role=$2 WHERE lower(name)=lower($3) AND registered=true',[name,b.role,target.name]),
   sql.query('DELETE FROM sessions WHERE staff_id=$1',[id])
  ]);await audit(user,reset?'staff.password_reset:'+id:'staff.updated:'+id);return json({ok:true});
 }
 if(p==='/api/leaves'&&m==='POST'){
  admin();if(!uuid(b.staff_id)||!validLeaveDates(b.start_date,b.end_date))fail('Pilih staff dan rentang tanggal cuti yang valid (mulai tidak boleh melewati selesai).');
  const [rows]=await sql.transaction([sql.query(`INSERT INTO staff_leaves(id,staff_id,start_date,end_date,created_by)
   SELECT $1,s.id,$3::date,$4::date,$5 FROM staff s WHERE s.id=$2 AND s.active=true
   AND NOT EXISTS (SELECT 1 FROM staff_leaves l WHERE l.staff_id=s.id AND l.cancelled_at IS NULL AND l.start_date<=$4::date AND l.end_date>=$3::date) RETURNING id`,[crypto.randomUUID(),b.staff_id,b.start_date,b.end_date,user.id])],{isolationLevel:'Serializable'});
  if(!rows.length)fail('Rentang cuti bertabrakan dengan jadwal cuti lain, atau staff tidak aktif.',409);
  await releaseLeaveShifts();await audit(user,'leave.created:'+rows[0].id);return json({ok:true});
 }
 if(/^\/api\/leaves\/[^/]+$/.test(p)&&m==='PUT'){
  admin();const id=p.split('/').at(-1);if(!uuid(id)||!validLeaveDates(b.start_date,b.end_date))fail('Rentang tanggal cuti tidak valid.');
  const [rows]=await sql.transaction([sql.query(`UPDATE staff_leaves l SET start_date=$1::date,end_date=$2::date,updated_at=now()
   WHERE l.id=$3 AND l.cancelled_at IS NULL
   AND NOT EXISTS (SELECT 1 FROM staff_leaves other WHERE other.staff_id=l.staff_id AND other.id<>l.id AND other.cancelled_at IS NULL AND other.start_date<=$2::date AND other.end_date>=$1::date) RETURNING l.id`,[b.start_date,b.end_date,id])],{isolationLevel:'Serializable'});
  if(!rows.length)fail('Jadwal cuti tidak tersedia atau rentangnya bertabrakan.',409);
  await query("DELETE FROM audit_log WHERE action='leave.shift-released:'||$1::text AND $2::date > (now() AT TIME ZONE 'Asia/Jakarta')::date",[id,b.start_date]);
  await releaseLeaveShifts();await audit(user,'leave.updated:'+id);return json({ok:true});
 }
 if(/^\/api\/leaves\/[^/]+\/cancel$/.test(p)&&m==='POST'){
  admin();const id=p.split('/')[3];if(!uuid(id))fail('ID tidak valid.');
  const rows=await query('UPDATE staff_leaves SET cancelled_at=now(),updated_at=now() WHERE id=$1 AND cancelled_at IS NULL RETURNING id',[id]);
  if(!rows.length)fail('Jadwal cuti tidak ditemukan.',404);await audit(user,'leave.cancelled:'+id);return json({ok:true});
 }
 if(p==='/api/attendance'&&m==='POST'){
  if(b.action==='in'&&(await query("SELECT id FROM staff_leaves WHERE staff_id=$1 AND cancelled_at IS NULL AND (now() AT TIME ZONE 'Asia/Jakarta')::date BETWEEN start_date AND end_date",[user.id])).length)fail('Anda sedang cuti. Hubungi pengelola untuk mengatur shift setelah cuti selesai.',403);
  const [shift]=await query('SELECT * FROM shifts WHERE id=$1 AND active=true',[user.shift_id]);if(!shift)fail('Anda belum memiliki shift aktif.');
  const now=new Date(),w=shiftWindow(shift,now);
  if(b.action==='in'){
   const leave=await query("SELECT id FROM staff_leaves WHERE staff_id=$1 AND cancelled_at IS NULL AND (now() AT TIME ZONE 'Asia/Jakarta')::date BETWEEN start_date AND end_date",[user.id]);if(leave.length)fail('Anda sedang cuti. Clock In tersedia kembali setelah periode cuti selesai.',403);
   const [existing]=await query('SELECT * FROM attendance WHERE staff_id=$1 AND shift_id=$2 AND work_date=$3',[user.id,shift.id,w.date]);
   if(existing)return json({ok:true,alreadyClockedIn:true,attendance:existing,serverTime:new Date().getTime()});
   if(now<w.startAt-3600000||now>w.endAt)fail('Clock In dibuka 60 menit sebelum shift hingga akhir shift.');
   const [inserted]=await query('INSERT INTO attendance(id,staff_id,shift_id,work_date,late_minutes,clock_in) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(staff_id,work_date) DO NOTHING RETURNING *',[crypto.randomUUID(),user.id,shift.id,w.date,w.late,now.toISOString()]);
   // A concurrent Clock In may have won the unique staff/day constraint. Return the stored row, never a fabricated timestamp.
   const attendance=inserted||(await query('SELECT * FROM attendance WHERE staff_id=$1 AND work_date=$2',[user.id,w.date]))[0];
   if(!attendance)fail('Belum dapat memastikan Clock In. Silakan coba lagi.',409);
   return json({ok:true,alreadyClockedIn:!inserted,attendance,serverTime:new Date().getTime()});
  }else if(b.action==='out'){
   const r=await query("UPDATE attendance SET clock_out=now() WHERE staff_id=$1 AND clock_out IS NULL AND clock_in>now()-interval '24 hours' RETURNING id",[user.id]);if(!r.length)fail('Tidak ada Clock In aktif.');
  }else fail('Aksi tidak valid.');return json({ok:true});
 }
 if(p==='/api/categories'&&m==='POST'){
  admin();const name=str(b.name,80),visibility=b.visibility|| (name.toUpperCase()==='ALL STAFF'?'all':'owner');
  if(!['owner','all','managers'].includes(visibility)||name.toUpperCase()==='ALL STAFF'&&visibility!=='all')fail('Pilih tampilan kategori yang valid. ALL STAFF harus ditampilkan kepada semua staff.');
  await query('INSERT INTO categories(id,name,visibility) VALUES($1,$2,$3) ON CONFLICT(name) DO UPDATE SET deleted_at=NULL,visibility=EXCLUDED.visibility WHERE categories.deleted_at IS NOT NULL',[crypto.randomUUID(),name,visibility]);return json({ok:true});
 }
 if(/^\/api\/categories\/[^/]+$/.test(p)&&m==='PUT'){
  admin();const id=p.split('/').at(-1),name=str(b.name,80);if(!uuid(id)||!['owner','all','managers'].includes(b.visibility)||name.toUpperCase()==='ALL STAFF'&&b.visibility!=='all')fail('Pengaturan kategori tidak valid.');
  const rows=await query('UPDATE categories SET name=$1,visibility=$2 WHERE id=$3 AND deleted_at IS NULL RETURNING id',[name,b.visibility,id]);if(!rows.length)fail('Kategori tidak ditemukan.',404);await audit(user,'category.updated:'+id);return json({ok:true});
 }
 if(/^\/api\/categories\/[^/]+$/.test(p)&&m==='DELETE'){
  admin();const id=p.split('/').at(-1);if(!uuid(id))fail('ID kategori tidak valid.');
  const rows=await query('UPDATE categories c SET deleted_at=now() WHERE c.id=$1 AND c.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM otp_accounts a WHERE a.category_id=c.id AND a.active=true) RETURNING c.id',[id]);
  if(!rows.length){const [category]=await query('SELECT id FROM categories WHERE id=$1 AND deleted_at IS NULL',[id]);if(!category)fail('Kategori tidak ditemukan.',404);fail('Kategori masih berisi akun OTP. Pindahkan atau nonaktifkan semua akun terlebih dahulu.',409);}
  await audit(user,'category.deleted:'+id);return json({ok:true});
 }
 if((p==='/api/accounts'&&m==='POST')||(/^\/api\/accounts\/[^/]+$/.test(p)&&m==='PUT')){
  admin();const editing=m==='PUT',id=editing?p.split('/').at(-1):crypto.randomUUID();if(!uuid(id)||!uuid(b.category_id))fail('Nama staff dan kategori OTP wajib dipilih.');
  const [category]=await query('SELECT id FROM categories WHERE id=$1 AND deleted_at IS NULL',[b.category_id]);if(!category)fail('Kategori tidak tersedia.');
  const destination=recipient(b.owner_id),ownerId=destination.owner_id;if(ownerId){const [owner]=await query('SELECT id FROM staff WHERE id=$1 AND active=true',[ownerId]);if(!owner)fail('Staff tidak tersedia.');}
  if(!editing||b.secret){if(!env.OTP_ENCRYPTION_KEY)fail('Kunci enkripsi OTP belum dikonfigurasi.',503);decode32(str(b.secret,512));}
  const algorithm=b.algorithm||'SHA-1',digits=+(b.digits||6),period=+(b.period||30);if(!['SHA-1','SHA-256','SHA-512'].includes(algorithm)||![6,8].includes(digits)||!Number.isInteger(period)||period<15||period>120)fail('Parameter OTP tidak valid.');
  const secret=b.secret?await encrypt(b.secret,env.OTP_ENCRYPTION_KEY):null,label=str(b.label),issuer=String(b.issuer||'').slice(0,120);
  if(editing){const rows=await query('UPDATE otp_accounts SET label=$1,issuer=$2,owner_id=$3,category_id=$4,secret_encrypted=COALESCE($5,secret_encrypted),algorithm=$6,digits=$7,period=$8,audience=$10 WHERE id=$9 AND active=true RETURNING id',[label,issuer,ownerId,b.category_id,secret,algorithm,digits,period,id,destination.audience]);if(!rows.length)fail('Akun OTP tidak ditemukan.',404);}
  else await query('INSERT INTO otp_accounts(id,label,issuer,owner_id,category_id,secret_encrypted,algorithm,digits,period,audience) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id,label,issuer,ownerId,b.category_id,secret,algorithm,digits,period,destination.audience]);
  await audit(user,editing?'otp.updated:'+id:'otp.created:'+id);return json({ok:true});
 }
 if(p.startsWith('/api/accounts/')&&m==='DELETE'){admin();const id=p.split('/').at(-1);if(!uuid(id))fail('ID tidak valid.');await query('UPDATE otp_accounts SET active=false WHERE id=$1',[id]);await audit(user,'otp.disabled:'+id);return json({ok:true});}
 if(p==='/api/accounts/import'&&m==='POST'){
  admin();if(!Array.isArray(b.accounts)||!b.accounts.length||b.accounts.length>50)fail('Impor 1–50 akun dalam satu kali simpan.');
  const accounts=b.accounts.map(a=>{if(!uuid(a.id)||!uuid(a.category_id))fail('Nama staff dan kategori wajib dipilih pada semua akun.');const label=str(a.label),issuer=a.issuer?str(a.issuer):'',secret=str(a.secret,512).toUpperCase().replace(/[\s=\-]/g,'');decode32(secret);const algorithm=a.algorithm||'SHA-1',digits=Number(a.digits||6),period=Number(a.period||30);if(!['SHA-1','SHA-256','SHA-512'].includes(algorithm)||![6,8].includes(digits)||!Number.isInteger(period)||period<15||period>120)fail('Parameter OTP tidak valid.');return {...a,...recipient(a.owner_id),label,issuer,secret,algorithm,digits,period};});
  if(new Set(accounts.map(a=>a.id)).size!==accounts.length)fail('ID akun tidak boleh berulang.');
  const ownerIds=[...new Set(accounts.map(a=>a.owner_id).filter(Boolean))],categoryIds=[...new Set(accounts.map(a=>a.category_id))];
  const [owners,categories]=await sql.transaction([sql.query("SELECT id FROM staff WHERE active=true AND id=ANY(string_to_array($1::text, ',')::uuid[])",[ownerIds.join(',')]),sql.query("SELECT id FROM categories WHERE deleted_at IS NULL AND id=ANY(string_to_array($1::text, ',')::uuid[])",[categoryIds.join(',')])]);
  if(owners.length!==ownerIds.length||categories.length!==categoryIds.length)fail('Staff atau kategori tidak tersedia.');
  const queries=[];for(const a of accounts)queries.push(sql.query('INSERT INTO otp_accounts(id,label,issuer,owner_id,category_id,secret_encrypted,algorithm,digits,period,audience) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(id) DO NOTHING',[a.id,a.label,a.issuer,a.owner_id,a.category_id,await encrypt(a.secret,env.OTP_ENCRYPTION_KEY),a.algorithm,a.digits,a.period,a.audience]));
  queries.push(sql.query('INSERT INTO audit_log(id,staff_id,action) VALUES($1,$2,$3)',[crypto.randomUUID(),user.id,'otp.imported:'+accounts.length]));await sql.transaction(queries);return json({ok:true,imported:accounts.length});
 }
 // Recovery replaces only unreadable encrypted data; never insert or alter metadata.
 if(p==='/api/accounts/recover'&&m==='POST'){
  admin();
  if(b.confirmed!==true||!Array.isArray(b.accounts)||!b.accounts.length||b.accounts.length>20)fail('Konfirmasi pemulihan dan pilih 1–20 akun dalam setiap batch.');
  if(!env.OTP_ENCRYPTION_KEY)fail('Kunci enkripsi OTP baru belum tersedia.',503);
  try{await encrypt('recovery-check',env.OTP_ENCRYPTION_KEY);}catch{fail('Kunci enkripsi dashboard baru tidak valid. Hubungi pengelola.',503);}
  const entries=b.accounts.map(a=>{
   if(!a||!uuid(a.id)||typeof a.owner_name!=='string'||a.owner_name.length>240)fail('Data pemulihan tidak valid.');
   const label=str(a.label,120),issuer=typeof a.issuer==='string'&&a.issuer.length<=120?a.issuer:null,secret=str(a.secret,512).toUpperCase().replace(/[\s=\-]/g,'');
   if(issuer===null||!['SHA-1','SHA-256','SHA-512'].includes(a.algorithm)||![6,8].includes(a.digits)||!Number.isInteger(a.period)||a.period<15||a.period>120)fail('Parameter OTP tidak valid.');
   try{decode32(secret);}catch{fail('Salah satu QR memiliki kunci OTP tidak valid.');}
   return {id:a.id,label,issuer,secret,algorithm:a.algorithm,digits:a.digits,period:a.period,owner_name:a.owner_name};
  });
  if(new Set(entries.map(e=>e.id)).size!==entries.length)fail('Akun pemulihan tidak boleh berulang.');
  const rows=await query("SELECT a.id,a.label,a.issuer,a.algorithm,a.digits,a.period,a.secret_encrypted,a.owner_id,a.category_id,a.audience,CASE WHEN a.audience='all' THEN 'ALL STAFF' WHEN a.audience='managers' THEN 'CS LINE & KAPTEN KASIR' ELSE COALESCE(s.name,to_jsonb(a)->>'legacy_staff_name','') END owner_name FROM otp_accounts a JOIN categories c ON c.id=a.category_id LEFT JOIN staff s ON s.id=a.owner_id WHERE a.active=true AND c.deleted_at IS NULL");
  const matched=matchRecoveryAccounts(entries,rows),byId=new Map(rows.map(r=>[r.id,r])),results=[],changes=[];
  for(let i=0;i<entries.length;i++){
   const entry=entries[i],match=matched[i],row=byId.get(entry.id);
   if(match.status!=='matched'||match.id!==entry.id||!row){results.push({id:entry.id,status:'mismatch'});continue;}
   // Preserve every account whose existing key already works, even if a QR supplies a different secret.
   let current;
   try{current=await decryptStoredSecret(row.secret_encrypted,env);decode32(current);}catch{current=null;}
   if(current){results.push({id:entry.id,status:current.toUpperCase().replace(/[\s=\-]/g,'')===entry.secret?'already':'conflict'});continue;}
   const encrypted=await encrypt(entry.secret,env.OTP_ENCRYPTION_KEY);
   // Verify the encrypted value before it can be written.
   if(await decrypt(encrypted,env.OTP_ENCRYPTION_KEY)!==entry.secret)fail('Verifikasi enkripsi gagal.',503);
   changes.push({id:row.id,old_cipher:row.secret_encrypted,new_cipher:encrypted,label:row.label,issuer:row.issuer,algorithm:row.algorithm,digits:row.digits,period:row.period,owner_id:row.owner_id,category_id:row.category_id,audience:row.audience});
  }
  if(changes.length){
   const updated=await query(`WITH candidates AS (
      SELECT * FROM jsonb_to_recordset($1::text::jsonb) AS x(id uuid,old_cipher text,new_cipher text,label text,issuer text,algorithm text,digits integer,period integer,owner_id uuid,category_id uuid,audience text)
     ), changed AS (
      UPDATE otp_accounts a SET secret_encrypted=x.new_cipher FROM candidates x
      WHERE a.id=x.id AND a.active=true AND a.secret_encrypted=x.old_cipher
      AND a.label=x.label AND a.issuer IS NOT DISTINCT FROM x.issuer AND a.algorithm=x.algorithm AND a.digits=x.digits AND a.period=x.period
      AND a.owner_id IS NOT DISTINCT FROM x.owner_id AND a.category_id=x.category_id AND a.audience=x.audience
      RETURNING a.id
     ), logged AS (
      INSERT INTO audit_log(id,staff_id,action) SELECT gen_random_uuid(),$2,'otp.recovered:'||count(*)::text FROM changed HAVING count(*)>0 RETURNING id
     ) SELECT id FROM changed`,[JSON.stringify(changes),user.id]);
   const ids=new Set(updated.map(r=>r.id));for(const change of changes)results.push({id:change.id,status:ids.has(change.id)?'restored':'changed'});
  }
  return json({results});
 }
 if(p==='/api/accounts/export'&&m==='POST'){
  admin();if(!Array.isArray(b.ids)||!b.ids.length||b.ids.length>200||!b.ids.every(uuid))fail('Pilih 1–200 akun OTP yang valid per permintaan.');
  const ids=[...new Set(b.ids)],rows=await query("SELECT a.*,CASE WHEN a.audience='all' THEN 'ALL STAFF' WHEN a.audience='managers' THEN 'CS LINE & KAPTEN KASIR' ELSE COALESCE(s.name,to_jsonb(a)->>'legacy_staff_name') END owner_name,(a.secret_encrypted LIKE 'legacyhex$%') legacy_encrypted FROM otp_accounts a LEFT JOIN staff s ON s.id=a.owner_id WHERE a.active=true AND a.id=ANY(string_to_array($1::text, ',')::uuid[]) ORDER BY a.label",[ids.join(',')]);
  if(rows.length!==ids.length)fail('Sebagian akun OTP tidak ditemukan atau sudah dinonaktifkan. Muat ulang daftar.',404);
  const accounts=[];for(const row of rows){const secret=await decryptStoredSecret(row.secret_encrypted,env);accounts.push({id:row.id,label:row.label,owner_name:row.owner_name,issuer:row.issuer,digits:row.digits,period:row.period,uri:buildOtpAuthUri(row,secret)});}
  await audit(user,'otp.exported:'+ids.join(','));return json({accounts});
 }
 if(p==='/api/accounts/live-codes'&&(m==='GET'||m==='POST')){
  admin();
  let ids=null;
  if(m==='POST'){
   if(!Array.isArray(b.ids)||b.ids.length>200||b.ids.some(id=>!uuid(id)))fail('Pilih maksimal 200 akun OTP yang valid.');
   ids=[...new Set(b.ids)];
  }
  const rows=ids?.length===0?[]:await query('SELECT id,secret_encrypted,algorithm,digits,period FROM otp_accounts WHERE active=true'+(ids?" AND id=ANY(string_to_array($1::text, ',')::uuid[])":'')+' ORDER BY label',ids?[ids.join(',')]:[]);
  const now=Date.now(),codes=await Promise.all(rows.map(async row=>{
   const blocked=reason=>({id:row.id,code:'',expiresAt:0,blocked:reason});
   if(isLegacySecret(row.secret_encrypted)&&!env.LEGACY_OTP_ENCRYPTION_KEY)return blocked('legacy-key-required');
   if(!isLegacySecret(row.secret_encrypted)&&!env.OTP_ENCRYPTION_KEY)return blocked('key-required');
   // A wrong key or corrupt account must not prevent valid accounts from displaying.
   try{return {id:row.id,code:await totp(await decryptStoredSecret(row.secret_encrypted,env),{...row,time:now}),expiresAt:(Math.floor(now/1000/row.period)+1)*row.period*1000};}
   catch{return blocked('decrypt-failed');}
  }));
  return json({codes,serverTime:now});
 }
 if((p==='/api/recap'&&m==='DELETE')||(/^\/api\/recap\/[^/]+$/.test(p)&&m==='DELETE')){
  admin();let rows;
  if(p==='/api/recap'){
   const {from,to}=b;if(!/^\d{4}-\d{2}-\d{2}$/.test(from||'')||!/^\d{4}-\d{2}-\d{2}$/.test(to||'')||!validLeaveDates(from,to)||new Date(to)-new Date(from)>93*86400000)fail('Rentang tanggal tidak valid atau melebihi 93 hari.');
   rows=await query('DELETE FROM attendance WHERE work_date BETWEEN $1 AND $2 RETURNING id',[from,to]);
   await audit(user,'attendance.deleted.range:'+from+':'+to+':'+rows.length);
  }else{
   const id=p.split('/').at(-1);if(!uuid(id))fail('ID tidak valid.');rows=await query('DELETE FROM attendance WHERE id=$1 RETURNING id',[id]);if(!rows.length)fail('Catatan absensi tidak ditemukan.',404);await audit(user,'attendance.deleted:'+id);
  }
  return json({ok:true,deleted:rows.length});
 }
 if(p==='/api/requests/sync'&&(m==='GET'||m==='POST')){
 if(m==='POST'){
  await query(`WITH eligible AS (
   SELECT r.id,setup.otp_auto_approve_by AS approver,
          to_timestamp((floor(($3::double precision/1000)/a.period)+1)*a.period) AS cycle_end
   FROM otp_requests r JOIN otp_accounts a ON a.id=r.account_id JOIN categories c ON c.id=a.category_id
   JOIN staff u ON u.id=r.staff_id CROSS JOIN app_setup setup
   WHERE setup.otp_auto_approve_by IS NOT NULL AND r.status='pending'
    AND r.expires_at>greatest(now(),to_timestamp($3::double precision/1000))
    AND ($2::boolean OR r.staff_id=$1) AND u.active AND a.active AND c.deleted_at IS NULL
    AND ($4::boolean OR a.secret_encrypted NOT LIKE 'legacyhex$%')
    AND (u.role IN ('CS LINE','KAPTEN KASIR') OR (
     c.visibility<>'managers' AND (a.audience='all' OR (a.audience='owner' AND a.owner_id=u.id))
     AND EXISTS(SELECT 1 FROM attendance t WHERE t.staff_id=u.id AND t.clock_out IS NULL AND t.clock_in>now()-interval '16 hours')
    ))
  ), approved AS (
   UPDATE otp_requests r SET status='approved',decided_by=e.approver,decided_at=now(),
          expires_at=e.cycle_end,auto_approve_pending=false
   FROM eligible e WHERE r.id=e.id AND r.status='pending'
    AND e.cycle_end>greatest(now(),to_timestamp($3::double precision/1000))+interval '10 seconds'
   RETURNING r.id,r.decided_by
  )
  INSERT INTO audit_log(id,staff_id,action)
  SELECT gen_random_uuid(),decided_by,'request.auto-approved:'||id::text FROM approved`,
  [user.id,managers.includes(user.role),Date.now(),!!env.LEGACY_OTP_ENCRYPTION_KEY]);
 }
 const isManager=managers.includes(user.role),rawVersion=m==='POST'?b.version:url.searchParams.get('version');
 const clientVersion=typeof rawVersion==='string'&&/^[a-f0-9]{32}$/.test(rawVersion)?rawVersion:'';
 // Hash the authorized payload in PostgreSQL, so unchanged lists are not repeatedly sent to the Worker.
 const [result]=await query(`WITH request_rows AS (
  SELECT * FROM otp_requests WHERE
    ($2::boolean AND (status='pending' AND expires_at>now() OR created_at>now()-interval '1 day'))
    OR (NOT $2::boolean AND staff_id=$1 AND requester_hidden_at IS NULL)
 ), lock_rows AS (
  SELECT account_id,max(expires_at) AS expires_at FROM otp_requests
  WHERE NOT $2::boolean AND staff_id=$1 AND requester_hidden_at IS NOT NULL AND expires_at>now() GROUP BY account_id
 ), attendance_rows AS (
  SELECT id,staff_id,shift_id,work_date,clock_in,clock_out,late_minutes FROM attendance
  WHERE work_date >= (now() AT TIME ZONE 'Asia/Jakarta')::date-1 AND ($2::boolean OR staff_id=$1)
 ), packed AS (
  SELECT jsonb_build_object('requests',COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY created_at DESC,id DESC) FROM request_rows r),'[]'::jsonb),
   'attendance',COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY clock_in DESC,id DESC) FROM attendance_rows a),'[]'::jsonb),
   'hiddenRequestLocks',COALESCE((SELECT jsonb_agg(to_jsonb(l) ORDER BY account_id) FROM lock_rows l),'[]'::jsonb),
   'background',${backgroundMetaSQL},
   'autoApprove',CASE WHEN $2::boolean THEN COALESCE((SELECT otp_auto_approve_by IS NOT NULL FROM app_setup WHERE singleton),false) ELSE false END) AS payload
 ), versioned AS (SELECT payload,md5(payload::text) AS version FROM packed)
 SELECT version,CASE WHEN version=$3::text THEN NULL ELSE payload END AS payload FROM versioned`,[user.id,isManager,clientVersion]);
 return json(result.payload===null?{version:result.version,unchanged:true,serverTime:new Date().getTime()}:{version:result.version,...result.payload,serverTime:new Date().getTime()});
 }
 if(/^\/api\/requests\/[^/]+\/hide$/.test(p)&&m==='POST'){
  const id=p.split('/')[3];if(!uuid(id))fail('ID tidak valid.');
  const rows=await query(`WITH hidden AS (
    UPDATE otp_requests SET requester_hidden_at=now()
    WHERE id=$1 AND staff_id=$2 AND requester_hidden_at IS NULL RETURNING id
   ), logged AS (
    INSERT INTO audit_log(id,staff_id,action)
    SELECT gen_random_uuid(),$2,'request.hidden:'||id::text FROM hidden
   ) SELECT id FROM otp_requests WHERE id=$1 AND staff_id=$2`,[id,user.id]);
  if(!rows.length)fail('Request tidak ditemukan.',404);
  return json({ok:true});
 }
 if(p==='/api/requests/history'&&m==='GET'){
  admin();
  const offset=Number(url.searchParams.get('offset')||0);
  if(!Number.isSafeInteger(offset)||offset<0)fail('Halaman tidak valid.');
  const [result]=await query(`WITH page AS (
   SELECT r.id,r.created_at,r.expires_at,r.status,u.name,a.label
   FROM otp_requests r JOIN staff u ON u.id=r.staff_id JOIN otp_accounts a ON a.id=r.account_id
   ORDER BY r.created_at DESC,r.id DESC LIMIT 50 OFFSET $1
  ) SELECT (SELECT count(*)::integer FROM otp_requests) AS total,
   COALESCE(jsonb_agg(to_jsonb(page) ORDER BY page.created_at DESC,page.id DESC),'[]'::jsonb) AS rows FROM page`,[offset]);
  return json({...result,hasMore:offset+result.rows.length<result.total});
 }
 if(p==='/api/requests/history'&&m==='DELETE'){
  admin();
  const {from,to}=b??{};
  if(!validLeaveDates(from,to)||from<'0001-01-01')fail('Pilih tanggal awal dan akhir yang valid.');
  const [result]=await query(`WITH removed AS (
   DELETE FROM otp_requests
   WHERE created_at>=($1::date::timestamp AT TIME ZONE 'Asia/Jakarta')
    AND created_at<(($2::date+1)::timestamp AT TIME ZONE 'Asia/Jakarta')
   RETURNING id
  ), totals AS (SELECT count(*)::integer AS deleted FROM removed), logged AS (
   INSERT INTO audit_log(id,staff_id,action)
   SELECT gen_random_uuid(),$3,'request.deleted-range:'||$1::date::text||':'||$2::date::text||':'||deleted::text
   FROM totals WHERE deleted>0
  ) SELECT deleted FROM totals`,[from,to,user.id]);
  return json({ok:true,deleted:result.deleted});
 }
 if(/^\/api\/requests\/[^/]+$/.test(p)&&m==='DELETE'){
  admin();const id=p.split('/')[3];if(!uuid(id))fail('ID request tidak valid.');
  const rows=await query(`WITH removed AS (DELETE FROM otp_requests WHERE id=$1 RETURNING id)
   INSERT INTO audit_log(id,staff_id,action)
   SELECT gen_random_uuid(),$2,'request.deleted:'||id::text FROM removed RETURNING id`,[id,user.id]);
  if(!rows.length)fail('Request tidak ditemukan.',404);
  return json({ok:true});
 }
 if(p==='/api/requests'&&m==='POST'){
  if(!uuid(b.account_id))fail('Akun OTP tidak valid.');await limit('otp:'+user.id);
  const [account]=await query(`SELECT a.id,a.secret_encrypted,${chatNumber} AS chat_number FROM otp_accounts a JOIN categories c ON c.id=a.category_id WHERE a.id=$1 AND a.active=true AND c.deleted_at IS NULL AND($3::boolean OR (c.visibility<>'managers' AND ((a.audience='owner' AND a.owner_id=$2) OR a.audience='all')))`,[b.account_id,user.id,managers.includes(user.role)]);if(!account)fail('Akun tidak tersedia.',404);if(isLegacySecret(account.secret_encrypted)&&!env.LEGACY_OTP_ENCRYPTION_KEY)fail('OTP lama menunggu kunci enkripsi dari aplikasi sebelumnya.',503);
  if(!managers.includes(user.role)){const activeAtt=await query("SELECT id FROM attendance WHERE staff_id=$1 AND clock_out IS NULL AND clock_in>now()-interval '16 hours'",[user.id]);if(!activeAtt.length)fail('Clock In terlebih dahulu sebelum meminta OTP.');}
  const [, , , created]=await sql.transaction([
   sql.query(account.chat_number>0?'SELECT pg_advisory_xact_lock(80504129)':'SELECT 1'),
   sql.query('SELECT id FROM staff WHERE id=$1 FOR NO KEY UPDATE',[user.id]),
   sql.query("UPDATE otp_requests SET status='expired' WHERE staff_id=$1 AND status IN ('pending','approved') AND expires_at<=now()",[user.id]),
   sql.query(`WITH settings AS (
    SELECT (SELECT otp_auto_approve_by FROM app_setup WHERE singleton) AS approver,
           to_timestamp((floor(($4::double precision/1000)/period)+1)*period) AS cycle_end
    FROM otp_accounts WHERE id=$3
   ), conflicts AS (
    SELECT DISTINCT u.name,${chatNumber} AS number,r.staff_id=$2 AS own
    FROM otp_requests r JOIN otp_accounts a ON a.id=r.account_id JOIN staff u ON u.id=r.staff_id
    WHERE $6::integer>0 AND NOT $7::boolean
     AND r.created_at>=date_trunc('day',now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta'
     AND ${liveChatRequest}
     AND ((r.staff_id=$2 AND ${chatNumber}>0 AND ${chatNumber}<>$6)
       OR (r.staff_id<>$2 AND ${chatNumber}=$6))
   ), inserted AS (
    INSERT INTO otp_requests(id,staff_id,account_id,status,expires_at,decided_by,decided_at,auto_approve_pending)
    SELECT $1,$2,$3,CASE WHEN eligible THEN 'approved' ELSE 'pending' END,
           CASE WHEN eligible THEN cycle_end ELSE now()+interval '5 minutes' END,
           CASE WHEN eligible THEN approver END,CASE WHEN eligible THEN now() END,approver IS NOT NULL AND NOT eligible
    FROM (SELECT *,approver IS NOT NULL AND cycle_end>greatest(now(),to_timestamp($4::double precision/1000))+interval '10 seconds' AS eligible FROM settings) s
    WHERE NOT EXISTS(SELECT 1 FROM conflicts) AND (($5::boolean AND approver IS NULL) OR NOT EXISTS(
     SELECT 1 FROM otp_requests WHERE staff_id=$2 AND account_id=$3 AND expires_at>now()
      AND (NOT $5::boolean OR status IN ('pending','approved'))
    ))
    ON CONFLICT DO NOTHING RETURNING id,status,decided_by
   ), logged AS (
    INSERT INTO audit_log(id,staff_id,action)
    SELECT gen_random_uuid(),decided_by,'request.auto-approved:'||id::text FROM inserted WHERE status='approved'
    ) SELECT (SELECT status FROM inserted) AS status,
    (SELECT jsonb_agg(jsonb_build_object('name',name,'number',number,'own',own) ORDER BY number,name) FROM conflicts) AS warnings
   `,[crypto.randomUUID(),user.id,b.account_id,Date.now(),managers.includes(user.role),account.chat_number,b.confirm_live_chat===true])
  ]);
  if(created[0]?.warnings?.length)return json({status: 'confirmation_required',number:account.chat_number,warnings:created[0].warnings});
  return json({ok:true,status:created[0]?.status??null});
 }
 if(/^\/api\/requests\/[^/]+\/decision$/.test(p)&&m==='POST'){
  admin();const id=p.split('/')[3];if(!uuid(id)||!['approved','rejected'].includes(b.status))fail('Keputusan tidak valid.');
  const r=await query("UPDATE otp_requests r SET status=$1,decided_by=$2,decided_at=now(),expires_at=to_timestamp((floor(extract(epoch from now())/a.period)+1)*a.period) FROM otp_accounts a JOIN categories c ON c.id=a.category_id,staff u WHERE r.account_id=a.id AND u.id=r.staff_id AND a.active=true AND c.deleted_at IS NULL AND u.active=true AND(u.role IN ('CS LINE','KAPTEN KASIR') OR (c.visibility<>'managers' AND ((a.audience='owner' AND a.owner_id=r.staff_id) OR a.audience='all'))) AND r.id=$3 AND r.status='pending' AND r.expires_at>now() AND($1<>'approved' OR ($4::boolean OR a.secret_encrypted NOT LIKE 'legacyhex$%')) AND($1<>'approved' OR (floor(extract(epoch from now())/a.period)+1)*a.period-extract(epoch from now())>10) RETURNING r.id",[b.status,user.id,id,!!env.LEGACY_OTP_ENCRYPTION_KEY]);if(!r.length)fail('Request sudah diproses/kedaluwarsa, atau OTP tersisa 10 detik atau kurang. Tunggu kode baru sebelum approval.',409);await audit(user,'request.'+b.status+':'+id);return json({ok:true});
 }
 if(/^\/api\/requests\/[^/]+\/code$/.test(p)&&m==='GET'){
  const id=p.split('/')[3];if(!uuid(id))fail('ID tidak valid.');
  const [row]=await query("SELECT a.secret_encrypted,a.algorithm,a.digits,a.period,r.expires_at FROM otp_requests r JOIN otp_accounts a ON a.id=r.account_id JOIN categories c ON c.id=a.category_id WHERE r.id=$1 AND r.staff_id=$2 AND r.status='approved' AND r.expires_at>now() AND a.active=true AND c.deleted_at IS NULL AND($3::boolean OR (c.visibility<>'managers' AND ((a.audience='owner' AND a.owner_id=$2) OR a.audience='all')))",[id,user.id,managers.includes(user.role)]);
  if(!row)fail('Kode belum diizinkan, tidak tersedia untuk akun Anda, atau izin kedaluwarsa.',403);
  const now=Date.now(),stepEnd=(Math.floor(now/1000/row.period)+1)*row.period*1000,expiresAt=Math.min(stepEnd,new Date(row.expires_at).getTime());
  const code=await totp(await decryptStoredSecret(row.secret_encrypted,env),{...row,time:now});
  const issued=await query(`WITH allowed AS (
   UPDATE otp_requests SET expires_at=LEAST(expires_at,to_timestamp($1))
   WHERE id=$2 AND staff_id=$3 AND status='approved'
    AND expires_at>now() AND to_timestamp($1)>now() RETURNING id
  )
  INSERT INTO audit_log(id,staff_id,action)
  SELECT gen_random_uuid(),$3,'otp.viewed:'||id::text FROM allowed RETURNING id`,[expiresAt/1000,id,user.id]);
  if(!issued.length)fail('Izin OTP sudah kedaluwarsa atau tidak tersedia.',403);
  return json({code,remaining:Math.max(0,Math.ceil((expiresAt-now)/1000)),expiresAt});
 }
 if(p==='/api/recap'&&m==='GET'){
  admin();const from=url.searchParams.get('from'),to=url.searchParams.get('to');if(!/^\d{4}-\d{2}-\d{2}$/.test(from||'')||!/^\d{4}-\d{2}-\d{2}$/.test(to||'')||from>to||(new Date(to)-new Date(from))>93*86400000)fail('Rentang tanggal maksimal 93 hari.');
  return json(await query('SELECT a.*,u.name,u.role,s.name shift_name FROM attendance a JOIN staff u ON u.id=a.staff_id JOIN shifts s ON s.id=a.shift_id WHERE work_date BETWEEN $1 AND $2 ORDER BY a.clock_in DESC,a.id',[from,to]));
 }
 fail('Endpoint tidak ditemukan.',404);
}
export default {async fetch(request,env){
 const p=new URL(request.url).pathname;
 if(!p.startsWith('/api/'))return env.ASSETS.fetch(request);
 const hyperdrive=env.HYPERDRIVE;
 const connectionString=hyperdrive?.connectionString||env.DATABASE_URL;
 if(p==='/api/health')return json({configured:!!connectionString,service:'WDBOS'});
 if(!connectionString)return json({error:'Database Supabase belum dihubungkan.',code:'NOT_CONFIGURED'},503);
 let database;
 try {
  database=createPostgres(connectionString,{ca:env.DATABASE_CA_CERT,hyperdrive:!!hyperdrive?.connectionString});
  return await api(request,env,schemaClient(database,env.DB_SCHEMA||'otp_dashboard'));
 }catch(e){
  const status=e.status||(e.code==='40001'?409:e.code==='23505'?409:e.code==='23503'?400:500);
  const errorCode=typeof e.code==='string'&&/^[A-Z0-9_]{2,40}$/.test(e.code)?e.code:e instanceof TypeError?'TYPE_ERROR':'INTERNAL';
  if(status===500)console.error(JSON.stringify({message:'api_error',path:p,code:errorCode}));
  return json({error:e.status?e.message:e.code==='40001'?'Jadwal sedang diubah oleh pengguna lain. Muat ulang dan coba lagi.':e.code==='23505'?'Data sudah digunakan.':e.code==='23503'?'Data masih digunakan atau referensi tidak tersedia.':'Server mengalami kendala. Periksa konfigurasi database dan log. (Kode: '+errorCode+')'},status);
 }finally{
  if(database)try{await database.close();}catch{console.error('database_close_error');}
 }
}};

