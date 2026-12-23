// Fixed allowlist: client inputs are never interpolated into table names or SQL.
const cutoff="($1::date::timestamp AT TIME ZONE 'Asia/Jakarta')";
export const cleanupScopes=Object.freeze({
 'requests':{table:'otp_requests',date:true,where:`t.created_at < ${cutoff} AND NOT (t.status IN ('pending','approved') AND t.expires_at>now())`},
 'recap':{table:'attendance',date:true,where:'t.work_date < $1::date'},
 'leaves':{table:'staff_leaves',date:true,where:"t.end_date < $1::date OR t.cancelled_at < "+cutoff},
 'permissions':{table:'staff_permissions',date:true,where:`t.ended_at IS NOT NULL AND t.started_at < ${cutoff}`},
 'audit':{table:'audit_log',snapshot:true,where:`t.created_at <= $1::timestamptz AND NOT EXISTS (SELECT 1 FROM staff_leaves l WHERE t.action='leave.shift-released:'||l.id::text)
 AND NOT EXISTS (SELECT 1 FROM otp_requests r WHERE t.action='otp.viewed:'||r.id::text)`}
});
export function inventoryQuery(){
 const entries=Object.entries(cleanupScopes);
 return entries.map(([id,scope])=>`SELECT '${id}'::text AS id,'${scope.table}'::text AS table_name,q.total,q.eligible FROM (${scopeCount(scope.snapshot?{...scope,where:scope.where.replace('$1','$2')}:scope)}) q`).join(" UNION ALL ");
}
export function scopeCount(scope){
 return `SELECT count(*)::integer AS total,count(*) FILTER (WHERE ${scope.where})::integer AS eligible FROM ${scope.table} t`;
}
export function scopeDelete(scope){
 // Count check in the same statement as deletion. If the preview is stale, delete nothing.
 const key='id';
 const offset=2;
 return `WITH eligible AS MATERIALIZED (SELECT t.${key} AS k FROM ${scope.table} t WHERE ${scope.where} FOR UPDATE),
 totals AS (SELECT count(*)::integer AS expected FROM eligible),
 removed AS (DELETE FROM ${scope.table} t USING eligible e, totals n
 WHERE t.${key}=e.k AND n.expected=$${offset}::integer RETURNING t.${key}),
 logged AS (INSERT INTO audit_log(id,staff_id,action)
 SELECT gen_random_uuid(),$${offset+1},$${offset+2}||':'||count(*)::text FROM removed HAVING count(*)>0)
 SELECT (SELECT count(*)::integer FROM removed) AS deleted,expected FROM totals`;
}
