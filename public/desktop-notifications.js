const MANAGERS=['CS LINE','KAPTEN KASIR'];
// No OTP codes or secrets are included in operating-system notifications.
export function createRequestNotifier({NotificationClass=globalThis.Notification,schedule=setTimeout,cancel=clearTimeout,now=()=>Date.now(),onClick=()=>{},storage}={}){
 let userId='',seen=new Set();const active=new Map();
 const closeAll=()=>{for(const [notification,timer]of active){cancel(timer);notification.close();}active.clear();};
 const persist=()=>{try{storage?.setItem('otp-notified:'+userId,JSON.stringify([...seen].slice(-1000)));}catch{}};
 const show=(title,body,tag)=>{
  if(!NotificationClass||NotificationClass.permission!=='granted')return false;
  try{
   const notification=new NotificationClass(title,{body,tag,icon:'/otp-request-logo.svg',requireInteraction:true});
   const timer=schedule(()=>{active.delete(notification);notification.close();},10000);active.set(notification,timer);
   notification.onclose=()=>{cancel(timer);active.delete(notification);};
   notification.onclick=()=>{notification.close();cancel(timer);active.delete(notification);onClick();};
   return true;
  }catch{return false;}
 };
 const sync=snapshot=>{
  if(!snapshot?.user||!MANAGERS.includes(snapshot.user.role)){closeAll();userId='';seen.clear();return;}
  const requests=snapshot.requests||[],switching=userId!==snapshot.user.id;
  if(switching){closeAll();userId=snapshot.user.id;try{seen=new Set(JSON.parse(storage?.getItem('otp-notified:'+userId)||'[]'));}catch{seen=new Set();}}
  for(const r of requests){
   if(seen.has(r.id))continue;seen.add(r.id);
   if(switching||r.status!=='pending'||new Date(r.expires_at).getTime()<=now())continue;
   const staff=snapshot.staff?.find(s=>s.id===r.staff_id)?.name||'Staff',account=snapshot.accounts?.find(a=>a.id===r.account_id)?.label||'Akun OTP';
   show('OTP Request • '+staff,account+' — menunggu persetujuan.','otp-request:'+r.id);
  }
  persist();
 };
 const enable=async()=>{
  if(!NotificationClass)return 'unsupported';
  try{const permission=await NotificationClass.requestPermission();if(permission==='granted')show('OTP Request • Notifikasi aktif','Request OTP baru akan muncul di sini. Notifikasi ditutup otomatis dalam 10 detik.','otp-notifications-enabled');return permission;}catch{return 'unsupported';}
 };
 return {sync,enable,reset(){closeAll();userId='';seen.clear();}};
}
