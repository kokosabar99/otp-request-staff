// Fixed allowlist: client inputs are never interpolated into table names or SQL.
const cutoff="($1::date::timestamp AT TIME ZONE 'Asia/Jakarta')";
export const cleanupScopes=Object.freeze({
 'requests':{table:'otp_requests',date:true,where:`t.created_at < ${cutoff} AND NOT (t.status IN ('pending','approved') AND t.expires_at>now())`},
 'recap':{table:'attendance',date:true,where:'t.work_date < $1::date'},
 'leaves':{table:'staff_leaves',date:true,where:"t.end_date < $1::date OR t.cancelled_at < "+cutoff},
 'audit':{table:'audit_log',snapshot:true,where:`t.created_at <= $1::timestamptz AND NOT EXISTS (SELECT 1 FROM staff_leaves l WHERE t.action='leave.shift-released:'||l.id::text)
 AND NOT EXISTS (SELECT 1 FROM otp_requests r WHERE t.action='otp.viewed:'||r.id::text)`},
 'sessions':{table:'sessions',where:'t.expires_at<=now()'},
 'login-limits':{table:'login_limits',where:"t.window_start < now()-interval '1 day'"},
 'inactive-accounts':{table:'otp_accounts',where:'NOT t.active AND NOT EXISTS (SELECT 1 FROM otp_requests r WHERE r.account_id=t.id)'},
 'archived-categories':{table:'categories',where:'t.deleted_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM otp_accounts a WHERE a.category_id=t.id)'},
 'inactive-shifts':{table:'shifts',where:`NOT t.active AND NOT EXISTS (SELECT 1 FROM staff s WHERE s.shift_id=t.id)
 AND NOT EXISTS (SELECT 1 FROM whitelist w WHERE w.shift_id=t.id)
 AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.shift_id=t.id)`}
});
export const inventoryTables=['otp_requests','attendance','staff_leaves','audit_log','sessions','login_limits','otp_accounts','categories','shifts','staff','whitelist','pk_notes','pk_categories','app_setup','dashboard_background'];
export function inventoryQuery(){
 const entries=Object.entries(cleanupScopes),other=inventoryTables.filter(t=>!entries.some(([,scope])=>scope.table===t));
 const counts=entries.map(([id,scope])=>`SELECT '${id}'::text AS id,'${scope.table}'::text AS table_name,q.total,q.eligible FROM (${scopeCount(scope.snapshot?{...scope,where:scope.where.replace('$1','$2')}:scope)}) q`);
 return [...counts,...other.map(t=>`SELECT '${t}','${t}',count(*)::integer,0::integer FROM ${t}`),
  "SELECT 'archived-staff','staff',count(*)::integer,0::integer FROM staff WHERE archived_at IS NOT NULL"].join(" UNION ALL ");
}
export function scopeCount(scope){
 return `SELECT count(*)::integer AS total,count(*) FILTER (WHERE ${scope.where})::integer AS eligible FROM ${scope.table} t`;
}
export function scopeDelete(scope){
 // Count check in the same statement as deletion. If the preview is stale, delete nothing.
 const key=scope.table==='sessions'?'token_hash':scope.table==='login_limits'?'key':'id';
 const offset=scope.date||scope.snapshot?2:1;
 return `WITH eligible AS MATERIALIZED (SELECT t.${key} AS k FROM ${scope.table} t WHERE ${scope.where} FOR UPDATE),
 totals AS (SELECT count(*)::integer AS expected FROM eligible),
 removed AS (DELETE FROM ${scope.table} t USING eligible e, totals n
 WHERE t.${key}=e.k AND n.expected=$${offset}::integer RETURNING t.${key}),
 logged AS (INSERT INTO audit_log(id,staff_id,action)
 SELECT gen_random_uuid(),$${offset+1},$${offset+2}||':'||count(*)::text FROM removed HAVING count(*)>0)
 SELECT (SELECT count(*)::integer FROM removed) AS deleted,expected FROM totals`;
}
