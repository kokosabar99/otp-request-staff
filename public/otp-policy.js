export const MANAGER_ROLES=['CS LINE','KAPTEN KASIR'];
export const STAFF_ROLES=['CS LC','KASIR'];
export function isManager(user){return MANAGER_ROLES.includes(user?.role);}
export function canSeeAccount(user,account,category){return isManager(user)||!!user&&(category?.visibility!=='managers'&&account.audience!=='managers'&&(account.all_staff===true||account.owner_id===user.id));}
export function hasClockIn(user,attendance,now=Date.now()){return attendance.some(a=>a.staff_id===user.id&&!a.clock_out&&new Date(a.clock_in).getTime()>now-16*3600000);}
export function mayRequest(user,attendance,now=Date.now()){return isManager(user)||hasClockIn(user,attendance,now);}
