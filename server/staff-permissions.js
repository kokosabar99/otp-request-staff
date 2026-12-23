// All mutations serialize under one transaction-scoped lock. The next SQL
// statement runs AFTER acquiring the lock, with READ COMMITTED visibility.
const roles=['CS LINE','KAPTEN KASIR','CS LC','KASIR'];
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const json=data=>Response.json(data,{headers:{'Cache-Control':'no-store'}});
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
// Count a permission on its start date, using midnight-to-midnight WIB.
const wibStart="(date_trunc('day',statement_timestamp() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta')";
const wibNext="((date_trunc('day',statement_timestamp() AT TIME ZONE 'Asia/Jakarta') + interval '1 day') AT TIME ZONE 'Asia/Jakarta')";
const wibDate="(statement_timestamp() AT TIME ZONE 'Asia/Jakarta')::date";
const dailyCount=staffId=>`((SELECT count(*)::int FROM staff_permissions d WHERE d.staff_id=${staffId} AND d.started_at>=${wibStart} AND d.started_at<${wibNext}) + COALESCE((SELECT deleted_count FROM staff_permission_deleted_daily c WHERE c.staff_id=${staffId} AND c.work_date=${wibDate}),0))`;
const nameOf=v=>{
 if(typeof v!=='string'||!v.trim()||v.trim().length>80)fail('Nama jenis izin wajib diisi (maksimal 80 karakter).');
 return v.trim().replace(/\s+/g,' ');
};

