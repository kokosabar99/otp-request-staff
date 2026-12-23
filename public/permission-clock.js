// Clock is derived from persisted timestamps, never from a decrementing counter.
export function permissionSeconds(permission, now=Date.now()){
 const start=new Date(permission.started_at).getTime();
 const end=permission.ended_at?new Date(permission.ended_at).getTime():now;
 const elapsed=Math.max(0,Math.floor((end-start)/1000));
 const difference=start+Number(permission.max_minutes)*60000-end;
 const remaining=difference<0?Math.floor(difference/1000):Math.ceil(difference/1000);
 return {elapsed,remaining,overdue:difference<0};
}
export function formatPermissionSeconds(seconds){
 const s=Math.max(0,Math.floor(seconds));
 return [Math.floor(s/3600),Math.floor(s%3600/60),s%60].map(v=>String(v).padStart(2,'0')).join(':');
}