export async function handleStaffPermissions(request,sql,user,admin,b){
 const p=new URL(request.url).pathname,m=request.method;
 const isManager=['CS LINE','KAPTEN KASIR'].includes(user.role);
 const q=(sqlText,params=[])=>sql.query(sqlText,params);
 const write=async(...queries)=>{
  const [, ...results]=await sql.transaction([q('SELECT pg_advisory_xact_lock(80504130)'),...queries],{isolationLevel:'Read Committed'});
  return results;
 };
 try{
  if(p==='/api/permissions'&&m==='GET'){
   const all=isManager&&new URL(request.url).searchParams.get('scope')!=='self';
   const [rules,types,active,history,daily]=await sql.transaction([
    q(`SELECT r.role,r.max_concurrent,r.max_minutes,r.max_daily,
      (SELECT count(*)::int FROM staff_permissions p WHERE p.role=r.role AND p.ended_at IS NULL) AS occupied
      FROM staff_permission_rules r WHERE $1::boolean OR r.role=$2 ORDER BY r.role`,[all,user.role]),
    q('SELECT id,name,active FROM staff_permission_types WHERE active OR $1::boolean ORDER BY lower(name),id',[all]),
    q('SELECT id,staff_id,staff_name,role,type_name,max_minutes,started_at FROM staff_permissions WHERE ended_at IS NULL ORDER BY started_at,id'),
    q('SELECT * FROM staff_permissions WHERE ended_at IS NOT NULL AND ($1::boolean OR staff_id=$2) ORDER BY started_at DESC,id LIMIT 100',[all,user.id]),
    q(`SELECT ${dailyCount('$1')} AS used,to_char(statement_timestamp() AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD') AS date`,[user.id])
   ],{readOnly:true,isolationLevel:'Repeatable Read'});
   return json({rules,types,active,history,daily:daily[0],serverTime:Date.now()});
  }
  if(p==='/api/permissions/history'&&m==='GET'){
   admin();
   const offset=Number(new URL(request.url).searchParams.get('offset')||0);
   if(!integer(offset,0,10000000))fail('Halaman riwayat tidak valid.');
   const [rows,counts]=await sql.transaction([
    q('SELECT * FROM staff_permissions WHERE ended_at IS NOT NULL ORDER BY started_at DESC,id LIMIT 50 OFFSET $1',[offset]),
    q('SELECT count(*)::int AS total FROM staff_permissions WHERE ended_at IS NOT NULL')
   ],{readOnly:true,isolationLevel:'Repeatable Read'});
   return json({rows,total:counts[0].total});
  }
  const historyItem=p.match(/^\/api\/permissions\/history\/([^/]+)$/);
  if(historyItem&&m==='DELETE'){
   admin();
   if(!uuid(historyItem[1])||b?.confirm!==true)fail('ID izin atau konfirmasi penghapusan tidak valid.');
   const [rows]=await write(q(`WITH removed AS (
    DELETE FROM staff_permissions WHERE id=$1 AND ended_at IS NOT NULL
    RETURNING staff_id,started_at
   ), counted AS (
    INSERT INTO staff_permission_deleted_daily AS c(staff_id,work_date,deleted_count)
    SELECT staff_id,(started_at AT TIME ZONE 'Asia/Jakarta')::date,1 FROM removed
    WHERE started_at>=${wibStart} AND started_at<${wibNext}
    ON CONFLICT(staff_id,work_date) DO UPDATE SET deleted_count=c.deleted_count+1
   ), logged AS (
    INSERT INTO audit_log(id,staff_id,action)
    SELECT gen_random_uuid(),$2,'maintenance.deleted:permissions:1' FROM removed
   ) SELECT count(*)::int AS deleted FROM removed`,[historyItem[1],user.id]));
   if(!rows[0]?.deleted)fail('Riwayat tidak ditemukan atau izin masih aktif.',409);
   return json({ok:true,deleted:rows[0].deleted});
  }
  if(p==='/api/permissions/start'&&m==='POST'){
   if(!uuid(b?.type_id))fail('Pilih jenis izin terlebih dahulu.');
   const [rows]=await write(q(`WITH candidate AS (
     SELECT s.id AS staff_id,s.name AS staff_name,s.role,r.max_minutes,r.max_concurrent,r.max_daily,
            ${dailyCount('s.id')} AS daily_used,t.id AS type_id,t.name AS type_name
     FROM staff s JOIN staff_permission_rules r ON r.role=s.role
     CROSS JOIN staff_permission_types t
     WHERE s.id=$2 AND s.active AND t.id=$3 AND t.active
    ), inserted AS (
     INSERT INTO staff_permissions(id,staff_id,staff_name,role,type_id,type_name,max_minutes)
     SELECT $1,c.staff_id,c.staff_name,c.role,c.type_id,c.type_name,c.max_minutes FROM candidate c
     WHERE NOT EXISTS (SELECT 1 FROM staff_permissions x WHERE x.staff_id=c.staff_id AND x.ended_at IS NULL)
       AND (SELECT count(*) FROM staff_permissions x WHERE x.role=c.role AND x.ended_at IS NULL)<c.max_concurrent
       AND (c.max_daily=0 OR c.daily_used<c.max_daily)
     ON CONFLICT DO NOTHING RETURNING *
    ) SELECT (SELECT to_jsonb(i) FROM inserted i) AS permission,
        (SELECT max_daily>0 AND daily_used>=max_daily FROM candidate) AS daily_exhausted`,[crypto.randomUUID(),user.id,b.type_id]));
   if(rows[0]?.daily_exhausted&&!rows[0]?.permission)fail('Jatah izin harian Anda telah habis. Izin baru tersedia kembali besok pukul 00:00 WIB.',409);
   if(!rows[0]?.permission)fail('Tidak dapat mulai izin. Kuota role penuh/nonaktif, jenis izin tidak tersedia, atau Anda masih dalam izin.',409);
   return json({ok:true,permission:rows[0].permission});
  }
  const end=p.match(/^\/api\/permissions\/([^/]+)\/end$/);
  if(end&&m==='POST'){
   const id=end[1];
   if(!uuid(id))fail('ID izin tidak valid.');
   const [rows]=await write(q(`UPDATE staff_permissions SET ended_at=greatest(statement_timestamp(),started_at),
     ended_by=$2,ended_by_name=$3 WHERE id=$1 AND ended_at IS NULL
     AND (staff_id=$2 OR $4::boolean) RETURNING *`,[id,user.id,user.name,isManager]));
   if(!rows.length)fail('Izin tidak aktif atau tidak dapat diakses.',409);
   return json({ok:true,permission:rows[0]});
  }
  if(p==='/api/permissions/rules'&&m==='PUT'){
   admin();
   if(!roles.includes(b?.role)||!integer(b.max_concurrent,0,500)||!integer(b.max_minutes,1,240)||(b.max_daily!==undefined&&!integer(b.max_daily,0,100)))
    fail('Kuota harus 0–500 orang, durasi 1–240 menit, dan jatah harian 0–100 kali (0 tanpa batas).');
   const [rows]=await write(q('UPDATE staff_permission_rules SET max_concurrent=$2,max_minutes=$3,max_daily=COALESCE($4::integer,max_daily) WHERE role=$1 RETURNING role',[b.role,b.max_concurrent,b.max_minutes,b.max_daily??null]));
   if(!rows.length)fail('Role tidak tersedia.',404);
   return json({ok:true});
  }
  if(p==='/api/permissions/types'&&m==='POST'){
   admin();
   const name=nameOf(b?.name);
   await write(q('INSERT INTO staff_permission_types(id,name) VALUES($1,$2)',[crypto.randomUUID(),name]));
   return json({ok:true});
  }
  const type=p.match(/^\/api\/permissions\/types\/([^/]+)$/);
  if(type&&m==='PUT'){
   admin();
   if(!uuid(type[1])||typeof b?.active!=='boolean')fail('Jenis izin tidak valid.');
   const name=nameOf(b.name);
   const [rows]=await write(q('UPDATE staff_permission_types SET name=$2,active=$3 WHERE id=$1 RETURNING id',[type[1],name,b.active]));
   if(!rows.length)fail('Jenis izin tidak ditemukan.',404);
   return json({ok:true});
  }
  fail('Endpoint izin tidak ditemukan.',404);
 }catch(e){
  if(e.code==='42P01'||e.code==='42703')fail('Fitur IZIN belum dimigrasikan. Jalankan SQL migrasi staff-permissions terlebih dahulu.',503);
  if(e.code==='23505')fail('Nama jenis izin sudah digunakan.',409);
  throw e;
 }
}
