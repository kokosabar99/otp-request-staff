import {permissionSeconds,formatPermissionSeconds} from './permission-clock.js';
import {createThemeMusic} from './theme-music.js';
import {installButtonFeedback} from './ui-feedback.js';
installButtonFeedback(document,window);
import {installPwa} from './pwa.js';
import {buildMigrationBatches,decodeMigrationUri} from './otp-migration.js';
import {buildOtpAuthUri,qrExportDocument,svgImageUrl} from './otp-export.js';
import {createRequestNotifier} from './desktop-notifications.js';
import {shiftWindow,shiftTime,wibTime,attendanceLateMinutes,attendanceCycleDay,isCurrentAttendance} from './attendance-rules.js';
import { canSeeAccount, mayRequest } from './otp-policy.js';
import { parseOtpUri, readQrFile, clipboardImage, readQrFrame } from './qr-import.js';
import {readRecoveryFile,matchRecoveryAccounts} from './otp-recovery.js';
import { returningTomorrow, dateKey, validLeaveDates, isOnLeave, leaveStatus, rosterStats, attendanceDay } from './leave-rules.js';
const $=s=>document.querySelector(s);
const icons={music:'<path d="M9 18V5l12-2v13M9 9l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/>',musicOff:'<path d="M9 18v-5m0-4V5l12-2v13M9 9l12-2M3 3l18 18"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/>',sliders:'<path d="M4 7h8m4 0h4M4 17h4m4 0h8"/><circle cx="14" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',chat:'<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4v-4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm4 6h8"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',key:'<circle cx="8" cy="9" r="5"/><path d="m12 13 8 8 2-2-2-2 2-2-2-2-2 2"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-13 4h2m4 0h2"/>',list:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v4H9zm0 9h6m-6 4h6"/>',users:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m1-16a3 3 0 0 1 0 6m3 3a6 6 0 0 1 2 4v3"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',moon:'<path d="M21 13a9 9 0 0 1-10-10A9 9 0 1 0 21 13Z"/>',bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-9 12h6"/>',arrow:'<path d="m9 5 7 7-7 7"/>',plus:'<path d="M12 5v14M5 12h14"/>',check:'<path d="m5 12 4 4L19 6"/>',refresh:'<path d="M20 7a9 9 0 1 0 1 9M20 3v5h-5"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',logout:'<path d="M9 4H4v16h5m6-12 5 4-5 4m-7-4h12"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',edit:'<path d="m15 4 5 5-11 11H4v-5Zm-2 2 5 5"/>',trash:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',shield:'<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"/><path d="m8 12 3 3 5-6"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',qr:'<path d="M3 3h6v6H3zm12 0h6v6h-6zM3 15h6v6H3zm12 0h2v2h4v4h-6zm-3-3h3m-3 7v2m7-9h2"/>',inbox:'<path d="M4 4h16l2 15H2Zm-1 9h6l2 3h2l2-3h6"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/>'};
// Recenter asymmetric glyphs by their drawn bounds, retaining the 24-unit scale.
// Equal square containers alone cannot center a path whose coordinates are off-center.
const iconViewBoxes={chat:'0 1 24 24',key:'0.5 0.5 24 24',users:'0 1 24 24',bell:'0 -1 24 24',arrow:'0.5 0 24 24',check:'0 -1 24 24',refresh:'0.38 0.18 24 24',search:'0.5 0.5 24 24',inbox:'0 -0.5 24 24',user:'0 1 24 24'};
const icon=(name,cls='')=>`<svg class="${cls}" viewBox="${Object.hasOwn(iconViewBoxes,name)?iconViewBoxes[name]:'0 0 24 24'}" aria-hidden="true">${icons[name]||icons.grid}</svg>`;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'});
const dateLabel=()=>new Date().toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'});
const time=t=>t?wibTime(t):'—';
const fullTime=()=>wibTime(new Date());
const pill=(text,type='')=>`<span class="pill ${type}">${esc(text)}</span>`;
const roleOrder=['CS LINE','KAPTEN KASIR','CS LC','KASIR'];
const byRole=(a,b)=>(roleOrder.includes(a.role)?roleOrder.indexOf(a.role):99)-(roleOrder.includes(b.role)?roleOrder.indexOf(b.role):99);
const rolePill=r=>pill(r,['KAPTEN KASIR','CS LINE'].includes(r)?'gold':'');
const btn=(text,action,kind='',ico='')=>`<button class="btn ${kind}" data-action="${action}">${ico?icon(ico):''}${text}</button>`;
const empty=(title,desc='',ico='inbox')=>`<div class="empty"><div class="empty-icon">${icon(ico)}</div><strong>${esc(title)}</strong>${esc(desc)}</div>`;
function passwordEye(visible=false){return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>${visible?'<path d="m3 3 18 18"/>':''}</svg>`;}
const field=(label,name,type='text',value='',extra='')=>{const id='f-'+name,input=`<input id="${id}" name="${name}" type="${type}" value="${esc(value)}" ${extra}>`;return `<div class="field"><label for="${id}">${label}</label>${type==='password'?`<div class="password-input">${input}<button type="button" class="password-toggle" data-password-target="${id}" aria-controls="${id}" aria-label="Tampilkan password" title="Tampilkan password" aria-pressed="false">${passwordEye()}</button></div>`:input}</div>`;};
function togglePassword(button){const input=document.getElementById(button.dataset.passwordTarget);if(!input||input.disabled)return;const visible=input.type==='password';input.type=visible?'text':'password';button.setAttribute('aria-pressed',String(visible));button.setAttribute('aria-label',visible?'Sembunyikan password':'Tampilkan password');button.title=visible?'Sembunyikan password':'Tampilkan password';button.innerHTML=passwordEye(visible);}

let refreshVersion=0,requestSyncVersion='',lastFullAttempt=0,lastRequestAttempt=0,requestFailureCount=0,requestBackoffUntil=0;
let attendanceServerOffset=0;
function acceptAttendanceTime(serverTime){if(Number.isFinite(serverTime))attendanceServerOffset=serverTime-Date.now();}
function attendanceNow(){return new Date(Date.now()+attendanceServerOffset);}
let demo=false,configured=false,state=null,page='dashboard',search='',recap=[],from=today(),to=today(),authMode='login',lastFocus=null,leaveView='current';
const themeMusic=createThemeMusic({storage:{getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)},onChange:updateMusicButton,foreground:!document.hidden&&document.hasFocus?.()!==false});
function syncMusicForeground(){themeMusic.setForeground(!document.hidden&&document.hasFocus?.()!==false);}
document.addEventListener('visibilitychange',syncMusicForeground);
window.addEventListener('blur',()=>themeMusic.setForeground(false));
window.addEventListener('focus',syncMusicForeground);
window.addEventListener('pagehide',()=>themeMusic.setForeground(false));
window.addEventListener('pageshow',syncMusicForeground);
function musicButtonInfo(){
 const {active,status}=themeMusic.snapshot();
 return {active,label:active?'Matikan musik tema':status==='blocked'?'Putar musik tema (ketuk untuk memulai)':status==='unavailable'?'Putar ulang musik tema':'Hidupkan musik tema',glyph:active?'music':'musicOff'};
}
function updateMusicButton(){
 const button=document.querySelector?.('[data-action="theme-music"]');if(!button)return;
 const {active,label,glyph}=musicButtonInfo();
 button.classList?.toggle('music-active',active);button.setAttribute?.('aria-pressed',String(active));button.setAttribute?.('aria-label',label);button.title=label;button.innerHTML=icon(glyph);
}
function themeMusicButton(){
 const {active,label,glyph}=musicButtonInfo();
 return `<button type="button" class="icon-btn theme-music-btn${active?' music-active':''}" data-action="theme-music" title="${label}" aria-label="${label}" aria-pressed="${active}">${icon(glyph)}</button>`;
}

const desktopNotifications=createRequestNotifier({storage:globalThis.localStorage,onClick:()=>{window.focus();if(state&&isAdmin())go('dashboard');}});
const navs=[['dashboard','DASHBOARD','grid'],['otp','KELOLA OTP','key'],['shift','SHIFT','calendar'],['whitelist','WHITELIST','list'],['staff','STAFF','users'],['recap','REKAP','list'],['attendance','ABSENSI','clock'],['permission','IZIN','clock'],['permission-management','KELOLA IZIN','sliders'],['request','REQUEST OTP','key'],['live-chat','LIVE CHAT','chat'],['pk','KUMPULAN PK','list'],['data-management','KELOLA DATA','trash'],['background','BACKGROUND','sliders']];
const TOAST_DURATION=4000;
let toastTimer,toastDeadline=0;
function expireToast(){
 if(!toastDeadline)return;
 clearTimeout(toastTimer);
 const remaining=toastDeadline-Date.now();
 if(remaining>0){toastTimer=setTimeout(expireToast,remaining);return;}
 toastTimer=undefined;toastDeadline=0;
 const node=$('#toast');
 if(node){node.classList.remove('show');node.textContent='';}
}
function toast(t){
 const node=$('#toast');if(!node)return;
 node.textContent=t;node.classList.add('show');
 toastDeadline=Date.now()+TOAST_DURATION;
 expireToast();
}
// Catch up when mobile browsers resume a suspended tab or restore a page.
document.addEventListener('visibilitychange',()=>{if(!document.hidden)expireToast();});
window.addEventListener('focus',expireToast);
window.addEventListener('pageshow',expireToast);
const isManagerRole=role=>['KAPTEN KASIR','CS LINE'].includes(role);
const isAdmin=()=>isManagerRole(state?.user.role);
const staffName=id=>state.staff.find(s=>s.id===id)?.name||(state.archivedStaff||[]).find(s=>s.id===id)?.name||'Staff';
const shiftName=id=>state.shifts.find(s=>s.id===id)?.name||'Belum ada shift';
const accountName=id=>state.accounts.find(s=>s.id===id)?.label||'Akun dinonaktifkan';
function audienceLabel(c){return c?.visibility==='all'?'All Staff':c?.visibility==='managers'?'Khusus CS LINE dan KAPTEN KASIR':'Sesuai nama staff';}
function visibleAccounts(){return state.accounts.filter(a=>canSeeAccount(state.user,a,state.categories.find(c=>c.id===a.category_id)));}
function canUseMenu(id,role){
 if(id==='permission')return true;
 if(id==='permission-management')return isManagerRole(role);
 if(['data-management','background'].includes(id))return isManagerRole(role);
 if(id==='pk')return role==='KASIR'?state?.menuVisibility?.['KASIR:pk']===true:['KAPTEN KASIR','CS LINE','CS LC'].includes(role);
 if(id==='live-chat')return ['KAPTEN KASIR','CS LINE','CS LC'].includes(role);
 return ['KAPTEN KASIR','CS LINE'].includes(role)||['attendance','request','shift'].includes(id);
}
const canDeletePkCategories=role=>state?.menuVisibility?.[role+':pk-category-delete']??isManagerRole(role);
const managerOnlyMenu=id=>['permission-management','background','data-management'].includes(id);
const fixedMenuOff=(id,role)=>managerOnlyMenu(id)&&!isManagerRole(role);
function menuVisible(id,role){
 if(id==='pk-category-delete')return canDeletePkCategories(role);
 if(fixedMenuOff(id,role))return false;
 return state?.menuVisibility?.[role+':'+id]??canUseMenu(id,role);
}
function allowedNav([id]){
 const role=state?.user.role;
 if(!id||fixedMenuOff(id,role)||(id==='pk'&&!canUseMenu(id,role)))return false;
 // An active permission must remain accessible until staff return, even when hidden.
 if(id==='permission'&&state?.ownPermissionActive)return true;
 return state?.isMasterAdmin===true||menuVisible(id,role);
}
function canOpenControlCenter(){return allowedNav(['control-center']);}
function defaultPage(){
 const preferred=isAdmin()?'dashboard':'attendance';
 return allowedNav([preferred])?preferred:navs.find(allowedNav)?.[0]||'';
}
function controlCenter(){
 if(!canOpenControlCenter()||savingMenuVisibility)return;
 const roles=['CS LINE','KAPTEN KASIR','CS LC','KASIR'];
 const rows=[...navs,['pk-category-delete','Hapus Kategori PK'],['control-center','Control Center']].map(([id,label])=>`<tr><th scope="row">${label}</th>${roles.map(role=>{
  const enabled=menuVisible(id,role);
  if(fixedMenuOff(id,role))return '<td><button type="button" class="menu-visibility-switch" role="switch" aria-label="'+label+' untuk '+role+' (khusus pengelola)" aria-checked="false" data-menu="'+id+'" data-role="'+role+'" title="Khusus Kapten Kasir dan CS Line" disabled>OFF</button></td>';
  if(id==='pk-category-delete'&&!isAdmin())return `<td>${enabled?'ON':'OFF'}</td>`;
  return `<td><button type="button" class="menu-visibility-switch" role="switch" aria-label="${label} untuk ${role}" aria-checked="${enabled}" data-action="menu-visibility" data-role="${role}" data-menu="${id}">${enabled?'ON':'OFF'}</button></td>`;
 }).join('')}</tr>`).join('');
 modal('Control Center',`<p class="muted control-center-note">Atur menu yang tampil untuk tiap role. Perubahan langsung tersimpan. Menu khusus pengelola tetap dibatasi. IZIN yang masih aktif tetap dapat diselesaikan meskipun menu dinonaktifkan.</p>
  <div class="control-center-table"><table><thead><tr><th scope="col">Menu</th>${roles.map(role=>`<th scope="col">${role}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`);
 $('#modal-root .modal').classList.add('control-center-modal');
}
let savingMenuVisibility=false;
async function changeMenuVisibility(button){
 if(!canOpenControlCenter()||savingMenuVisibility||!button)return;
 const {role,menu}=button.dataset,userId=state.user.id;
 const enabled=button.getAttribute('aria-checked')!=='true';
 const switches=Array.from($('#modal-root').querySelectorAll('[data-action="menu-visibility"]'));
 savingMenuVisibility=true;
 switches.forEach(control=>control.disabled=true);
 try{
  const result=await api('/menu-visibility','PUT',{role,menu,enabled});
  if(state?.user.id!==userId)return;
  refreshVersion++;
  state.menuVisibility=result.menuVisibility;
  switches.forEach(control=>{
   const visible=menuVisible(control.dataset.menu,control.dataset.role);
   control.setAttribute('aria-checked',visible);
   control.textContent=visible?'ON':'OFF';
  });
  render();
  if(button.isConnected){
   lastFocus=$('[data-action="control-center"]');
   if(!canOpenControlCenter())closeModal();
  }
  toast('Pengaturan menu tersimpan.');
 }finally{
  savingMenuVisibility=false;
  switches.forEach(control=>control.disabled=false);
  if(button.isConnected)button.focus();
 }
}
async function api(path,method='GET',body){const res=await fetch('/api'+path,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin'});let data;try{data=await res.json();}catch{throw new Error('Layanan tidak tersedia.');}if(!res.ok){const e=new Error(data.error||'Permintaan gagal.');e.status=res.status;throw e;}return data;}
let navigationUser=null,recapRequest=0;
function rememberPage(){if(!state)return;try{sessionStorage.setItem('otp-last-page:'+state.user.id,page);}catch{}}
function restorePage(){if(navigationUser===state.user.id)return;navigationUser=state.user.id;recapRequest++;recap=[];from=to=today();let saved='';try{saved=sessionStorage.getItem('otp-last-page:'+state.user.id)||'';}catch{}page=navs.some(n=>n[0]===saved&&allowedNav(n))?saved:defaultPage();if(page==='recap'&&isAdmin())loadRecapRange().catch(e=>toast(e.message));}
let fullRefreshes=0;
async function refresh(silent=false){
 fullRefreshes++;lastFullAttempt=Date.now();
 try{
  const version=++refreshVersion,previous=state,token=previous?.accountsVersion;
  const next=await api('/state'+(token?'?accountsVersion='+encodeURIComponent(token):''));
  if(version!==refreshVersion)return;
  if(next.accounts===null){
   if(!previous||previous.user.id!==next.user.id||previous.accountsVersion!==next.accountsVersion)throw new Error('Data akun perlu dimuat ulang.');
   next.accounts=previous.accounts;
  }
  const oldMenus=JSON.stringify(state?.menuVisibility||{}),wasMaster=state?.isMasterAdmin,wasOwnPermission=!!state?.ownPermissionActive;desktopNotifications.sync(next);state=next;acceptAttendanceTime(next.serverTime);if(previous?.user.id===next.user.id&&(previous?.background?.revision||0)>(next.background?.revision||0))state.background=previous.background;acceptBackground(state.background);requestSyncVersion='';restorePage();
  if(!silent||oldMenus!==JSON.stringify(state.menuVisibility||{})||wasMaster!==state.isMasterAdmin||wasOwnPermission!==!!state.ownPermissionActive)render();
 }finally{fullRefreshes--;}
}

const registrationName=value=>String(value||'').trim().toLocaleLowerCase('id-ID');
async function checkRegistrationName(){
 const form=$('#auth-form');if(authMode!=='register'||!form)return;
 const input=form.querySelector('[name="name"]'),button=form.querySelector('[data-action="check-register-name"]'),status=form.querySelector('#register-name-status'),submit=form.querySelector('[type="submit"]');
 if(!input.reportValidity())return;
 const name=input.value,version=String((Number(form.dataset.nameCheckVersion)||0)+1);form.dataset.nameCheckVersion=version;form.dataset.verifiedName='';submit.disabled=true;button.disabled=true;button.textContent='Memeriksa…';status.textContent='Memeriksa nama di whitelist…';status.style.color='var(--muted)';
 try{
  const result=await api('/register/check-name','POST',{name});
  if(!form.isConnected||form.dataset.nameCheckVersion!==version||registrationName(input.value)!==registrationName(name))return;
  form.dataset.verifiedName=result.eligible?registrationName(name):'';submit.disabled=!result.eligible;status.textContent=result.message;status.style.color=result.eligible?'var(--green)':'var(--red)';
 }catch(err){if(form.isConnected&&form.dataset.nameCheckVersion===version){status.textContent=err.message;status.style.color='var(--red)';}}
 finally{if(form.isConnected){button.disabled=false;button.textContent='Cek nama lengkap';}}
}
document.addEventListener('input',event=>{
 if(authMode!=='register'||event.target.name!=='name'||event.target.form?.id!=='auth-form')return;
 const form=event.target.form;form.dataset.verifiedName='';form.dataset.nameCheckVersion=String((Number(form.dataset.nameCheckVersion)||0)+1);form.querySelector('[type="submit"]').disabled=true;
 const status=form.querySelector('#register-name-status');status.textContent='Nama diubah. Cek nama lengkap kembali sebelum mendaftar.';status.style.color='var(--muted)';
});

function renderAuth(){resetPermissionView();if(state)authTheme=rememberAppearance(state.background);attendanceServerOffset=0;requestSyncVersion='';lastRequestAttempt=0;requestFailureCount=0;requestBackoffUntil=0;pkView=null;navigationUser=null;stopQrCamera();qrImportSession=null;desktopNotifications.reset();forgetOtpCodes();state=null;bgLastCheck=bgLastAttempt=0;clearBackgroundDraft();applyGlobalBackground();$('#app').innerHTML=`<div class="auth-layout"><section class="auth-story"><div class="brand"><img class="brand-logo" src="/otp-request-logo.svg" alt="" width="46" height="46"><div><div class="brand-title">OTP <span>Request</span></div><div class="brand-sub">SECURE ACCESS</div></div></div><div class="auth-stage"><div id="auth-stage-effects" class="season-effects" aria-hidden="true" hidden></div><div class="auth-emblem"><img src="/otp-request-logo.svg" alt="Logo OTP Request" width="224" height="224"></div></div><div class="auth-story-copy"><h1>Satu ruang kerja.<br>Operasional lebih <em>tertata.</em></h1><p>Kelola kehadiran dan akses OTP tim Anda.</p></div></section><section class="auth-form-side"><div id="auth-mini-scene" class="season-effects seasonal-strip" aria-hidden="true" hidden></div><div class="auth-form"><div class="auth-card-brand"><img src="/otp-request-logo.svg" alt="" width="40" height="40"><span class="auth-label">OTP Request</span></div><h1>${authMode==='setup'?'Siapkan dashboard':authMode==='register'?'Buat akun staff':'Selamat datang kembali'}</h1><p class="muted">${authMode==='setup'?'Buat akun Kapten Kasir pertama.':authMode==='register'?'Gunakan nama lengkap yang sudah di-whitelist.':'Masuk menggunakan akun staff Anda.'}</p><form id="auth-form">${authMode==='setup'?field('TOKEN PENGATURAN','token','password','','required autocomplete="off"'):''}${authMode!=='login'?field('NAMA LENGKAP','name','text','','required maxlength="120"'):''}${authMode==='register'?'<button type="button" class="btn wide auth-name-check" data-action="check-register-name">Cek nama lengkap</button><p id="register-name-status" role="status" aria-live="polite" class="muted tiny auth-name-status">Cek nama lengkap terlebih dahulu sebelum mendaftar.</p>':''}${field('USERNAME','username','text','','required autocomplete="username" minlength="3" maxlength="40"')}${field('PASSWORD','password','password','','required autocomplete="'+(authMode==='login'?'current-password':'new-password')+'" '+(authMode!=='login'?'minlength="1"':'')+' maxlength="128"')}<div class="form-error" role="alert"></div><button class="btn primary wide" type="submit" ${authMode==='register'?'disabled':''}>${authMode==='setup'?'Buat akun Kapten':authMode==='register'?'Daftar akun':'Masuk dashboard'} ${icon('arrow')}</button></form><div class="foot-link">${authMode==='login'?`Belum punya akun? <button class="link-btn" data-action="auth-register">Daftar di sini</button>`:`Sudah punya akun? <button class="link-btn" data-action="auth-login">Masuk</button>`}</div>${!configured?'<div class="info-box" style="margin-top:20px">Layanan database belum tersedia. Hubungi pengelola.</div>':''}</div></section></div>`;applyGlobalBackground();finishThemeStartup();void syncAuthTheme();}

function mobileNavigation(){
 const items=isAdmin()?['dashboard','request','attendance','permission','live-chat']:['attendance','request','shift','permission','live-chat'];
 const visibleItems=items.map(id=>navs.find(([key])=>key===id)).filter(allowedNav);
 return `<nav class="mobile-nav" aria-label="Navigasi mobile" style="--mobile-nav-count:${visibleItems.length+1}">${visibleItems.map(([id,label,ico])=>`<button data-page="${id}" class="${page===id?'active':''}" ${page===id?'aria-current="page"':''}>${icon(ico)}<span>${label}</span></button>`).join('')}<button data-action="mobile-menu" aria-haspopup="dialog">${icon('grid')}<span>MENU</span></button></nav>`;
}
function mobileMenu(){
 modal('Menu dashboard',`<div class="mobile-profile"><strong>${esc(state.user.name)}</strong>${rolePill(state.user.role)}</div><div class="mobile-menu-grid">${navs.filter(allowedNav).map(([id,label,ico])=>`<button class="btn" data-page="${id}">${icon(ico)} ${id==='shift'&&!isAdmin()?'SHIFT':label}</button>`).join('')}</div><div class="mobile-menu-tools">${btn('Ganti password','password','','lock')}${btn('Pasang ke layar utama','install-app','','plus')}${btn('Keluar','logout','danger','logout')}</div>`);
}
function render(){if(!state)return renderAuth();if(!page||!allowedNav([page]))page=defaultPage();const u=state.user;themeMusic.setContext(u.id,presetOf(currentBackground()));$('#app').innerHTML=`<div class="app-chrome"><header class="header"><div class="header-inner"><div class="header-identity"><div class="brand"><img class="brand-logo" src="/otp-request-logo.svg" alt="" width="46" height="46"><div><div class="brand-title">OTP <span>Request</span></div><div class="brand-sub">SECURE ACCESS</div></div></div></div><div class="header-right">${canOpenControlCenter()?`<button class="icon-btn" data-action="control-center" aria-label="Control Center" title="Control Center" aria-haspopup="dialog">${icon('sliders')}</button>`:''}${isAdmin()?`<button class="icon-btn" data-action="notifications" aria-label="Aktifkan notifikasi" title="Aktifkan notifikasi">${icon('bell')}</button>`:''}${themeMusicButton()}<div class="divider"></div><div class="user-info"><strong>${esc(u.name)}</strong><span>${esc(u.role)}</span></div><button class="icon-btn" data-action="password" title="Ganti password" aria-label="Ganti password">${icon('lock')}</button><button class="icon-btn" data-action="logout" title="Keluar" aria-label="Keluar">${icon('logout')}</button></div></div></header><div class="nav-wrap"><nav class="nav" aria-label="Menu utama">${navs.filter(allowedNav).map(n=>`<button data-page="${n[0]}" class="${page===n[0]?'active':''}" ${page===n[0]?'aria-current="page"':''}>${icon(n[2])}${n[0]==='shift'&&!isAdmin()?'SHIFT':n[1]}</button>`).join('')}</nav></div></div><div id="seasonal-strip" class="season-effects seasonal-strip" aria-hidden="true" hidden></div><main id="main"></main>${mobileNavigation()}`;renderPage();const background=currentBackground();renderSeasonEffects($('#seasonal-strip'),presetOf(background),background.opacity,background.brightness);finishThemeStartup();}
function pageHead(title,sub,actions=''){return `<div class="page-head"><div><div class="eyebrow">WORKSPACE / ${esc(navs.find(n=>n[0]===page)?.[1]||'DASHBOARD')}</div><h1>${title}</h1>${sub ? `<p class="page-sub">${sub}</p>` : ''}</div>${actions}</div>`;}
function metric(label,value,note,ico,color=''){return `<div class="metric"><div><div class="metric-label">${label}</div><div class="metric-value ${color}">${value}</div><div class="metric-note">${note}</div></div><div class="metric-icon ${color}">${icon(ico)}</div></div>`;}
function attToday(){const now=attendanceNow();return state.attendance.filter(a=>isCurrentAttendance(a,state.shifts.find(s=>s.id===a.shift_id),now));}
function currentRequests(){return state.requests.filter(r=>isAdmin()||visibleAccounts().some(a=>a.id===r.account_id)).map(r=>({...r,status:new Date(r.expires_at)<Date.now()&&['pending','approved'].includes(r.status)?'expired':r.status}));}
function shiftTable(shift){const people=state.staff.filter(s=>s.active&&s.shift_id===shift.id&&!onLeave(s.id)).sort(byRole),atts=attToday().filter(a=>a.shift_id===shift.id),present=people.filter(s=>atts.some(a=>a.staff_id===s.id)).length;return `<section class="card dashboard-shift-card"><div class="card-head"><div class="shift-title"><div class="shift-symbol">${icon(shift.name.toLowerCase().includes('malam')?'moon':'sun')}</div><div><h3>Shift ${esc(shift.name)}</h3><small>${esc(shiftTime(shift.start_time))} – ${esc(shiftTime(shift.end_time))} WIB</small></div></div>${pill(present+' / '+people.length+' hadir','gold')}</div><div class="table-wrap fit-roster" aria-label="Daftar kehadiran shift"><table class="shift-attendance-table"><thead><tr><th>Nama staff</th><th>Role</th><th>Status</th><th>Jam</th></tr></thead><tbody>${people.map(s=>{const a=atts.find(a=>a.staff_id===s.id);return `<tr><td><div class="staff-cell"><strong>${esc(s.name)}</strong></div></td><td data-label="Role">${rolePill(s.role)}</td><td data-label="Status">${a?pill(attendanceLateMinutes(a,shift)>0?'TERLAMBAT':'ON TIME',attendanceLateMinutes(a,shift)>0?'danger':'success'):pill('Belum','danger')}</td><td class="time" data-label="Jam">${time(a?.clock_in)}</td></tr>`;}).join('')}</tbody></table>${!people.length?empty('Belum ada staff','Atur shift melalui menu Staff.'):''}</div><div class="card-foot"><i class="dot"></i>${present} hadir <span>·</span> ${people.length-present} belum hadir</div></section>`;}
function onLeave(id,day=today()){return isOnLeave(state.leaves||[],id,day);}
function leaveDate(value){return new Date(dateKey(value)+'T12:00:00Z').toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Jakarta'});}
function leaveTable(editable=false){
 editable=editable&&page==='staff'&&isAdmin();
 const view=editable?leaveView:'current';
 const leaves=(state.leaves||[]).filter(l=>!l.cancelled_at&&state.staff.some(s=>s.id===l.staff_id&&s.active)&&dateKey(l.end_date)>=today());
 const current=leaves.filter(l=>leaveStatus(l,today())==='active').length;
 const visible=leaves.filter(l=>view==='current'||leaveStatus(l,today())===view).sort((a,b)=>dateKey(a.start_date).localeCompare(dateKey(b.start_date))||staffName(a.staff_id).localeCompare(staffName(b.staff_id)));
 return `<section class="card leave-card" aria-label="Daftar staff cuti"><div class="card-head"><div><h3>${icon('calendar')} Staff cuti ${pill(current+' sedang cuti','gold')}</h3><small>Staff yang sedang cuti tidak ditampilkan di tabel shift.</small></div>${editable?`<div class="actions"><select id="leave-filter" aria-label="Filter daftar cuti"><option value="current" ${leaveView==='current'?'selected':''}>Aktif & terjadwal</option><option value="active" ${leaveView==='active'?'selected':''}>Sedang cuti</option><option value="upcoming" ${leaveView==='upcoming'?'selected':''}>Akan datang</option></select></div>`:''}</div><div class="table-wrap" tabindex="0" aria-label="Tabel, geser ke samping untuk melihat kolom lainnya"><div class="table-scroll-hint" aria-hidden="true">Geser ke samping untuk kolom lainnya ↔</div><table><thead><tr><th>Nama staff</th><th>Role</th><th>Mulai cuti</th><th>Sampai tanggal</th><th>Status</th>${editable?'<th>Aksi</th>':''}</tr></thead><tbody>${visible.map(l=>{const staff=state.staff.find(s=>s.id===l.staff_id),status=leaveStatus(l,today());return `<tr><td><div class="staff-cell"><strong>${esc(staff.name)}</strong></div></td><td>${rolePill(staff.role)}</td><td>${esc(leaveDate(l.start_date))}</td><td>${esc(leaveDate(l.end_date))}</td><td>${pill(status==='active'?'Sedang cuti':'Terjadwal',status==='active'?'gold':'info')}${returningTomorrow(state.leaves||[],l.staff_id,today())?`<div class="leave-return-warning" role="status">${icon('bell')}<span>SEGERA ATUR SHIFT STAFF TERSEBUT KARENA 1 HARI LAGI STAFF TERSEBUT SUDAH MASUK BEKERJA</span>${isAdmin()?btn('Atur shift','edit-staff:'+l.staff_id,'small','calendar'):''}</div>`:''}</td>${editable?`<td><div class="table-actions"><button class="icon-btn" data-action="edit-leave:${l.id}" aria-label="Edit cuti ${esc(staff.name)}">${icon('edit')}</button><button class="icon-btn" data-action="cancel-leave:${l.id}" aria-label="Batalkan cuti ${esc(staff.name)}">${icon('close')}</button></div></td>`:''}</tr>`;}).join('')}</tbody></table>${!visible.length?empty('Tidak ada staff cuti',leaveView==='upcoming'?'Belum ada jadwal cuti mendatang.':'Jadwal cuti staff akan ditampilkan di sini.','calendar'):''}</div></section>`;
}
function quickAccess(){return `<section class="card quick-access-bar" aria-label="Akses cepat"><div class="quick-access-heading"><h3>Akses cepat</h3></div><nav class="quick-access-links" aria-label="Navigasi cepat">${[['attendance','clock','Buka absensi'],['permission','clock','Mulai izin'],['request','key','REQUEST KODE OTP'],...(isAdmin()?[['recap','list','Lihat rekap']]:[])].map(x=>`<button class="quick-action" data-page="${x[0]}">${icon(x[1])}<span>${x[2]}</span>${icon('arrow','arrow')}</button>`).join('')}</nav></section>`;}
function workspaceGreeting(){
 const name=esc(String(state.user.name||'').trim().toLocaleUpperCase('id-ID'));
 return `<div class="page-head workspace-greeting"><div class="workspace-greeting-copy"><div class="eyebrow">WORKSPACE / DASHBOARD</div><h1>Selamat datang, <span class="workspace-staff-name">${name}</span></h1></div><div class="workspace-clock" aria-label="Tanggal dan jam WIB"><div class="workspace-clock-date" data-workspace-date>${dateLabel()}</div><div class="workspace-clock-time"><span data-clock>${fullTime()}</span></div></div><p class="page-sub">Pantau kehadiran, cuti, dan aktivitas tim Anda hari ini.</p></div>`;
}
function dashboard(){
 const stats=rosterStats(state.staff,state.attendance,state.leaves||[],today(),state.shifts,attendanceNow()),pending=currentRequests().filter(r=>r.status==='pending');
 const shifts=state.shifts.filter(s=>s.active),morning=shifts.find(s=>s.name.toLowerCase()==='pagi')||shifts[0],night=shifts.find(s=>s.name.toLowerCase()==='malam')||shifts.find(s=>s.id!==morning?.id),extra=shifts.filter(s=>s.id!==morning?.id&&s.id!==night?.id);
 return workspaceGreeting()+`<div class="metrics">${metric('Total staff',stats.total,stats.onLeave+' sedang cuti · '+stats.scheduled+' tidak cuti','users')}${metric('Sudah hadir',stats.present,`${stats.percentage}% dari staff yang tidak cuti`,'check','green')}${metric('Belum hadir',stats.absent,'Tidak termasuk staff yang sedang cuti','clock','red')}${metric('Request OTP',pending.length,'Permintaan menunggu persetujuan','key','blue')}</div>${leaveTable()}${quickAccess()}<div class="dashboard-grid">${morning?shiftTable(morning):'<div class="card">'+empty('Belum ada shift pagi','Tambahkan shift melalui menu Shift.')+'</div>'}<div class="stack"><section class="card pending-card"><div class="card-head"><h3>${icon('bell')} Request pending</h3>${pill(pending.length,'gold')}</div><div class="pending-refresh">${btn('Perbarui data','refresh','wide','refresh')+btn('Riwayat OTP','otp-history:0','wide','list')}<button type="button" class="btn wide auto-approve" data-action="auto-approve" role="switch" aria-label="Auto Approve" aria-checked="${!!state.autoApprove}">${icon('check')} Auto Approve · ${state.autoApprove?'Aktif':'Nonaktif'}</button></div>${pending.length?pending.map(r=>requestItem(r,true)).join(''):empty('Semua sudah beres','Tidak ada request yang menunggu.','check')}</section></div>${night?shiftTable(night):'<div class="card">'+empty('Belum ada shift malam','Tambahkan shift melalui menu Shift.')+'</div>'}</div>${extra.length?'<div class="two-col" style="margin-top:20px">'+extra.map(shiftTable).join('')+'</div>':''}`;
}
const codeCache=new Map(),codeLoading=new Set(),codeErrors=new Map();let codeUser='',requestRefreshBusy=false;
function forgetOtpCodes(){exportSelection.clear();exportSelectionUser='';cleanupOtpExport();codeCache.clear();codeLoading.clear();codeErrors.clear();managerCodes.clear();managerUser='';}
function inlineOtp(r){
 const cached=codeCache.get(r.id);
 if(cached&&cached.userId===state.user.id&&cached.expiresAt>Date.now())return `<div class="otp-code-panel"><div class="otp-inline-code" data-otp-value="${esc(r.id)}" aria-label="Kode OTP">${esc(cached.code)}</div><p class="muted tiny" data-otp-countdown="${esc(r.id)}">Berlaku ${Math.max(0,Math.ceil((cached.expiresAt-Date.now())/1000))} detik${demo?' · Kode contoh':''}</p>${btn('Salin OTP','copy-otp:'+r.id,'wide','copy')}</div>`;
 return `<div class="otp-code-panel"><p class="muted tiny">${codeErrors.has(r.id)?'Kode belum dapat dimuat. Mencoba kembali otomatis…':'Memuat kode OTP…'}</p></div>`;
}
function requestItem(r,compact=false){
 const own=r.staff_id===state.user.id;
 return `<div class="request-item" data-request-id="${esc(r.id)}"><div style="display:flex;align-items:start;justify-content:space-between;gap:10px"><div><strong>${esc(staffName(r.staff_id))}</strong><span class="muted tiny">${esc(accountName(r.account_id))}</span></div>${pill({pending:'Menunggu',approved:'Disetujui',rejected:'Ditolak',expired:'Kedaluwarsa',cancelled:'Dibatalkan'}[r.status],{pending:'gold',approved:'success',rejected:'danger'}[r.status]||'')}</div><div class="muted tiny" style="margin-top:5px">${time(r.created_at)} WIB</div>${isAdmin()&&r.status==='pending'?managerOtp(r.account_id):''}${own&&!compact&&r.status==='approved'?inlineOtp(r):''}<div class="actions request-actions">${isAdmin()&&r.status==='pending'?approvalButton(r)+btn('Tolak','reject:'+r.id,'small danger'):''}${own&&!compact&&['expired','rejected','cancelled'].includes(r.status)&&!requestLock(r.account_id)?btn('Minta ulang','request-again:'+r.account_id,'small','refresh'):''}${own&&!compact?`<button class="btn small history-delete" data-action="hide-request:${r.id}" title="Hapus dari daftar pribadi Anda.">${icon('trash')} Hapus</button>`:''}</div></div>`;
}
function redrawRequestView(){
 if(!state||document.hidden||$('#modal-root')?.children.length||!['request','dashboard'].includes(page))return;
 const focused=$('#search')===document.activeElement,position=focused?$('#search').selectionStart:null;
 renderPage();if(focused&&$('#search')){$('#search').focus();$('#search').setSelectionRange(position,position);}
}
async function syncApprovedCodes(){
 if(!state||page!=='request')return;
 const userId=state.user.id,requests=currentRequests().filter(r=>r.staff_id===userId&&!r.requester_hidden_at&&r.status==='approved'&&!codeCache.has(r.id)&&!codeLoading.has(r.id)&&!(codeErrors.get(r.id)?.retryAt>Date.now()));
 if(!requests.length)return;
 await Promise.all(requests.map(async r=>{
  codeLoading.add(r.id);try{
   const result=await api('/requests/'+r.id+'/code');
   if(!state||state.user.id!==userId)return;
   const current=state.requests.find(x=>x.id===r.id);if(!current||current.requester_hidden_at)return;
   codeCache.set(r.id,{code:result.code,expiresAt:result.expiresAt,userId});codeErrors.delete(r.id);current.expires_at=new Date(result.expiresAt).toISOString();
  }catch(e){if(state?.user.id===userId){if([403,404].includes(e.status)){const row=state.requests.find(x=>x.id===r.id);if(row)row.expires_at=new Date().toISOString();}else codeErrors.set(r.id,{retryAt:Date.now()+5000});}}
  finally{codeLoading.delete(r.id);}
 }));
 if(state?.user.id===userId)redrawRequestView();
}
function hasActiveRequest(){
 return !!state?.requests?.some(r=>['pending','approved'].includes(r.status)&&new Date(r.expires_at).getTime()>Date.now());
}
function hasPendingRequest(){
 return !!state?.requests?.some(r=>r.status==='pending'&&new Date(r.expires_at).getTime()>Date.now());
}
function requestPollDelay(){
 if(!state||demo)return Infinity;
 if(hasActiveRequest())return 4000;
 if(isAdmin()){
  if(document.hidden)return 25000;
  // Faster during arrival windows, without running a separate high-frequency poll all day.
  const now=attendanceNow();
  if(page==='dashboard'&&state.shifts.some(s=>{if(!s.active)return false;const w=shiftWindow(s,now);return now>=w.startAt-3600000&&now<=w.startAt.getTime()+15*60000;}))return 6000;
  return 12000;
 }
 if(!document.hidden&&page==='attendance'&&!attToday().some(a=>a.staff_id===state.user.id))return 15000;
 return !document.hidden&&page==='request'?60000:Infinity;
}
function fullPollDelay(){
 if(!state||demo||document.hidden)return Infinity;
 return page==='live-chat'?90000:page==='dashboard'?180000:['attendance','shift'].includes(page)?180000:300000;
}
async function refreshRequests(){
 if(!state||demo||requestRefreshBusy||fullRefreshes||clockInBusy)return;
 requestRefreshBusy=true;lastRequestAttempt=Date.now();const userId=state.user.id;
 try{
  const version=++refreshVersion,token=requestSyncVersion,pending=hasPendingRequest();
  const data=pending?await api('/requests/sync','POST',{version:token}):await api('/requests/sync'+(token?'?version='+encodeURIComponent(token):''));
  if(state?.user.id!==userId||version!==refreshVersion)return;
  requestFailureCount=0;requestBackoffUntil=0;requestSyncVersion=data.version||'';acceptAttendanceTime(data.serverTime);
  if(Object.hasOwn(data,'background'))acceptBackground(data.background);else if(data.unchanged)bgLastCheck=Date.now();
  if(data.unchanged)return;
  const attendanceChanged=Array.isArray(data.attendance)&&JSON.stringify(data.attendance)!==JSON.stringify(state.attendance);
  if(Array.isArray(data.attendance))state.attendance=data.attendance;
  state.requests=data.requests;state.hiddenRequestLocks=data.hiddenRequestLocks;state.autoApprove=data.autoApprove;desktopNotifications.sync(state);
  redrawRequestView();
  if(attendanceChanged&&page==='attendance'&&!document.hidden&&!$('#modal-root')?.children.length)renderPage();
 }catch(error){requestFailureCount++;requestBackoffUntil=Date.now()+Math.min(60000,4000*2**Math.min(requestFailureCount,4));if(error.status===401&&state?.user.id===userId)renderAuth();throw error;}finally{requestRefreshBusy=false;}
}
async function hideOwnRequest(id){refreshVersion++;
 const row=state.requests.find(r=>r.id===id);if(!row||row.staff_id!==state.user.id)throw new Error('Anda hanya dapat menghapus riwayat request sendiri.');
 await api('/requests/'+id+'/hide','POST',{});row.requester_hidden_at=new Date().toISOString();requestSyncVersion='';await refreshRequests();
 codeCache.delete(id);codeErrors.delete(id);toast('Request dihapus dari daftar Anda.');redrawRequestView();
}
async function copyOtp(id){
 const row=codeCache.get(id);if(!row||row.userId!==state.user.id||row.expiresAt<=Date.now())throw new Error('Kode OTP sudah expired. Silakan minta ulang.');
 try{await navigator.clipboard.writeText(row.code);toast('OTP berhasil disalin.');}catch{throw new Error('Browser belum mengizinkan penyalinan. Anda dapat menyalin kode yang tampil.');}
}

function table(headers,rows,{scroll=true,tableClass=''}={}){return `<div class="card table-wrap"${scroll?' tabindex="0" aria-label="Tabel, geser ke samping untuk melihat kolom lainnya"':''}>${scroll?'<div class="table-scroll-hint" aria-hidden="true">Geser ke samping untuk kolom lainnya ↔</div>':''}<table${tableClass?' class="'+tableClass+'"':''}><thead><tr>${headers.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>${!rows.length?empty('Belum ada data','Data akan muncul di sini.'):''}</div>`;}
function shiftPage(){return pageHead('Kelola shift','Atur jam masuk dan jam pulang tim.',`<div class="actions">${btn('Tambah shift','add-shift','primary','plus')}</div>`)+table(['Nama shift','Jam masuk','Jam pulang','Durasi','Status','Aksi'],state.shifts.map(s=>{const diff=(Number(s.end_time.slice(0,2))*60+Number(s.end_time.slice(3,5))-Number(s.start_time.slice(0,2))*60-Number(s.start_time.slice(3,5))+1440)%1440||1440;return `<tr><td><strong>${esc(s.name)}</strong></td><td>${esc(shiftTime(s.start_time))} WIB</td><td>${esc(shiftTime(s.end_time))} WIB</td><td>${Math.floor(diff/60)} jam ${diff%60} menit</td><td>${pill(s.active?'Aktif':'Nonaktif',s.active?'success':'')}</td><td><div class="table-actions"><button class="icon-btn" aria-label="Edit shift ${esc(s.name)}" data-action="edit-shift:${s.id}">${icon('edit')}</button>${s.active?`<button class="icon-btn" aria-label="Nonaktifkan shift ${esc(s.name)}" data-action="delete-shift:${s.id}">${icon('trash')}</button>`:''}</div></td></tr>`;}),{tableClass:'shift-management-table'});}
function staffShiftGroup(staff){return shiftGroup(state.shifts.find(s=>s.id===staff.shift_id));}
function shiftGroup(shift){if(!shift)return 'unassigned';const name=shift.name.toLowerCase();if(name.includes('malam'))return 'night';if(name.includes('pagi'))return 'morning';const hour=Number(shift.start_time.slice(0,2));return hour>=6&&hour<18?'morning':'night';}
function liveChatPage(){
 const sections=[['morning','Shift Pagi','sun'],['night','Shift Malam','moon']].map(([shift,title,symbol])=>{
  const schedules=(state.shifts||[]).filter(s=>s.active&&(s.end_time<=s.start_time)===(shift==='night'));
  const schedule=schedules.length===1?schedules[0]:null;
  const pending=(state.liveChatPending||[]).filter(entry=>entry.shift===shift);
  const rows=(state.liveChat||[]).filter(entry=>entry.shift===shift).map(({name,numbers,firstRequests})=>{
   const times=numbers.map(number=>`<span class="live-chat-entry" aria-label="Live Chat ${esc(number)}">${esc(time(firstRequests?.[number]))}</span>`).join('');
   const badges=numbers.map(number=>`<span class="live-chat-entry"><span class="pill live-chat-badge">${icon('chat')} <span>LIVE CHAT ${esc(number)}</span></span></span>`).join('');
   return `<tr><td><strong>${esc(name)}</strong></td><td><div class="live-chat-entries">${times}</div></td><td><div class="live-chat-entries">${badges}</div></td></tr>`;
  });
  const pendingList=`<div class="info-box live-chat-pending">
   ${pending.length?`<strong>Belum Login Live Chat (${pending.length})</strong>
   <ul>${pending.map(({name})=>`<li><strong>${esc(name)}</strong></li>`).join('')}</ul>`:'<strong>Semua Staff Sudah Login Live Chat</strong>'}
  </div>`;
  return `<section class="card live-chat-shift-card" aria-label="${title}">
   <div class="card-head"><div class="shift-title"><div class="shift-symbol">${icon(symbol)}</div>
    <div><h3>${title}</h3>${schedule?`<small>${esc(shiftTime(schedule.start_time))} – ${esc(shiftTime(schedule.end_time))} WIB</small>`:''}</div>
   </div></div>
   ${pendingList}
   ${table(['Nama staff','Login live chat','Live Chat'],rows,{scroll:false})}
  </section>`;
 }).join('');
 return pageHead('Live Chat','')+`<div class="staff-roster-grid live-chat-page">${sections}</div>`;
}
function shiftRosterPage(){
 const roster=(state.shiftRoster||[]).slice().sort((a,b)=>byRole(a,b)||a.name.localeCompare(b.name));
 const sections=[['morning','Shift Pagi','sun'],['night','Shift Malam','moon']].map(([group,title,symbol])=>{
  const rows=roster.filter(s=>shiftGroup({name:s.shift_name,start_time:s.start_time})===group);
  return `<section class="card shift-roster-card shift-roster-${group}"><div class="card-head"><h3>${icon(symbol)} ${title}</h3></div>
   ${rows.length?`<div class="table-wrap fit-roster" aria-label="${title}"><table class="shift-schedule-table">
    <thead><tr><th>Nama staff</th><th>Role</th><th>Shift</th><th>Jam masuk</th><th>Jam pulang</th></tr></thead>
    <tbody>${rows.map(s=>`<tr><td><strong>${esc(s.name)}</strong></td><td data-label="Role">${rolePill(s.role)}</td><td data-label="Shift">${esc(s.shift_name.toUpperCase())}</td><td data-label="Jam masuk">${esc(shiftTime(s.start_time))} WIB</td><td data-label="Jam pulang">${esc(shiftTime(s.end_time))} WIB</td></tr>`).join('')}</tbody>
   </table></div>`:empty('Belum ada staff pada shift ini','',symbol)}</section>`;
 }).join('');
 return pageHead('Jadwal Shift','Jadwal masuk dan pulang staff dalam WIB.')+staffLeavePanel()+`<div class="staff-roster-grid shift-roster-grid">${sections}</div>`;
}
function staffRosterTable(title,people,symbol){return `<section class="card staff-roster-card"><div class="card-head"><h3>${icon(symbol)} ${title}</h3>${pill(people.length+' staff','gold')}</div><div class="table-wrap fit-roster" aria-label="${title}"><table class="staff-roster-table"><thead><tr><th>Nama staff</th><th>Username</th><th>Role</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${people.sort((a,b)=>byRole(a,b)||a.name.localeCompare(b.name)).map(staff=>`<tr><td><strong>${esc(staff.name)}</strong></td><td class="muted" data-label="Username">${esc(staff.username||'—')}</td><td data-label="Role">${rolePill(staff.role)}</td><td data-label="Status">${pill(staff.active?'Aktif':'Nonaktif',staff.active?'success':'')}</td><td data-label="Aksi"><div class="table-actions">${staff.id===state.user.id?`<button class="icon-btn" data-action="edit-staff:${esc(staff.id)}" aria-label="Ubah shift saya" title="Ubah shift saya">${icon('edit')}</button><span class="muted tiny">Akun Anda</span>`:`<button class="icon-btn" data-action="edit-staff:${esc(staff.id)}" aria-label="Edit ${esc(staff.name)}">${icon('edit')}</button> <button class="icon-btn" data-action="delete-staff:${esc(staff.id)}" aria-label="Keluarkan ${esc(staff.name)} dari daftar staff">${icon('trash')}</button>`}</div></td></tr>`).join('')}</tbody></table>${people.length?'':empty('Tidak ada staff','Belum ada staff pada shift ini.','users')}</div></section>`;}
function staffPage(){const matched=state.staff.filter(s=>(s.name+' '+s.username).toLowerCase().includes(search.toLowerCase())),working=matched.filter(s=>!onLeave(s.id)),unassigned=working.filter(s=>staffShiftGroup(s)==='unassigned');return `<div class="staff-directory">`+pageHead('Daftar staff','Kelola staff berdasarkan shift dan jadwal cuti.')+`<div class="toolbar"><div class="search">${icon('search')}<input id="search" placeholder="Cari nama atau username…" aria-label="Cari staff" value="${esc(search)}"></div><div class="actions"><span class="count">${state.staff.length} staff terdaftar</span>${btn('Atur cuti','add-leave','','calendar')}${btn('Buka whitelist','go-whitelist','','plus')}</div></div>${unassigned.length?`<div class="staff-unassigned"><strong>Belum ada shift (${unassigned.length})</strong><div class="actions">${unassigned.map(s=>'<div class="actions">'+btn(esc(s.name),'edit-staff:'+s.id,'small','edit')+(s.id===state.user.id?'':btn('Hapus','delete-staff:'+s.id,'small danger','trash'))+'</div>').join('')}</div></div>`:''}<div class="staff-roster-grid">${staffRosterTable('Shift Pagi',working.filter(s=>staffShiftGroup(s)==='morning'),'sun')}${staffRosterTable('Shift Malam',working.filter(s=>staffShiftGroup(s)==='night'),'moon')}</div>${leaveTable(true)}</div>`;}

function wlPage(){return pageHead('Whitelist staff','Tambahkan nama dan role staff yang diizinkan mendaftar.',`<div>${btn('Tambah nama','add-whitelist','primary','plus')}</div>`)+`<div class="info-box">${icon('shield')} Nama lengkap dan role wajib diisi saat menambahkan whitelist. Kapten Kasir dan CS LINE dapat menekan Daftarkan lalu mengisi username dan password. Akun mengikuti nama dan role whitelist. Edit akun dan shift melalui menu Staff. Menghapus nama whitelist juga mengeluarkan staff dari Daftar Staff dan mencabut akses login. Riwayat OTP, absensi, dan cuti tetap tersimpan.</div>`+[false,true].map(reg=>`<div class="section-title">${reg?'Sudah terdaftar':'Menunggu pendaftaran'} <span>(${state.whitelist.filter(w=>w.registered===reg).length})</span></div>`+table(['Nama lengkap','Role','Status','Aksi'],state.whitelist.filter(w=>w.registered===reg).sort(byRole).map(w=>`<tr><td><strong>${esc(w.name)}</strong></td><td>${rolePill(w.role||'KASIR')}</td><td>${pill(w.registered?'Terdaftar':'Belum',w.registered?'success':'gold')}</td><td><div class="actions">${!w.registered&&isAdmin()?btn('Daftarkan','register-whitelist:'+w.id,'small primary','user'):''}<button class="icon-btn" data-action="delete-whitelist:${w.id}" aria-label="Hapus nama ${esc(w.name)}">${icon('trash')}</button></div></td></tr>`),{tableClass:'whitelist-table'})).join('');}
const exportSelection=new Set();let exportSelectionUser='',exportBusy=false,exportFileHtml='',exportMode='migration';const exportBlobUrls=[];
function cleanupOtpExport(){exportFileHtml='';for(const url of exportBlobUrls)URL.revokeObjectURL(url);exportBlobUrls.length=0;}
function exportToolbar(){return `<div class="otp-export-toolbar"><label class="otp-select-label"><input id="otp-select-all" type="checkbox" ${state.accounts.length&&state.accounts.every(a=>exportSelection.has(a.id))?'checked':''}>Pilih semua OTP (${state.accounts.length})</label><div class="actions"><label class="export-mode-label">Format <select id="otp-export-mode" ${exportBusy?'disabled':''}><option value="migration" ${exportMode==='migration'?'selected':''}>Google Authenticator · hingga 10 akun / QR</option><option value="single" ${exportMode==='single'?'selected':''}>QR standar · 1 akun / QR</option></select></label><span class="muted tiny">${exportSelection.size} dipilih</span><button class="btn primary" data-action="export-otp" ${!exportSelection.size||exportBusy?'disabled':''}>${icon('qr')}${exportBusy?'Menyiapkan QR…':'Export QR terpilih'}</button></div></div>`;}
function copyManagerButton(id){const c=managerCodes.get(id),valid=c&&managerUser===state.user.id&&c.expiresAt>managerNow();return `<button class="btn small copy-manager-otp" data-action="copy-account-otp:${esc(id)}" data-account-id="${esc(id)}" ${valid?'':'disabled'}>${icon('key')} Salin OTP</button>`;}
async function copyManagerOtp(id){
 if(!isAdmin())throw new Error('Akses khusus pengelola.');
 let c=managerCodes.get(id);if(!c||managerUser!==state.user.id||c.expiresAt<=managerNow()){managerLast=0;await syncManagerCodes([id]);c=managerCodes.get(id);}
 if(!c||managerUser!==state.user.id||c.expiresAt<=managerNow())throw new Error('Menunggu kode OTP terbaru. Coba kembali sebentar lagi.');
 try{await navigator.clipboard.writeText(c.code);toast('OTP berhasil disalin.');}catch{throw new Error('Izinkan clipboard browser atau salin kode yang tampil.');}
}
async function exportSelectedOtp(){
 if(exportBusy||!isAdmin()||page!=='otp')return;
 const ids=[...exportSelection],userId=state.user.id,mode=exportMode;if(!ids.length)throw new Error('Pilih akun OTP yang ingin diekspor.');
 exportBusy=true;renderPage();
 try{
  let entries=[];
  for(let i=0;i<ids.length;i+=200){const batch=await api('/accounts/export','POST',{ids:ids.slice(i,i+200)});if(state?.user.id!==userId)return;entries.push(...batch.accounts);}
  const {default:QRCode}=await import('./vendor/qrcode.js');
  const payloads=mode==='migration'?buildMigrationBatches(entries):entries,generated=[];
  for(const e of payloads){const options={errorCorrectionLevel:'M',margin:4,scale:6,color:{dark:'#000000',light:'#ffffff'}},svg=await QRCode.toString(e.uri,{...options,type:'svg'}),png=await QRCode.toDataURL(e.uri,{...options,type:'image/png'});const {uri,...metadata}=e;generated.push({...metadata,svg,png});}
  entries=[];if(state?.user.id!==userId||!isAdmin()||page!=='otp')return;
  cleanupOtpExport();exportFileHtml=qrExportDocument(generated,{demo,migration:mode==='migration'});
  const cards=generated.map((e,i)=>{const url=URL.createObjectURL(new Blob([e.svg],{type:'image/svg+xml'}));exportBlobUrls.push(url);return `<article class="qr-export-card"><strong>${esc(e.label)}</strong><small class="muted">${esc(e.owner_name||'')}</small><div class="export-qr"><img src="${e.png}" alt="QR ${esc(e.label)}"></div>${e.accountNames?'<ul class="qr-account-list">'+e.accountNames.map(name=>'<li>'+esc(name)+'</li>').join('')+'</ul>':''}<div class="actions" style="justify-content:center"><a class="btn small primary" href="${e.png}" download="OTP-Request-${i+1}.png">Unduh PNG</a><a class="btn small" href="${url}" download="OTP-Request-${i+1}.svg">Unduh SVG</a></div></article>`;}).join('');
  const instruction=mode==='migration'?'Google Authenticator: pilih Transfer kode → Impor kode, lalu pindai semua QR batch berurutan. Setiap QR memuat hingga 10 akun.':'Pindai setiap QR melalui menu tambah akun di aplikasi authenticator.';
  modal(mode==='migration'?'Transfer Google Authenticator':'Export QR Authenticator',`<div class="info-box">QR berisi kunci 2FA. Simpan file secara pribadi. ${instruction}${demo?' <strong>DATA CONTOH · QR demo.</strong>':''}</div><div class="actions" style="margin-bottom:16px">${btn('Unduh semua QR ('+generated.length+')','download-otp-export','primary','qr')}${btn('Tutup','close-modal')}</div><div class="qr-export-grid ${mode==='migration'?'migration-grid':''}">${cards}</div>`);
  $('#modal-root .modal').classList.add('otp-export-modal');
 }finally{exportBusy=false;if(state&&page==='otp')renderPage();}
}
function downloadOtpExport(){if(!exportFileHtml)return;const url=URL.createObjectURL(new Blob([exportFileHtml],{type:'text/html;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='OTP-Request-QR-'+today()+'.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
const sendingRequests=new Set();
function requestLock(accountId){
 const now=Date.now();
 return state.requests.find(r=>r.staff_id===state.user.id&&r.account_id===accountId
  &&Date.parse(r.expires_at)>now&&(!isAdmin()||r.status==='pending'))
  ||(!isAdmin()&&(state.hiddenRequestLocks||[]).find(r=>r.account_id===accountId&&Date.parse(r.expires_at)>now));
}
function requestAccountButton(a){
 if(a.lockedLegacy)return '<button class="btn small" disabled>OTP lama belum aktif</button>';
 const lock=requestLock(a.id),busy=sendingRequests.has(a.id),canRequest=mayRequest(state.user,state.attendance);
 const warnOnClick=!isAdmin()&&lock?.status==='pending';
 const label=busy?'Mengirim…':lock?(lock.status==='pending'?'Menunggu persetujuan':'Tunggu kedaluwarsa'):canRequest?'Minta kode':'Clock In dahulu';
 return `<button class="btn small ${lock?'':'primary'}" data-action="request:${a.id}"  ${busy||(!warnOnClick&&(lock||!canRequest))?'disabled':''} ${warnOnClick?'aria-haspopup="dialog"':''}>${icon(lock?'clock':'arrow')}${label}</button>`;
}
const categoryViews=new Map();
function hiddenCategories(){const user=state.user.id;if(!categoryViews.has(user)){let ids=[];try{const saved=JSON.parse(localStorage.getItem('otp-hidden-categories:'+user)||'[]');if(Array.isArray(saved))ids=saved.filter(id=>typeof id==='string');}catch{}categoryViews.set(user,new Set(ids));}return categoryViews.get(user);}
function toggleCategory(id){if(!state.categories.some(c=>c.id===id))return;const hidden=hiddenCategories();if(hidden.has(id))hidden.delete(id);else hidden.add(id);try{localStorage.setItem('otp-hidden-categories:'+state.user.id,JSON.stringify([...hidden]));}catch{}renderPage();document.querySelectorAll('.category-toggle').forEach(button=>{if(button.dataset.action==='toggle-category:'+id)button.focus();});}
function otpPage(requestMode=false){
 if(!requestMode&&exportSelectionUser!==state.user.id){exportSelection.clear();exportSelectionUser=state.user.id;}
 for(const id of exportSelection)if(!state.accounts.some(a=>a.id===id))exportSelection.delete(id);
 const accounts=visibleAccounts().filter(a=>(a.label+' '+a.issuer+' '+staffName(a.owner_id)).toLowerCase().includes(search.toLowerCase()));
 const head=pageHead(requestMode?'REQUEST KODE OTP':'Kelola akun OTP',requestMode?'Tekan Minta kode untuk langsung mengirim permintaan kepada Kapten Kasir atau CS Line.':'Simpan dan kelola akun autentikasi dalam kategori.',!requestMode?`<div class="actions">${btn('Import QR','import-qr','','qr')}${btn('Pulihkan OTP','recover-otp','','refresh')}${btn('Tambah kategori','add-category','','plus')}${btn('Tambah akun','add-account','primary','key')}</div>`:'');
 const toolbar=`<div class="toolbar otp-search-toolbar"><div class="search">${icon('search')}<input id="search" aria-label="Cari akun OTP" placeholder="Cari akun, pemilik, atau layanan…" value="${esc(search)}"></div><span class="count">${accounts.length} akun tersedia</span></div>`;
 const directory=state.categories.filter(c=>isAdmin()||accounts.some(a=>a.category_id===c.id)).map(c=>{const list=accounts.filter(a=>a.category_id===c.id),collapsed=hiddenCategories().has(c.id);return `<section><div class="category-title"><h3>${esc(c.name)} <span class="count">(${list.length})</span></h3><div class="actions">${pill(audienceLabel(c),c.visibility==='all'?'info':'gold')}<button class="btn small category-toggle" data-action="toggle-category:${esc(c.id)}" aria-expanded="${!collapsed}" aria-controls="category-accounts-${esc(c.id)}" aria-label="${collapsed?'Tampilkan':'Sembunyikan'} kategori ${esc(c.name)}">${icon('arrow','category-chevron')} ${collapsed?'Tampilkan':'Sembunyikan'}</button>${isAdmin()&&!requestMode?btn('Atur','edit-category:'+c.id,'small','edit')+btn('Hapus','delete-category:'+c.id,'small danger','trash'):''}</div></div><div id="category-accounts-${esc(c.id)}" ${collapsed?'hidden':''} class="category-accounts account-grid ${requestMode?'':'management-grid'}">${list.map(a=>`<div class="account ${!requestMode&&exportSelection.has(a.id)?'is-selected':''}"><div class="account-icon">${icon('key')}</div><div class="account-text"><div class="account-heading"><strong>${esc(a.label)}</strong>${!requestMode?`<label class="otp-select-label"><input class="otp-export-select" type="checkbox" data-account-id="${esc(a.id)}" aria-label="Pilih ${esc(a.label)} untuk ekspor QR" ${exportSelection.has(a.id)?'checked':''}><span>Pilih</span></label>`:''}</div><div class="otp-card-meta"><span class="otp-meta-category">${esc(c.name)}</span><span class="otp-meta-separator" aria-hidden="true">–</span><span class="otp-meta-staff">${esc(a.all_staff?'ALL STAFF':a.owner_name||staffName(a.owner_id))}</span></div>${!requestMode?managerOtp(a.id):''}${requestMode?requestAccountButton(a):`<div class="actions otp-card-actions"><div class="otp-card-tools">${copyManagerButton(a.id)}${btn('Edit','edit-account:'+a.id,'small','edit')}</div><button class="icon-btn account-delete" data-action="delete-account:${a.id}" aria-label="Nonaktifkan akun OTP ${esc(a.label)}" title="Hapus akun OTP">${icon('trash')}</button></div>`}</div></div>`).join('')||'<div class="card" style="grid-column:1/-1">'+empty('Belum ada akun','Tambahkan akun OTP untuk kategori ini.','key')+'</div>'}</div></section>`;}).join('')||`<div class="card">${empty('Belum ada kategori','Tambahkan kategori dan akun OTP untuk memulai.','key')}</div>`;
 if(!requestMode)return head+toolbar+(state.accounts.some(a=>a.lockedLegacy)?'<div class="info-box">Akun OTP lama sudah dipindahkan. Kode menunggu konfigurasi kunci enkripsi aplikasi sebelumnya.</div>':'')+exportToolbar()+directory;
 const requests=currentRequests().filter(r=>r.staff_id===state.user.id&&!r.requester_hidden_at);
 return `<div class="otp-request-page">${head}<div class="otp-request-layout"><section class="card otp-directory" aria-label="Daftar OTP"><div class="card-head"><h3>${icon('key')} Daftar OTP</h3>${pill(visibleAccounts().length+' akun','gold')}</div><div class="card-body">${toolbar}<div class="info-box">${isAdmin()?'Anda dapat meminta dan menyetujui OTP, termasuk milik sendiri.':'Clock In wajib sebelum meminta OTP. Anda hanya melihat akun yang ditujukan kepada Anda atau All Staff.'}${!isAdmin()&&!mayRequest(state.user,state.attendance)?'<div style="margin-top:8px">'+btn('Buka Clock In','go-attendance','','clock')+'</div>':''}</div>${directory}</div></section><aside class="card request-status" aria-label="Status request Anda"><div class="card-head"><h3>${icon('clock')} Status request Anda</h3>${pill(requests.length,'gold')}</div><div aria-live="polite">${requests.map(r=>requestItem(r)).join('')||empty('Belum ada request','Tekan Minta kode di daftar OTP sebelah kiri.')}</div></aside></div></div>`;
}
function showPendingOtpWarning(){
 modal('Permintaan OTP masih menunggu',`<div class="otp-pending-warning">
  <span class="otp-warning-icon">${icon('bell')}</span>
  <div>${pill('Menunggu persetujuan','gold')}
  <p>OTP ini sudah diminta. Jangan kirim permintaan berulang untuk OTP yang sama. Silakan tunggu hingga permintaan OTP ini di APPROVED atau meminta ulang jika OTP sudah di APPROVED tetapi kedaluwarsa.</p></div>
 </div><div class="modal-actions">${btn('Mengerti','close-modal','primary','check')}</div>`);
}
async function sendOtpRequest(id,confirmed=false){
 if(sendingRequests.has(id))return;
 const lock=requestLock(id);
 if(lock){
  if(!isAdmin()&&lock.status==='pending')showPendingOtpWarning();
  else toast('Tunggu permintaan OTP sebelumnya kedaluwarsa.');
  return;
 }
 if(!mayRequest(state.user,state.attendance))throw new Error('Clock In terlebih dahulu.');if(!visibleAccounts().some(a=>a.id===id))throw new Error('Akun OTP tidak tersedia untuk Anda.');
 sendingRequests.add(id);if(page==='request')renderPage();
 try{
  refreshVersion++;
  const {status,number,warnings}=await api('/requests','POST',{account_id:id,confirm_live_chat:confirmed});
  if(status==='confirmation_required'){
   const own=warnings.filter(w=>w.own).map(w=>'LIVE CHAT '+w.number).join(', ');
   const others=warnings.filter(w=>!w.own).map(w=>w.name).join(', ');
   const target={strong:'LIVE CHAT '+number};
   const note=[
    ...(own?['Anda sudah meminta OTP untuk ',{strong:own},' hari ini. ']:[]),
    ...(others?[target,' sudah diminta hari ini oleh ',{strong:others},'. ']:[]),
    'Apakah Anda yakin ingin meminta OTP untuk ',target,'?'
   ];
   await confirmAction('Konfirmasi LIVE CHAT '+number,note,()=>sendOtpRequest(id,true),'Yakin','primary');
   return;
  }
  await refresh(true);
  toast(status==='approved'?'Request OTP disetujui otomatis.':status==='pending'?'Request OTP terkirim. Menunggu persetujuan pengelola.':'Request OTP sebelumnya masih aktif.');
  if(status===null&&!isAdmin()&&requestLock(id)?.status==='pending')showPendingOtpWarning();
  if(status==='approved')await syncApprovedCodes();
 }finally{sendingRequests.delete(id);if(state&&page==='request')renderPage();}
}
let clockInBusy=false;
async function directClockIn(){
 if(clockInBusy||!state)return;
 if(onLeave(state.user.id))throw new Error('Anda sedang cuti. Clock In tersedia setelah cuti selesai.');
 if(!state.user.shift_id)throw new Error('Shift belum diatur. Hubungi pengelola.');
 if(attToday().some(a=>a.staff_id===state.user.id)){toast('Anda sudah Clock In untuk shift ini.');return;}
 const userId=state.user.id;
 clockInBusy=true;refreshVersion++;if(page==='attendance')renderPage();
 try{
  const result=await api('/attendance','POST',{action:'in'});
  if(state?.user.id!==userId)return;
  refreshVersion++;requestSyncVersion='';lastRequestAttempt=0;
  acceptAttendanceTime(result.serverTime);
  const row=result.attendance;
  if(row?.id&&row.staff_id===userId&&row.clock_in){
   state.attendance=[...state.attendance.filter(a=>a.id!==row.id&&!(a.staff_id===row.staff_id&&a.work_date===row.work_date)),row];
  }else{
   // Compatible with older backend responses; never display a fabricated attendance row.
   await refresh(true);
   if(state?.user.id!==userId)return;
   if(!attToday().some(a=>a.staff_id===userId))throw new Error('Clock In belum dapat diverifikasi. Silakan coba kembali.');
  }
  toast(result.alreadyClockedIn?'Anda sudah Clock In untuk shift ini.':'Clock In berhasil dicatat.');
 }finally{clockInBusy=false;if(state?.user.id===userId){if(page==='attendance')renderPage();else redrawRequestView();}}
}
function staffLeavePanel(){
 const day=today();
 const leaves=(state.leaves||[]).map(leave=>({leave,status:leaveStatus(leave,day)}))
  .filter(({status})=>status==='active'||status==='upcoming')
  .sort((a,b)=>(a.leave.staff_name||staffName(a.leave.staff_id)).localeCompare(b.leave.staff_name||staffName(b.leave.staff_id),'id'));
 const current=leaves.filter(({status})=>status==='active').length;
 const rows=leaves.map(({leave:l,status})=>`<tr>
  <td><strong>${esc(l.staff_name||staffName(l.staff_id))}</strong></td>
  <td>${rolePill(l.role||state.staff.find(s=>s.id===l.staff_id)?.role||'')}</td>
  <td>${esc(leaveDate(l.start_date))}</td><td>${esc(leaveDate(l.end_date))}</td>
  <td>${pill(status==='active'?'Sedang cuti':'Terjadwal',status==='active'?'gold':'info')}</td>
 </tr>`);
 return `<section class="card attendance-leave-card"><div class="card-head"><h3>${icon('calendar')} Staff cuti ${pill(current+' sedang cuti','gold')}</h3></div>${table(['Nama staff','Role','Mulai cuti','Sampai tanggal','Status'],rows)}</section>`;
}
function attendancePage(){const leave=(state.leaves||[]).find(l=>l.staff_id===state.user.id&&leaveStatus(l,today())==='active');const s=leave?null:state.shifts.find(s=>s.id===state.user.shift_id),a=attToday().find(a=>a.staff_id===state.user.id);return `<section class="card clock-card"><div class="card-head"><h3>${icon('clock')} Kehadiran saya</h3>${pill(s?'Shift '+s.name:'Belum ada shift','gold')}</div><div class="card-body"><div class="attendance-current-clock" aria-label="Tanggal dan jam WIB"><div class="attendance-date" data-workspace-date>${dateLabel()}</div><div class="attendance-clock-time"><span data-clock>${fullTime()}</span></div></div><p class="attendance-staff-name">${esc(state.user.name)}</p>${s?`<div class="shift-hours"><div class="hour-box"><span class="muted tiny">JAM MASUK</span><strong>${esc(shiftTime(s.start_time))}</strong></div><div class="hour-box"><span class="muted tiny">JAM PULANG</span><strong>${esc(shiftTime(s.end_time))}</strong></div></div><p class="muted tiny" style="margin-bottom:22px">Clock In dibuka 60 menit sebelum shift. ON TIME sampai ${shiftTime(s.start_time).slice(0,5)}:59 WIB.</p>`:''}${leave?`<div class="info-box">${icon('calendar')} Anda sedang cuti<br><strong>${esc(leaveDate(leave.start_date))} – ${esc(leaveDate(leave.end_date))}</strong><br>Setelah cuti selesai, hubungi CS LINE atau KAPTEN KASIR untuk mengatur shift.</div>`:''}${a?`<div class="attendance-status">${icon('check')} Clock In ${time(a.clock_in)} WIB <br><span class="tiny">${attendanceLateMinutes(a,state.shifts.find(shift=>shift.id===a.shift_id))>0?'TERLAMBAT':'ON TIME'}</span></div>`:''}<div class="attendance-actions"><button class="btn primary" data-action="clock-in" ${clockInBusy||a||!s||leave?'disabled':''}>${icon(a?'check':'clock')}${clockInBusy?'Menyimpan…':a?'Sudah Clock In':'Clock In sekarang'}</button>${btn('REQUEST KODE OTP','go-request','','key')}</div></div></section>`;}
function rangeStart(days){const date=new Date(today()+'T12:00:00Z');date.setUTCDate(date.getUTCDate()-(days-1));return date.toISOString().slice(0,10);}
function isSelectedRange(days,start=from,end=to){return end===today()&&start===rangeStart(days);}
function rangeButton(label,days){const selected=isSelectedRange(days);return `<button class="btn range-preset ${selected?'range-selected':''}" data-action="range:${days}" aria-pressed="${selected}">${label}</button>`;}
function syncRangeButtons(){const start=$('#f-from')?.value||from,end=$('#f-to')?.value||to;document.querySelectorAll('.range-preset').forEach(button=>{const selected=isSelectedRange(Number(button.dataset.action.split(':')[1]),start,end);button.classList.toggle('range-selected',selected);button.setAttribute('aria-pressed',String(selected));});}
function recapPage(){const present=recap.length,late=recap.filter(a=>a.late_minutes>0).length;return pageHead('Rekap absensi','Tinjau riwayat kehadiran dan unduh laporan tim.')+`<section class="card recap-filter-card"><div class="card-body"><div class="recap-fields">${field('DARI TANGGAL','from','date',from,'required')}${field('SAMPAI TANGGAL','to','date',to,'required')}<div class="actions">${rangeButton('Hari ini',1)}${rangeButton('3 hari',3)}${rangeButton('7 hari',7)}${btn('Lihat rekap','load-recap','primary','search')}${btn('Export CSV','export','','download')}</div></div></div></section><div class="metrics" style="grid-template-columns:repeat(3,1fr)">${metric('Catatan kehadiran',present,'Sesuai rentang terpilih','users')}${metric('Tepat waktu',present-late,'Sesuai jam masuk shift','check','green')}${metric('Terlambat',late,'Melewati menit jam masuk','clock','red')}</div>`+table(['Tanggal','Nama staff','Role','Shift','Clock In','Status'],recap.map(a=>`<tr><td>${esc(a.work_date.slice(0,10))}</td><td><strong>${esc(a.name||staffName(a.staff_id))}</strong></td><td>${rolePill(a.role||state.staff.find(s=>s.id===a.staff_id)?.role||'KASIR')}</td><td>${esc(a.shift_name||shiftName(a.shift_id))}</td><td>${time(a.clock_in)}</td><td>${pill(a.late_minutes?'Terlambat '+a.late_minutes+'m':'Tepat waktu',a.late_minutes?'danger':'success')}</td></tr>`),{tableClass:'attendance-recap-table'});}
let pkView=null;
async function loadPk(){
 const view={userId:state.user.id,data:null,error:''};
 pkView=view;
 try{view.data=await api('/pk');}catch(error){view.error=error.message;}
 if(pkView===view&&state?.user.id===view.userId&&page==='pk')renderPage();
}
function pkPage(){
 if(!pkView||pkView.userId!==state.user.id)void loadPk();
 const data=pkView.data;
 const canDelete=canDeletePkCategories(state.user.role)&&data?.categories.length;
 const actions=`<div class="actions">${canDelete?btn('HAPUS KATEGORI','pk-category-delete','danger','trash'):''}${data?btn('TAMBAH KATEGORI','pk-category','','plus')+btn('TAMBAH PK','pk-add','primary','plus'):''}</div>`;
 const heading=pageHead('KUMPULAN PK','',actions);
 if(pkView.error)return heading+`<div class="card card-body"><p role="alert">${esc(pkView.error)}</p>${btn('Coba lagi','pk-reload','','refresh')}</div>`;
 if(!data)return heading+'<p role="status">Memuat Kumpulan PK…</p>';
 if(!data.categories.length)return heading+`<div class="card">${empty('Belum ada kategori','Buat kategori sebelum menambahkan PK.')}</div>`;
 const active=pkView.categoryId||'all';
 const categories=new Map(data.categories.map(category=>[category.id,category.name]));
 const filters=[['all','Semua'],...categories].map(([id,label])=>
  `<button type="button" class="btn ${id===active?'primary':''}" aria-pressed="${id===active}" data-action="pk-filter:${esc(id)}">${esc(label)}</button>`
 ).join('');
 const searchField=`<label class="search pk-search">${icon('search')}<input id="pk-search" type="search"
  aria-label="Cari berdasarkan judul atau isi PK" placeholder="Cari judul atau isi PK…" value="${esc(pkView.search)}"></label>`;
 return heading+searchField+`<div class="pk-filters" role="group" aria-label="Filter kategori PK">${filters}</div>
  <div id="pk-results">${pkResults(pkView,categories)}</div>`;
}
function pkResults({data,categoryId,search},categories=new Map(data.categories.map(category=>[category.id,category.name]))){
 const query=search?.trim().toLocaleLowerCase('id-ID')||'';
 const cards=data.notes.filter(note=>
  (!categoryId||categoryId==='all'||note.category_id===categoryId)&&
  (!query||note.title.toLocaleLowerCase('id-ID').includes(query)||note.body.toLocaleLowerCase('id-ID').includes(query))
 ).map(note=>`<article class="card pk-row" data-pk-note="${esc(note.id)}">
  <div><div class="pk-category-label muted tiny">${esc(categories.get(note.category_id))}</div>
   <button type="button" class="pk-title" data-action="pk-open:${esc(note.id)}">${esc(note.title)}</button>${pkAttribution(note)}</div>
  <div class="pk-card-actions">${btn('Salin','pk-copy:'+note.id,'small')}</div>
 </article>`).join('');
 return cards?`<div class="pk-grid">${cards}</div>`:
  `<div class="card">${query?empty('PK tidak ditemukan','Coba kata kunci lain atau pilih Semua.'):empty('Belum ada PK','Tambahkan PK ke kategori ini.')}</div>`;
}
document.addEventListener('input',event=>{
 if(event.target.id!=='pk-search'||!pkView?.data)return;
 pkView.search=event.target.value;
 $('#pk-results').innerHTML=pkResults(pkView);
});
function pkAttribution(note){
 return `<div class="pk-attribution muted tiny"><span>Ditambahkan oleh ${esc(note.created_by_name)}</span>${note.edited_by_name?`<span>Terakhir diedit oleh ${esc(note.edited_by_name)}</span>`:''}</div>`;
}
function pkEditor(view,note){
 if(!view.data.categories.length){toast('Buat kategori terlebih dahulu.');return;}
 const categories=view.data.categories.map(category=>[category.id,category.name]);
 modal(note?'Edit PK':'Tambah PK',
  selectField('Kategori','category_id',categories,note?.category_id||view.categoryId)+
  field('Judul PK','title','text',note?.title||'','required maxlength="160"')+
  `<div class="field"><label for="pk-body">Isi PK</label><textarea id="pk-body" name="body" rows="8" required maxlength="15000">${esc(note?.body||'')}</textarea></div>`,
  async values=>{
   const updated=await api(note?'/pk/'+note.id:'/pk',note?'PUT':'POST',values);
   view.data.notes=[updated,...view.data.notes.filter(entry=>entry.id!==updated.id)];
   toast('PK tersimpan.');
  });
}
async function pkAction(action,id){
 if(!state||page!=='pk'||!allowedNav(['pk'])||!canUseMenu('pk',state.user.role))return;
 if(action==='pk-reload'){void loadPk();renderPage();return;}
 const view=pkView;
 if(!view?.data)return;
 if(action==='pk-filter'){
  if(id!=='all'&&!view.data.categories.some(category=>category.id===id))return;
  view.categoryId=id;
  renderPage();
  $('.pk-filters [aria-pressed="true"]')?.focus();
  return;
 }
 const note=view.data.notes.find(entry=>entry.id===id);
 if(action==='pk-category'){
  modal('Tambah Kategori',field('Nama kategori','name','text','','required maxlength="80"'),async values=>{
   const category=await api('/pk/categories','POST',values);
   view.data.categories.push(category);
   view.data.categories.sort((a,b)=>a.name.localeCompare(b.name,'id'));
   toast('Kategori tersimpan.');
  });
 }else if(action==='pk-category-delete'&&canDeletePkCategories(state.user.role)){
  const categories=view.data.categories.map(category=>[category.id,category.name]);
  if(!categories.length)return;
  modal('Hapus Kategori PK',
   '<p class="muted">Kategori yang masih berisi PK harus dikosongkan terlebih dahulu.</p>'+
   selectField('Kategori','category_id',categories,view.categoryId)+
   '<p class="muted">Kategori yang dipilih akan dihapus permanen.</p>',
   async ({category_id})=>{
    await api('/pk/categories/'+category_id,'DELETE',{});
    view.data.categories=view.data.categories.filter(category=>category.id!==category_id);
    if(view.categoryId===category_id)view.categoryId='all';
    toast('Kategori PK dihapus.');
   });
  const submit=$('#modal-form [type="submit"]');
  submit.textContent='Hapus kategori';
  submit.className='btn danger';
 }else if(action==='pk-add'||(action==='pk-edit'&&note)){
  pkEditor(view,note);
 }else if(note&&action==='pk-copy'){
  await navigator.clipboard.writeText(note.body);
  toast('Isi PK disalin.');
 }else if(note&&action==='pk-open'){
  modal(esc(note.title),`<div class="pk-body">${esc(note.body)}</div>${pkAttribution(note)}
   <div class="modal-actions">${btn('Salin','pk-copy:'+note.id)+btn('Edit','pk-edit:'+note.id)+btn('Hapus','pk-delete:'+note.id,'danger','trash')}</div>`);
 }else if(note&&action==='pk-delete'){
  await confirmAction('Hapus PK?',['Hapus ',{strong:note.title},'?'],async()=>{
   await api('/pk/'+note.id,'DELETE',{});
   view.data.notes=view.data.notes.filter(entry=>entry.id!==note.id);
   toast('PK dihapus.');
  },'Hapus');
 }
}
document.addEventListener('dblclick',event=>{
 const row=event.target.closest('[data-pk-note]');
 if(row&&!event.target.closest('button'))void pkAction('pk-open',row.dataset.pkNote);
});
// Data management uses an explicit preview and never polls the database in the background.
let dataManagementView=null,permissionHistoryView=null;
const dataLabels={
 requests:['Riwayat Request OTP','Request sebelum tanggal batas; request dan persetujuan yang masih berlaku dilindungi.'],
 recap:['Rekap harian / absensi','Absensi sebelum tanggal batas; tanggal hari ini tidak ikut dihapus.'],
 leaves:['Riwayat cuti','Cuti berakhir sebelum tanggal batas atau telah dibatalkan sebelum tanggal batas.'],
 permissions:['Riwayat izin staff','Hanya izin selesai sebelum tanggal batas. Pilih riwayat untuk menghapus catatan tertentu, termasuk hari ini. Jatah izin hari ini tetap dihitung.'],
 audit:['Log aktivitas','Hapus seluruh log umum, termasuk hari ini. Penanda sistem yang dibutuhkan dan catatan penghapusan baru tetap tersimpan.']
};
const formatDataCount=n=>Number(n).toLocaleString('id-ID');
function dataManagementPage(){
 const view=dataManagementView?.userId===state.user.id?dataManagementView:null;
 const cutoff=view?.before||today();
 const header=pageHead('Kelola Data','Kelola riwayat aktivitas harian staff.',btn('Periksa data','data-reload','primary','refresh'));
 const controls=`<section class="card data-cleanup-controls"><div class="card-body"><div class="info-box">${icon('shield')} Penghapusan permanen tidak bisa dibatalkan. Periksa jumlah, tanggal, dan jenis data sebelum melanjutkan. Riwayat staff yang dikeluarkan tidak otomatis dihapus.</div><div class="actions"><div class="field"><label for="data-before">Hapus riwayat sebelum tanggal (WIB, tidak termasuk tanggal ini)</label><input type="date" id="data-before" max="${today()}" value="${esc(cutoff)}"></div>${btn('Sebelum hari ini','data-cutoff:1','','calendar')}${btn('Lebih dari 7 hari','data-cutoff:8','','calendar')}${btn('Lebih dari 30 hari','data-cutoff:31','','calendar')}${btn('Hitung ulang','data-reload','primary','refresh')}</div></div></section>`;
 if(!view?.data)return header+controls+empty(view?.error?'Tidak dapat memuat data':'Memuat jumlah data…',view?.error||'Tekan Periksa data jika jumlah belum tampil.');
 const available=view.data.scopes||[];
 const scopes=Object.keys(dataLabels).map(id=>available.find(row=>row.id===id)).filter(Boolean);
 const total=scopes.reduce((sum,row)=>sum+Number(row.total),0),eligible=scopes.reduce((sum,row)=>sum+Number(row.eligible),0);
 return header+controls+`<div class="metrics data-cleanup-metrics">${metric('Total riwayat',formatDataCount(total),'Riwayat aktivitas staff','list')}${metric('Bisa dihapus',formatDataCount(eligible),'Sesuai aturan pembersihan','trash')}</div><div class="section-title"><h3>Riwayat yang dapat dibersihkan</h3></div>`+
 table(['Jenis data','Total','Bisa dihapus','Dipertahankan','Aksi'],scopes.map(row=>`<tr><td><strong>${esc(dataLabels[row.id][0])}</strong><div class="muted tiny">${esc(dataLabels[row.id][1])}</div></td><td>${formatDataCount(row.total)}</td><td>${pill(formatDataCount(row.eligible),row.eligible?'gold':'')}</td><td><span class="muted">${formatDataCount(Number(row.total)-Number(row.eligible))}</span></td><td><div class="actions cleanup-row-actions"><button class="btn small danger" data-action="data-delete:${esc(row.id)}" ${row.eligible?'':'disabled'} title="${row.eligible?'Hapus data yang memenuhi kriteria':'Tidak ada data yang memenuhi kriteria'}">${icon('trash')} Hapus permanen</button>${row.id==='requests'?btn('Pilih riwayat','data-requests','small','list'):row.id==='recap'?btn('Pilih absensi','data-recap','small','calendar'):row.id==='permissions'?btn('Pilih riwayat','data-permissions:0','small','list'):''}</div>${!row.eligible&&row.total?'<div class="muted tiny">Di luar kriteria atau masih digunakan</div>':''}</td></tr>`))+
 `<p class="muted tiny">Akun staff, akun OTP, kategori, shift, dan pengaturan tetap dikelola melalui menu masing-masing.</p>`+permissionCleanupPanel();
}
async function loadDataManagement(before=today()){
 if(!isAdmin()||page!=='data-management')return;
 const view={userId:state.user.id,before,data:null,error:''};dataManagementView=view;renderPage();
 try{if(!validLeaveDates(before,before)||before>today())throw new Error('Pilih batas tanggal yang valid dan tidak melewati hari ini.');view.data=await api('/data-management?before='+encodeURIComponent(before));}
 catch(e){view.error=e.message;}
 if(dataManagementView===view&&state?.user.id===view.userId&&page==='data-management')renderPage();
}
function permissionCleanupPanel(){
 const v=permissionHistoryView;
 if(!v||v.userId!==state.user.id)return '';
 const controls='<div class="permission-section-head"><h2 class="section-title">'+icon('list')+' Riwayat izin staff</h2>'+btn('Tutup','data-permissions-close','','close')+'</div>';
 if(!v.data)return '<section class="permission-section" id="permission-cleanup">'+controls+empty(v.error?'Gagal memuat riwayat':'Memuat riwayat izin…',v.error||'')+'</section>';
 const {rows,total}=v.data;
 const pages=Math.max(1,Math.ceil(total/50)),number=Math.floor(v.offset/50)+1;
 return '<section class="permission-section" id="permission-cleanup">'+controls+
 '<p class="muted tiny permission-history-note">Hapus catatan izin yang sudah selesai. Penghapusan permanen tidak menambah sisa jatah izin harian.</p>'+
 permissionHistory(rows,true,false)+
 '<div class="actions permission-history-pages"><span class="muted tiny">Halaman '+number+' dari '+pages+' · '+formatDataCount(total)+' catatan</span>'+
 (v.offset>0?btn('Sebelumnya','data-permissions:'+Math.max(0,v.offset-50),'small','list'):'')+
 (v.offset+50<total?btn('Berikutnya','data-permissions:'+(v.offset+50),'small','list'):'')+'</div></section>';
}
async function loadPermissionCleanup(offset=0,scroll=false){
 if(!isAdmin()||page!=='data-management')return;
 const v={userId:state.user.id,offset,data:null,error:''};permissionHistoryView=v;renderPage();
 try{
  v.data=await api('/permissions/history?offset='+offset);
  if(permissionHistoryView!==v||state?.user.id!==v.userId||page!=='data-management')return;
  if(offset>0&&offset>=v.data.total)return loadPermissionCleanup(Math.max(0,Math.floor((v.data.total-1)/50)*50),scroll);
 }catch(e){v.error=e.message;}
 if(permissionHistoryView===v&&state?.user.id===v.userId&&page==='data-management'){renderPage();if(scroll)$('#permission-cleanup')?.scrollIntoView({behavior:'smooth',block:'start'});}
}
async function deletePermissionHistory(id){
 if(!isAdmin()||page!=='data-management')return;
 const v=permissionHistoryView,r=v?.data?.rows.find(row=>row.id===id);
 if(!r)return;
 await confirmAction('Hapus riwayat izin?', ['Riwayat izin ',{strong:r.staff_name},' — '+r.type_name+' ('+permissionDate(r.started_at)+') akan dihapus permanen. Jatah izin harian yang sudah dipakai tetap dihitung.'],async()=>{
  await api('/permissions/history/'+id,'DELETE',{confirm:true});
  await loadDataManagement(dataManagementView?.before||today());
  await loadPermissionCleanup(v.offset);
  toast('Riwayat izin staff dihapus permanen.');
 },'Hapus permanen');
}
async function purgeDataScope(id){
 if(!isAdmin()||page!=='data-management'||!Object.hasOwn(dataLabels,id))return;
 const view=dataManagementView,row=view?.data?.scopes.find(r=>r.id===id);
 if(!row||!row.eligible)return;
 if($('#data-before')?.value!==view.before){await loadDataManagement($('#data-before')?.value);toast('Jumlah diperbarui. Periksa sebelum menghapus.');return;}
 await confirmAction('Hapus data permanen?',[{strong:formatDataCount(row.eligible)+' baris '+dataLabels[id][0]},' akan dihapus permanen dari database. ',['requests','recap','leaves','permissions'].includes(id)?'Batas tanggal: '+view.before+' (WIB, tidak termasuk tanggal batas). ':'',dataLabels[id][1],' Tindakan ini tidak bisa dibatalkan.'],async()=>{
  let result;
  try{result=await api('/data-management/'+id,'DELETE',{before:view.before,expected:row.eligible,confirm:true,auditBefore:view.data.auditBefore});}
  catch(error){if(error.status===409)await loadDataManagement(view.before);throw error;}
  if(id!=='audit')await refresh(true).catch(()=>{});
  await loadDataManagement(view.before);if(id==='permissions'&&permissionHistoryView)await loadPermissionCleanup(permissionHistoryView.offset);toast(formatDataCount(result.deleted)+' baris dihapus.'+(id==='audit'?' Penanda sistem dan aktivitas baru dapat tetap tercatat.':''));
 },'Hapus permanen');
}
async function removeStaffFromDirectory(kind,id){
 if(!isAdmin())return;
 const record=state[kind].find(row=>row.id===id);
 if(!record)return;
 await confirmAction('Keluarkan staff dari daftar?',['Nama ',{strong:record.name},' dihapus dari Whitelist dan Daftar Staff. Akun tidak dapat login kembali, sesi dicabut, dan request yang masih menunggu dibatalkan. Riwayat OTP, absensi, cuti dan catatan tetap tersimpan.'],async()=>{
  await api('/'+kind+'/'+id,'DELETE',{});await refresh(true);toast('Staff dikeluarkan. Riwayat tetap disimpan.');
 },'Hapus dari daftar');
}
// Shared media stays outside the rerendered dashboard. Only metadata is polled.
const themePresets=[
 {id:'christmas',name:'Natal',description:'Santa Claus, salju turun & pohon Natal',symbol:'❄'},
 {id:'new-year',name:'Tahun Baru',description:'Kembang api emas & langit sapphire',symbol:'✦'},
 {id:'lunar-new-year',name:'Imlek Chinese',description:'Lampion merah berayun & kilau emas',symbol:'福'},
 {id:'eid',name:'Idul Fitri',description:'Bulan sabit emas & ketupat anyaman',symbol:'☾'},
 {id:'independence',name:'17 Agustus',description:'Bendera berkibar & pita merah putih',symbol:'🇮🇩'},
 {id:'classic',name:'Classic Glass',description:'Biru sapphire, kaca premium & kilau lembut',symbol:'◇'},
 {id:'custom',name:'Background kustom',description:'Gambar, GIF atau video pilihan Anda',symbol:'▧'}
];
const backgroundDefault={revision:0,mediaId:null,opacity:65,brightness:85,byteSize:0,preset:'classic',schedules:[],lastActivation:null};
const presetOf=meta=>themePresets.some(t=>t.id===meta?.preset)?meta.preset:meta?.mediaId?'custom':'classic';
const presetInfo=id=>themePresets.find(t=>t.id===id)||themePresets[5];
// Original illustration atlas, served as one small static asset; CSS fallback. No animation timers.
const sceneSymbols={christmas:['❄','❅','✧'],'new-year':['✦','✧','·'],'lunar-new-year':['✦','✧','·'],eid:['✧','✦','·'],independence:['✦','✧','·'],classic:['◇','✧','·']};
const sceneArt={
 santa:'<span class="fest-santa"><i class="santa-body"></i><i class="santa-arm"></i><i class="santa-head"><i class="santa-beard"></i><i class="santa-hat"></i><i class="santa-eyes"></i></i><i class="santa-belt"></i><i class="santa-boots"></i></span>',
 tree:'<span class="fest-tree"><i class="tree-star">✦</i><i class="tree-tier tree-1"></i><i class="tree-tier tree-2"></i><i class="tree-tier tree-3"></i><i class="tree-lights"></i><i class="tree-gift"></i></span>',
 lantern:'<span class="fest-lantern"><i class="lantern-cord"></i><i class="lantern-globe"><i>福</i></i><i class="lantern-cap"></i><i class="lantern-tassel"></i></span>',
 fireworks:'<span class="fest-firework"><i class="firework-rocket"></i><i class="firework-rays"></i><i class="firework-sparks"></i><i class="firework-center"></i></span>',
 moon:'<span class="fest-moon"><i class="moon-disc"></i><i class="moon-star">✦</i><i class="moon-star-small">✧</i></span>',
 ketupat:'<span class="fest-ketupat"><i class="ketupat-cord"></i><i class="ketupat-weave"></i><i class="ketupat-tail"></i></span>',
 flag:'<span class="fest-flag"><i class="flag-pole"></i><i class="flag-cloth">'+Array.from({length:9},(_,i)=>'<b style="--wave-delay:-'+(i*.17)+'s"></b>').join('')+'</i></span>',
 ribbon:'<span class="fest-ribbon"><i></i><i></i><i></i><i></i><i></i></span>',
 crystal:'<span class="fest-crystal"><i></i><i></i><i></i></span>'
};
// A single same-origin WebP is cached by the browser. Original CSS drawings are
// kept as a fallback until it has loaded and decoded. No database access.
let premiumAtlasLoading=false;
function preparePremiumAtlas(){
 if(premiumAtlasLoading||typeof Image!=='function')return;
 premiumAtlasLoading=true;
 const art=new Image();
 art.onload=()=>{document.documentElement.dataset.premiumArt='ready';};
 art.onerror=()=>{premiumAtlasLoading=false;};
 art.src='/assets/seasonal-premium.webp';
}
const premiumArt=(art)=>{
 const segments=art==='flag'?Array.from({length:22},(_,i)=>'<i class="premium-flag-segment" style="--clip-l:'+(i*100/22).toFixed(3)+'%;--clip-r:'+((21-i)*100/22).toFixed(3)+'%;--wave-delay:-'+(i*.08).toFixed(2)+'s;--amplitude:'+(i<3?0:Math.min(3.3,(i-2)*.19)).toFixed(2)+'%"></i>').join(''):'';
 return '<span class="premium-art premium-art-'+art+'" aria-hidden="true">'+segments+'</span>';
};
const premiumThumb={christmas:'santa','new-year':'fireworks','lunar-new-year':'lantern',eid:'moon',independence:'flag',classic:'crystal'};
const scenePairs={christmas:[['santa','tree'],['tree','santa']], 'new-year':[['fireworks','fireworks'],['fireworks','fireworks']], 'lunar-new-year':[['lantern','lantern'],['lantern','lantern']],eid:[['moon','ketupat'],['ketupat','moon']],independence:[['flag','ribbon'],['ribbon','flag']],classic:[['crystal','crystal'],['crystal','crystal']]};
// Rails keep the main animation in the side gutters. A separate shallow scene
// is displayed on narrow screens and inside the preview, never above text.
function renderSeasonEffects(layer,preset,opacity=65,brightness=85){
 if(!layer)return;
 layer.style.setProperty('--scene-intensity',String(Math.max(0,Math.min(100,opacity))/100));
 layer.style.setProperty('--scene-brightness',String(Math.max(25,Math.min(120,brightness))/100));
 layer.hidden=!Object.hasOwn(sceneSymbols,preset);
 if(layer.dataset.scene===preset)return;
 layer.dataset.scene=preset;
 const symbols=sceneSymbols[preset],pairs=scenePairs[preset];
 if(!symbols){layer.replaceChildren();return;}
 preparePremiumAtlas();
 const rails=pairs.map((pair,index)=>'<div class="scene-rail scene-rail-'+index+'">'+pair.map((art,i)=>'<div class="scene-ornament scene-ornament-'+art+'" style="--motion-delay:-'+(index*2.1+i*1.4)+'s">'+sceneArt[art]+premiumArt(art)+'</div>').join('')+'</div>').join('');
 const points=[[3,8,25],[94,13,20],[6,40,18],[93,44,26],[5,71,23],[90,81,16],[21,5,21],[78,23,18],[16,91,22],[72,94,16],[37,3,15],[62,81,17],[11,18,28],[85,55,22],[4,88,18],[96,66,25],[19,35,16],[79,15,18]];
 layer.innerHTML=rails+points.map(([x,y,size],i)=>'<i class="scene-particle scene-kind-'+(i%3)+'" style="--x:'+x+'%;--y:'+y+'%;--size:'+size+'px;--delay:-'+(i*1.1)+'s;--duration:'+(5+i%5*1.35)+'s">'+symbols[i%3]+'</i>').join('');
}
const backgroundFormats=['image/jpeg','image/png','image/gif','image/webp','video/mp4','video/webm'];
const currentBackground=()=>state?.background||backgroundDefault;
// The public response is projected again client-side. Never retain media or staff data.
const appearanceCacheKey='otp-public-appearance-v1';
const appearanceColors={classic:'#15283e',christmas:'#102a25','new-year':'#111b35','lunar-new-year':'#35151d',eid:'#112e2e',independence:'#311d2b',custom:'#1b2b41'};
function restoredAppearance(){
 try{const saved=JSON.parse(localStorage.getItem(appearanceCacheKey)||'null');if(saved&&Object.hasOwn(appearanceColors,saved.preset)&&saved.preset!=='custom')return authAppearance(saved);}catch{}
 return authAppearance(backgroundDefault);
}
function rememberAppearance(meta){
 const safe=authAppearance(meta),serialized=JSON.stringify(safe);
 try{if(localStorage.getItem(appearanceCacheKey)!==serialized)localStorage.setItem(appearanceCacheKey,serialized);}catch{}
 return safe;
}
let authTheme=restoredAppearance(),authThemeLastAttempt=0,authThemeChecking=false;
function authAppearance(meta){
 const preset=presetOf(meta);
 return {preset:preset==='custom'?'classic':preset,opacity:Number.isInteger(meta?.opacity)?Math.max(0,Math.min(100,meta.opacity)):65,brightness:Number.isInteger(meta?.brightness)?Math.max(25,Math.min(120,meta.brightness)):85};
}
async function syncAuthTheme(force=false,startup=false){
 if(state||!configured||(!startup&&document.hidden)||authThemeChecking||(!startup&&!$('#auth-form')))return;
 const now=Date.now();if(!force&&now-authThemeLastAttempt<30000)return;
 authThemeChecking=true;authThemeLastAttempt=now;
 try{
  const result=await api('/auth-theme');
  if(!state&&(startup||$('#auth-form'))){authTheme=rememberAppearance(result.theme);applyGlobalBackground();}
 }catch{/* Appearance is optional: keep the current theme and never block login. */}
 finally{authThemeChecking=false;}
}
let bgDraft=null,bgFile=null,bgObjectUrl='',bgBusy=false,bgLastCheck=0,bgLastAttempt=0,bgChecking=false;
let bgVideoPath='',bgVideoUrl='',bgVideoFetch=null,bgVideoRetryAt=0;
function mediaPath(meta){return meta?.mediaId&&/^[a-f0-9-]{36}$/i.test(meta.mediaId)?'/api/background/media/'+meta.mediaId:'';}
function populateBackground(layer,src,mime,opacity,brightness){
 if(!layer)return;
 layer.style.setProperty('--bg-media-opacity',String(Math.max(0,Math.min(100,opacity))/100));
 layer.style.setProperty('--bg-media-brightness',String(Math.max(25,Math.min(120,brightness))/100));
 if(layer.dataset.mediaSrc===src)return;
 layer.dataset.mediaSrc=src;
 layer.replaceChildren();
 if(!src)return;
 const video=mime?.startsWith('video/'),el=document.createElement(video?'video':'img');
 if(video){el.muted=true;el.defaultMuted=true;el.autoplay=!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;el.loop=true;el.playsInline=true;el.preload='auto';}
 else {el.alt='';el.decoding='async';}
 el.src=src;el.setAttribute('aria-hidden','true');
 if(layer.id==='background-preview-media')el.addEventListener('error',()=>{const status=$('#background-preview-status');if(status)status.textContent='Media tidak dapat diputar di browser ini. Pilih format atau codec lain.';});
 layer.append(el);
 if(video&&document.hidden)el.pause();
}
function updateBackgroundVideo(){
 const video=$('#dashboard-background video');
 if(video){if(document.hidden||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)video.pause();else video.play().catch(()=>{});}
}
function applyGlobalBackground(){
 const meta=state?currentBackground():authTheme,preset=presetOf(meta),src=state&&preset==='custom'?mediaPath(meta):'';
 themeMusic.setContext(state?.user?.id,preset);
 const layer=$('#dashboard-background');
 if(!layer)return;
 if(preset)document.documentElement.dataset.seasonalTheme=preset;else delete document.documentElement.dataset.seasonalTheme;
 const color=appearanceColors[preset]||'#141a1d';
 document.documentElement.style?.setProperty('--startup-bg',color);
 const themeColor=$('meta[name="theme-color"]');if(themeColor)themeColor.content=color;
 renderSeasonEffects($('#seasonal-background'),state?preset:'',meta.opacity,meta.brightness);
 renderSeasonEffects($('#seasonal-strip'),state?preset:'',meta.opacity,meta.brightness);
 renderSeasonEffects($('#auth-stage-effects'),state?'':preset,meta.opacity,meta.brightness);
 renderSeasonEffects($('#auth-mini-scene'),state?'':preset,meta.opacity,meta.brightness);
 const video=!!src&&meta.mimeType?.startsWith('video/');
 const path=video?src:'';
 if(path!==bgVideoPath){
  bgVideoFetch?.abort();bgVideoFetch=null;bgVideoRetryAt=0;
  if(bgVideoUrl)URL.revokeObjectURL(bgVideoUrl);
  bgVideoPath=path;bgVideoUrl='';
 }
 // Fetch a small video once; replay its local Blob instead of repeated database Range reads.
 if(video&&!bgVideoUrl&&!bgVideoFetch&&Date.now()>=bgVideoRetryAt&&!document.hidden){
  const controller=new AbortController();bgVideoFetch=controller;
  fetch(path,{credentials:'same-origin',signal:controller.signal}).then(response=>{
   if(!response.ok)throw new Error('Video tidak tersedia.');return response.blob();
  }).then(blob=>{
   if(bgVideoFetch!==controller||bgVideoPath!==path||!state)return;
   bgVideoUrl=URL.createObjectURL(blob);applyGlobalBackground();
   if(page==='background'&&!bgFile)renderBackgroundPreview();
  }).catch(()=>{if(bgVideoFetch===controller)bgVideoRetryAt=Date.now()+15000;}).finally(()=>{if(bgVideoFetch===controller)bgVideoFetch=null;});
 }
 const shown=video?bgVideoUrl:src;
 document.documentElement.toggleAttribute('data-custom-background',!!shown);
 layer.hidden=!shown;
 populateBackground(layer,shown,meta.mimeType,meta.opacity,meta.brightness);
 updateBackgroundVideo();
}
function acceptBackground(meta){
 if(!state)return;
 bgLastCheck=Date.now();
 const next=meta||backgroundDefault;
 if((next.revision||0)<(currentBackground().revision||0))return;
 state.background=next;rememberAppearance(next);applyGlobalBackground();if(page==='background'&&bgDraft)renderBackgroundPreview();
}
function clearBackgroundDraft(){
 if(bgObjectUrl)URL.revokeObjectURL(bgObjectUrl);
 bgObjectUrl='';bgFile=null;bgDraft=null;
}
function initBackgroundDraft(){if(!bgDraft)bgDraft={...currentBackground(),preset:presetOf(currentBackground())};}
const scheduleWib=value=>new Date(value).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})+' WIB';
function backgroundScheduleList(meta=currentBackground()){
 const list=Array.isArray(meta.schedules)?meta.schedules:[];
 const last=meta.lastActivation;
 return '<div class="schedule-heading"><div><h2>Jadwal tema</h2><p class="muted">Otomatis berlaku untuk seluruh staff · WIB</p></div><span class="pill gold">'+list.length+' terjadwal</span></div>'+
 (last?'<div class="schedule-applied">'+icon('check')+'<span><strong>'+esc(presetInfo(last.preset).name)+'</strong> diterapkan '+esc(scheduleWib(last.activateAt))+'</span></div>':'')+
 (list.length?'<div class="theme-schedule-list">'+list.map(item=>'<div class="theme-schedule-row"><span class="schedule-theme-icon" data-seasonal-theme="'+esc(presetOf(item))+'">'+esc(presetInfo(item.preset).symbol)+'</span><div class="schedule-theme-copy"><strong>'+esc(presetInfo(item.preset).name)+'</strong><span>'+esc(scheduleWib(item.activateAt))+'</span><small>Intensitas '+esc(item.opacity)+'% · Kecerahan '+esc(item.brightness)+'%</small></div><button class="icon-btn schedule-cancel" data-action="background-schedule-cancel:'+esc(item.id)+'" title="Batalkan jadwal" aria-label="Batalkan jadwal '+esc(presetInfo(item.preset).name)+'">'+icon('trash')+'</button></div>').join('')+'</div>':'<p class="schedule-empty muted">Belum ada jadwal mendatang.</p>');
}
function renderBackgroundSchedule(){
 const box=$('#background-schedule-list');if(!box)return;
 const meta=currentBackground(),key=JSON.stringify([meta.schedules||[],meta.lastActivation||null]);
 if(box.dataset.scheduleKey!==key){box.dataset.scheduleKey=key;box.innerHTML=backgroundScheduleList(meta);}
}
function scheduleBackground(){
 if(!isAdmin()||page!=='background'||!bgDraft||bgBusy)return;
 const settings={preset:presetOf(bgDraft),opacity:bgDraft.opacity,brightness:bgDraft.brightness};
 if(settings.preset==='custom')throw new Error('Jadwal otomatis tersedia untuk enam tema bawaan. Background kustom hanya dapat diterapkan sekarang.');
 const next=new Date(Date.now()+8*3600000).toISOString();
 const minDate=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
 modal('Terapkan sesuai jadwal', '<div class="schedule-modal-feature" data-seasonal-theme="'+settings.preset+'"><span>'+esc(presetInfo(settings.preset).symbol)+'</span><div><strong>'+esc(presetInfo(settings.preset).name)+'</strong><small>Intensitas '+settings.opacity+'% · Kecerahan '+settings.brightness+'%</small></div></div><div class="form-grid">'+field('TANGGAL (WIB)','date','date',next.slice(0,10),'required min="'+minDate+'"')+field('JAM (WIB)','time','time',next.slice(11,16),'required')+'</div><p class="muted">Saat waktunya tiba, tema ini otomatis menggantikan tema aktif. Tema sekarang tetap berlaku sampai jadwal tersebut. Jadwal selanjutnya tidak dihapus.</p>',async b=>{
  const userId=state.user.id;bgBusy=true;
  try{
   const result=await api('/background/schedules','POST',{...settings,localDateTime:b.date+'T'+b.time});
   if(state?.user.id!==userId)return;
   acceptBackground(result.background);clearBackgroundDraft();toast('Jadwal tema berhasil disimpan.');
  }finally{bgBusy=false;}
 });
 const submit=$('#modal-form [type="submit"]');if(submit)submit.textContent='Simpan jadwal';
}
function renderBackgroundPreview(){
 if(page!=='background'||!bgDraft)return;
 const preset=presetOf(bgDraft),custom=preset==='custom';
 const stage=$('#background-preview');if(stage)stage.dataset.seasonalTheme=preset;
 renderSeasonEffects($('#background-preview-effects'),preset,bgDraft.opacity,bgDraft.brightness);
 for(const button of document.querySelectorAll('[data-theme-pick]'))button.setAttribute('aria-pressed',String(button.dataset.themePick===preset));
 const active=$('#background-active-preset');if(active)active.textContent=presetInfo(presetOf(currentBackground())).name;
 renderBackgroundSchedule();
 const scheduleButton=$('[data-action="background-schedule"]');if(scheduleButton){scheduleButton.disabled=custom;scheduleButton.title=custom?'Jadwal tersedia untuk enam tema bawaan':'';}
 const selected=$('#background-preview-title');if(selected)selected.textContent=presetInfo(preset).name;
 const mediaSettings=$('#background-custom-media');if(mediaSettings)mediaSettings.hidden=!custom;
 const previewSrc=custom?(bgObjectUrl||(mediaPath(bgDraft)===bgVideoPath&&bgVideoUrl?bgVideoUrl:mediaPath(bgDraft))):'';
 const previewLayer=$('#background-preview-media');if(previewLayer?.dataset.mediaSrc!==previewSrc){const status=$('#background-preview-status');if(status)status.textContent='';}
 if(previewLayer)previewLayer.hidden=!previewSrc;
 populateBackground(previewLayer,previewSrc,bgFile?.type||bgDraft.mimeType,bgDraft.opacity,bgDraft.brightness);
 const name=$('#background-file-label');if(name)name.textContent=bgFile?bgFile.name+' · '+(bgFile.size/1024/1024).toFixed(2)+' MB':bgDraft.mediaId?(bgDraft.fileName||'Background aktif')+' · '+(bgDraft.byteSize/1024/1024).toFixed(2)+' MB':'Belum ada media khusus';
 for(const key of ['opacity','brightness']){const output=$('#background-'+key+'-value');if(output)output.textContent=bgDraft[key]+'%';}
}
function backgroundPage(){
 initBackgroundDraft();preparePremiumAtlas();
 const selected=presetOf(bgDraft),active=presetOf(currentBackground());
 const tile=t=>'<button class="season-card" type="button" data-theme-pick="'+t.id+'" data-action="background-theme:'+t.id+'" aria-pressed="'+(selected===t.id)+'"><span class="season-thumbnail" data-seasonal-theme="'+t.id+'" aria-hidden="true"><span class="theme-art theme-art-'+t.id+'">'+t.symbol+'</span>'+(premiumThumb[t.id]?'<span class="premium-thumbnail-art premium-art-'+premiumThumb[t.id]+'"></span>':'')+'<i></i><i></i><i></i></span><span class="season-card-copy"><strong>'+t.name+'</strong><small>'+t.description+'</small></span><span class="season-selection">'+icon('check')+'</span></button>';
 return pageHead('Pengaturan Tema & Background','Tema global untuk seluruh staff. Terapkan sekarang atau atur jadwal otomatis.','<span class="pill gold">CS LINE &amp; KAPTEN KASIR</span>')+
 `<div class="theme-library-layout"><section class="card background-settings season-library"><div class="season-library-head"><div><h2>Pilih tema dashboard</h2><p class="muted">Tema siap pakai</p></div><span class="pill success">Aktif: <strong id="background-active-preset">${presetInfo(active).name}</strong></span></div>
 <div class="season-grid">${themePresets.slice(0,6).map(tile).join('')}</div><div class="season-custom-choice">${tile(themePresets[6])}</div>
 <div id="background-custom-media" ${selected==='custom'?'':'hidden'}><h2>Media background</h2><p class="muted">Gunakan file pribadi hingga 5 MB. Media tersimpan tetap tersedia ketika memilih tema lain.</p>
 <label class="background-upload" for="background-file">${icon('plus')}<strong>Pilih file background</strong><span>JPEG, PNG, GIF, WebP, MP4, WebM · maksimal 5 MB</span></label><input id="background-file" type="file" accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm" class="background-file-input">
 <p id="background-file-label" class="muted background-file-label"></p></div>
 <div class="background-range"><label for="background-opacity">Intensitas dekorasi / media <strong id="background-opacity-value">${bgDraft.opacity}%</strong></label><input id="background-opacity" type="range" min="0" max="100" value="${bgDraft.opacity}"><div class="range-ends"><span>Transparan</span><span>Jelas</span></div></div>
 <div class="background-range"><label for="background-brightness">Kecerahan dekorasi / media <strong id="background-brightness-value">${bgDraft.brightness}%</strong></label><input id="background-brightness" type="range" min="25" max="120" value="${bgDraft.brightness}"><div class="range-ends"><span>Redup</span><span>Terang</span></div></div>
 <div class="info-box background-note">${icon('shield')}<span>Animasi berada di sisi dashboard atau ruang dekorasi khusus, tidak menutupi teks. Jika perangkat mengaktifkan pengurangan gerak, dekorasi tampil tanpa gerakan. Tema tidak mengubah data atau izin staff.</span></div>
 <div class="theme-apply-options"><h2>Terapkan tema</h2><div class="actions background-actions">${btn('Terapkan sekarang','background-save','primary','check')}${btn('Terapkan sesuai jadwal','background-schedule','','calendar')}</div><p class="muted tiny">Jadwal mendatang tetap berlaku setelah penerapan manual.</p></div><div id="background-schedule-list" class="theme-schedule-card">${backgroundScheduleList()}</div><div class="actions background-actions">${btn('Muat pengaturan terbaru','background-reload','','refresh')}</div><div class="season-reset">${btn('Hapus media & kembali ke Classic','background-reset','','trash')}</div></section>
 <section class="card background-settings background-preview-card"><div class="season-preview-heading"><div><h2>Preview tampilan</h2><p class="muted" id="background-preview-title">${presetInfo(selected).name}</p></div><span class="pill gold">Preview</span></div>
 <p class="muted">Preview tidak mengubah tema staff hingga penerapan sekarang atau jadwal tiba.</p>
 <div class="background-preview" id="background-preview" data-seasonal-theme="${selected}"><div class="season-effects" id="background-preview-effects" aria-hidden="true"></div><div class="background-media-layer" id="background-preview-media" aria-hidden="true"></div><div class="background-preview-content"><div class="background-preview-header"><strong>OTP Request</strong><span class="pill success">Aktif</span></div><div class="background-preview-metrics"><div><span>Staff aktif</span><strong>24</strong></div><div><span>Request OTP</span><strong>8</strong></div></div><div class="background-preview-table"><strong>Daftar staff</strong><div><span>Staff A</span><span class="pill success">Hadir</span></div><div><span>Staff B</span><span class="pill gold">Menunggu</span></div></div><div class="theme-preview-button">Contoh tombol utama</div></div></div>
 <p id="background-preview-status" class="muted tiny" role="status"></p><p class="muted tiny">Data contoh · Seluruh staff menggunakan mode gelap.</p></section></div>`;
}
async function syncBackground(force=false){
 if(!state||demo||document.hidden||bgChecking)return;
 const now=Date.now();if(!force&&(now-bgLastCheck<15000||now-bgLastAttempt<15000||fullRefreshes||requestRefreshBusy))return;
 bgChecking=true;bgLastAttempt=now;const userId=state.user.id;
 try{const data=await api('/background');if(state?.user.id===userId)acceptBackground(data.background);}
 catch(e){if(e.status===401&&state?.user.id===userId)renderAuth();}
 finally{bgChecking=false;}
}
async function saveBackground(){
 if(!state||!isAdmin()||page!=='background'||!bgDraft||bgBusy)return;
 bgBusy=true;const userId=state.user.id,settings={opacity:bgDraft.opacity,brightness:bgDraft.brightness,preset:presetOf(bgDraft)};
 const controls=Array.from(document.querySelectorAll('#main [data-action^="background-"],#main #background-file,#main input[type=range]'));controls.forEach(c=>c.disabled=true);
 try{
  let result;
  if(settings.preset==='custom'&&!bgFile&&!bgDraft.mediaId)throw new Error('Pilih file background kustom terlebih dahulu.');
  if(bgFile&&settings.preset==='custom'){
   const response=await fetch('/api/background/upload',{method:'POST',credentials:'same-origin',headers:{'Content-Type':bgFile.type,'X-Background-Name':encodeURIComponent(bgFile.name),'X-Background-Opacity':String(settings.opacity),'X-Background-Brightness':String(settings.brightness)},body:bgFile});
   result=await response.json();if(!response.ok)throw new Error(result.error||'Upload background gagal.');
  }else result=await api('/background','PUT',settings);
  if(state?.user.id!==userId)return;
  acceptBackground(result.background);clearBackgroundDraft();if(page==='background')renderPage();toast('Tema tersimpan untuk seluruh staff.');
 }finally{bgBusy=false;controls.forEach(c=>c.disabled=false);if(page==='background'&&bgDraft)renderBackgroundPreview();}
}
async function backgroundAction(action,id){
 if(!isAdmin()||page!=='background'||bgBusy)return;
 if(action==='background-theme'&&themePresets.some(t=>t.id===id)){initBackgroundDraft();bgDraft.preset=id;renderBackgroundPreview();return;}
 if(action==='background-save')return saveBackground();
 if(action==='background-schedule')return scheduleBackground();
 if(action==='background-schedule-cancel'){
  const item=(currentBackground().schedules||[]).find(s=>s.id===id);if(!item)return;
  return confirmAction('Batalkan jadwal tema?',presetInfo(item.preset).name+' · '+scheduleWib(item.activateAt),async()=>{
   bgBusy=true;try{const result=await api('/background/schedules/'+id,'DELETE',{});acceptBackground(result.background);toast('Jadwal tema dibatalkan.');}finally{bgBusy=false;}
  },'Batalkan jadwal');
 }
 if(action==='background-reload'){const data=await api('/background');acceptBackground(data.background);clearBackgroundDraft();renderPage();toast('Pengaturan terbaru dimuat.');}
 if(action==='background-reset')await confirmAction('Kembalikan background bawaan?','File background aktif akan dihapus dari database. Semua staff kembali ke tema Liquid Glass bawaan.',async()=>{bgBusy=true;try{const data=await api('/background','DELETE',{});if(state){acceptBackground(data.background);clearBackgroundDraft();if(page==='background')renderPage();toast('Background bawaan dipulihkan.');}}finally{bgBusy=false;}},'Hapus background');
}
document.addEventListener('change',event=>{
 if(event.target.id!=='background-file'||!isAdmin()||page!=='background'||bgBusy)return;
 const file=event.target.files?.[0];if(!file)return;
 if(!backgroundFormats.includes(file.type)||!file.size||file.size>5*1024*1024){event.target.value='';toast('Pilih JPEG, PNG, GIF, WebP, MP4 atau WebM maksimal 5 MB.');return;}
 if(bgObjectUrl)URL.revokeObjectURL(bgObjectUrl);
 bgFile=file;bgObjectUrl=URL.createObjectURL(file);bgDraft.preset='custom';renderBackgroundPreview();
});
document.addEventListener('input',event=>{
 if(page!=='background'||!bgDraft||!isAdmin()||bgBusy)return;
 const key=event.target.id==='background-opacity'?'opacity':event.target.id==='background-brightness'?'brightness':'';
 if(key){bgDraft[key]=Number(event.target.value);renderBackgroundPreview();}
});

// Short staff permissions (IZIN), independent from attendance and scheduled cuti.
let permissionData=null,permissionKey='',permissionError='',permissionSelection='',permissionLoading=false,
 permissionBusy=false,permissionVersion=0,permissionLastPoll=0,permissionOffset=0;
const permissionPageActive=()=>!!state&&['permission','permission-management'].includes(page);
const currentPermissionKey=()=>permissionPageActive()?state.user.id+':'+state.user.role+':'+page:'';
const permissionDate=value=>value?new Date(value).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})+' WIB':'—';
const permissionNow=()=>Date.now()+permissionOffset;
function resetPermissionView(){
 permissionVersion++;permissionData=null;permissionKey='';permissionError='';permissionSelection='';
 permissionLoading=false;permissionBusy=false;permissionLastPoll=0;permissionOffset=0;
}
function ensurePermissionView(){
 if(!permissionPageActive())return;
 if(permissionKey!==currentPermissionKey()){
  resetPermissionView();permissionKey=currentPermissionKey();
 }
 if(!permissionData&&!permissionError&&!permissionLoading)queueMicrotask(()=>{
  if(permissionPageActive()&&permissionKey===currentPermissionKey()&&!permissionLoading&&!permissionData&&!permissionError)void loadPermissions();
 });
}
async function loadPermissions(force=false){
 if(!permissionPageActive())return;
 const key=currentPermissionKey();
 if(key!==permissionKey){resetPermissionView();permissionKey=key;}
 if(permissionLoading&&!force)return;
 const version=++permissionVersion;
 permissionLoading=true;permissionLastPoll=Date.now();
 try{
  const result=await api('/permissions'+(page==='permission'?'?scope=self':''));
  if(version!==permissionVersion||currentPermissionKey()!==key)return;
  permissionOffset=result.serverTime-Date.now();
  const changed=permissionError||!permissionData||JSON.stringify([result.rules,result.types,result.active,result.history,result.daily])!==JSON.stringify([permissionData.rules,permissionData.types,permissionData.active,permissionData.history,permissionData.daily]);
  const wasVisible=allowedNav(['permission']);
  const ownActive=result.active.some(p=>p.staff_id===state.user.id);
  if(!!state.ownPermissionActive!==ownActive){state.ownPermissionActive=ownActive;refreshVersion++;}
  permissionData=result;permissionError='';
  if(!result.types.some(t=>t.active&&t.id===permissionSelection))permissionSelection='';
  if(!$('#modal-root').children.length){
   if(wasVisible!==allowedNav(['permission']))render();
   else if(changed)renderPage();
  }
 }catch(e){
  if(version!==permissionVersion||currentPermissionKey()!==key)return;
  if(e.status===401){renderAuth();return;}
  permissionError=e.message;
  if(!$('#modal-root').children.length)renderPage();
 }finally{
  if(version===permissionVersion)permissionLoading=false;
 }
}
function permissionLoadState(){
 if(permissionError)return '<div class="card"><div class="card-body"><p class="red" role="alert">'+esc(permissionError)+'</p><div class="actions" style="margin-top:12px">'+btn('Coba lagi','permission-refresh','','refresh')+'</div></div></div>';
 return '<div class="card">'+empty('Memuat data izin…','','clock')+'</div>';
}
function permissionTimer(p,large=false){
 const t=permissionSeconds(p,permissionNow());
 return '<span class="permission-timer'+(large?' permission-timer-large':'')+(t.overdue?' red':'')+'" data-permission-timer="'+esc(p.id)+'">'+formatPermissionSeconds(Math.abs(t.remaining))+'</span>';
}
function permissionHistory(rows,manager=false,heading=true){
 return '<section class="permission-section">'+(heading?'<h2 class="section-title">'+icon('list')+' Riwayat izin'+(manager?' staff':' saya')+'</h2>':'')+
 table([...(manager?['Staff','Role']:[]),'Jenis izin','Mulai','Masuk kembali','Durasi','Batas','Status','Dicatat oleh',...(manager?['Aksi']:[])],rows.map(r=>{
  const t=permissionSeconds(r);
  return '<tr>'+(manager?'<td><strong>'+esc(r.staff_name)+'</strong></td><td>'+rolePill(r.role)+'</td>':'')+
  '<td>'+esc(r.type_name)+'</td><td>'+esc(permissionDate(r.started_at))+'</td><td>'+esc(permissionDate(r.ended_at))+'</td><td class="time">'+formatPermissionSeconds(t.elapsed)+'</td><td>'+r.max_minutes+' menit</td><td>'+pill(t.overdue?'MELEBIHI BATAS':'TEPAT WAKTU',t.overdue?'danger':'success')+'</td><td>'+esc(r.ended_by_name)+'</td>'+(manager?'<td>'+btn('Hapus','data-permission-delete:'+r.id,'small danger','trash')+'</td>':'')+'</tr>';
 }))+(manager?'':'<p class="muted tiny permission-history-note">Menampilkan hingga 100 izin selesai terbaru.</p>')+'</section>';
}
function permissionActiveList(rows){
 const manager=isAdmin();
 return '<section class="permission-section permission-active-list"><div class="permission-section-head"><h2 class="section-title">'+icon('users')+' Staff sedang izin '+pill(rows.length+' orang',rows.length?'gold':'success')+'</h2></div>'+
 (rows.length?table(['Nama staff','Role','Jenis izin','Mulai','Sudah izin','Sisa / lebih','Status',...(manager?['Aksi']:[])],rows.map(r=>{
  const t=permissionSeconds(r,permissionNow());
  return '<tr><td><strong>'+esc(r.staff_name)+'</strong>'+(r.staff_id===state.user.id?' <span class="muted tiny">(Anda)</span>':'')+'</td><td>'+rolePill(r.role)+'</td><td>'+esc(r.type_name)+'</td><td>'+esc(permissionDate(r.started_at))+'</td><td><strong class="permission-timer" data-permission-elapsed="'+esc(r.id)+'">'+formatPermissionSeconds(t.elapsed)+'</strong></td><td>'+permissionTimer(r)+'</td><td><span class="pill '+(t.overdue?'danger':'gold')+'" data-permission-status="'+esc(r.id)+'">'+(t.overdue?'TERLAMBAT':'SEDANG IZIN')+'</span></td>'+(manager?'<td>'+btn('Tandai masuk','permission-manager-end:'+r.id,'small','check')+'</td>':'')+'</tr>';
 })):'<div class="card">'+empty('Tidak ada staff sedang izin','Daftar akan diperbarui otomatis.','check')+'</div>')+'</section>';
}
function permissionTypeButtons(types){
 return '<div class="permission-choice"><div class="permission-choice-label">Jenis izin</div><div class="permission-choice-grid" role="group" aria-label="Pilih jenis izin">'+types.map(t=>{
  const selected=t.id===permissionSelection;
  return '<button type="button" class="btn permission-choice-button'+(selected?' selected':'')+'" data-action="permission-select:'+esc(t.id)+'" aria-pressed="'+selected+'" '+(permissionBusy?'disabled':'')+'>'+icon(selected?'check':'clock')+'<span>'+esc(t.name)+'</span></button>';
 }).join('')+'</div></div>';
}
function permissionDaily(rule){
 const used=permissionData?.daily?.used??0,limit=rule?.max_daily??4;
 return {used,limit,remaining:limit===0?null:Math.max(0,limit-used),exhausted:limit>0&&used>=limit};
}
function permissionDailyCard(rule){
 const d=permissionDaily(rule);
 return '<div class="permission-daily"><div class="permission-daily-head"><strong>Jatah izin hari ini</strong>'+pill(d.exhausted?'HABIS':'TERSEDIA',d.exhausted?'danger':'success')+'</div>'+
 '<div class="permission-quota-number'+(d.exhausted?' red':'')+'">'+d.used+' <span>/ '+(d.limit===0?'Tanpa batas':d.limit+' kali')+'</span></div>'+
 (d.limit>0?'<div class="permission-progress" role="progressbar" aria-label="Jatah izin terpakai" aria-valuenow="'+Math.min(d.limit,d.used)+'" aria-valuemin="0" aria-valuemax="'+d.limit+'"><span style="width:'+Math.min(100,d.used/d.limit*100)+'%"></span></div>':'')+
 '<div class="permission-daily-caption"><strong class="'+(d.exhausted?'red':'')+'">'+(d.remaining===null?'Tanpa batas harian':'Sisa '+d.remaining+' kali izin')+'</strong><span class="muted tiny">Reset 00:00 WIB</span></div></div>';
}
function permissionPage(){
 ensurePermissionView();
 const heading=pageHead('Izin staff','Mulai izin singkat dan catat waktu kembali bekerja.',btn('Perbarui','permission-refresh','','refresh'));
 if(!permissionData||permissionError)return heading+permissionLoadState();
 const rule=permissionData.rules.find(r=>r.role===state.user.role);
 const active=permissionData.active.find(r=>r.staff_id===state.user.id);
 const types=permissionData.types.filter(t=>t.active);
 const available=rule?Math.max(0,rule.max_concurrent-rule.occupied):0;
 const daily=permissionDaily(rule);
 const blocked=permissionBusy||!available||!types.length||daily.exhausted;
 const status=active?'SEDANG IZIN':'TIDAK SEDANG IZIN';
 const reason=!rule?'Pengaturan role belum tersedia.':rule.max_concurrent===0?'Izin untuk role ini sementara dinonaktifkan.':daily.exhausted?'Jatah izin harian habis. Tunggu sampai pukul 00:00 WIB.':!available?'Kuota izin role sedang penuh. Tunggu staff lain kembali.':!types.length?'Belum ada jenis izin yang aktif.':'Pilih jenis izin, lalu tekan Mulai Izin.';
 return heading+'<div class="permission-overview"><section class="card permission-frame"><div class="card-head"><h3>'+icon('clock')+' Izin saya</h3>'+pill(status,active?'gold':'success')+'</div><div class="card-body permission-frame-body">'+
 '<div class="permission-person"><strong>'+esc(state.user.name)+'</strong>'+rolePill(state.user.role)+'</div>'+permissionDailyCard(rule)+
 (active?'<div class="permission-countdown"><span class="muted" data-permission-label="'+esc(active.id)+'">'+(permissionSeconds(active,permissionNow()).overdue?'Melebihi batas':'Sisa waktu izin')+'</span>'+permissionTimer(active,true)+'<span class="permission-type">'+esc(active.type_name)+'</span></div>'+
 '<div class="permission-times"><div><small>Mulai izin</small><strong>'+esc(permissionDate(active.started_at))+'</strong></div><div><small>Batas kembali</small><strong>'+esc(permissionDate(new Date(new Date(active.started_at).getTime()+active.max_minutes*60000)))+'</strong></div></div>'+
 '<button class="btn primary wide permission-main-button" data-action="permission-end:'+esc(active.id)+'" '+(permissionBusy?'disabled':'')+'>'+icon('check')+' MASUK / KEMBALI</button><p class="muted tiny">Tekan setelah kembali bekerja.</p>':
 permissionTypeButtons(types)+
 '<button class="btn primary wide permission-main-button" data-action="permission-start" '+(blocked||!permissionSelection?'disabled':'')+'>'+icon('logout')+' MULAI IZIN</button><p class="'+(available&&!daily.exhausted?'muted':'red')+' tiny">'+esc(reason)+'</p>')+
 '</div></section><section class="card permission-quota"><div class="card-head"><h3>'+icon('users')+' Kuota role</h3>'+rolePill(state.user.role)+'</div><div class="card-body"><div class="permission-quota-number">'+(rule?.occupied??0)+' <span>/ '+(rule?.max_concurrent??0)+' orang</span></div><p class="muted">Sedang izin bersamaan</p><div class="permission-progress"><span style="width:'+Math.min(100,rule?.max_concurrent?100*rule.occupied/rule.max_concurrent:0)+'%"></span></div><div class="permission-facts"><div><small>Slot tersedia</small><strong>'+available+' orang</strong></div><div><small>Durasi maksimal</small><strong>'+(rule?.max_minutes??0)+' menit</strong></div></div><p class="muted tiny">Izin melebihi waktu tetap mengisi kuota sampai staff masuk kembali.</p></div></section></div>'+
 permissionActiveList(permissionData.active)+permissionHistory(permissionData.history);
}
function permissionManagementPage(){
 ensurePermissionView();
 const heading=pageHead('Kelola izin','Atur kuota bersamaan, durasi, jatah harian per staff dan jenis izin.',btn('Perbarui','permission-refresh','','refresh'));
 if(!permissionData||permissionError)return heading+permissionLoadState();
 const rules=permissionData.rules,types=permissionData.types;
 return heading+'<section class="permission-section"><h2 class="section-title">'+icon('users')+' Kuota, durasi & jatah harian per role</h2><div class="permission-role-grid">'+roleOrder.map(role=>{
  const r=rules.find(r=>r.role===role);if(!r)return '';
  const full=r.occupied>=r.max_concurrent;
  return '<div class="card permission-rule-card"><div class="card-body"><div class="permission-rule-heading">'+rolePill(role)+pill(r.max_concurrent===0?'NONAKTIF':full?'PENUH':'TERSEDIA',full?'danger':'success')+'</div><div class="permission-quota-number">'+r.occupied+' <span>/ '+r.max_concurrent+' orang</span></div><div class="permission-progress"><span style="width:'+Math.min(100,r.max_concurrent?100*r.occupied/r.max_concurrent:0)+'%"></span></div><p class="muted">Maksimal <strong>'+r.max_minutes+' menit</strong> sekali izin</p><p class="muted">Jatah harian per staff: <strong>'+(r.max_daily===0?'Tanpa batas':r.max_daily+' kali')+'</strong></p>'+btn('Atur izin','permission-rule:'+role,'wide','edit')+'</div></div>';
 }).join('')+'</div></section><section class="permission-section"><div class="permission-section-head"><h2 class="section-title">'+icon('list')+' Jenis izin</h2>'+btn('Tambah jenis','permission-add-type','primary','plus')+'</div>'+
 '<div class="permission-type-grid">'+types.map(t=>'<article class="card permission-type-card"><div class="card-body"><div class="permission-rule-heading"><span class="permission-type-symbol">'+icon('clock')+'</span>'+pill(t.active?'AKTIF':'NONAKTIF',t.active?'success':'danger')+'</div><strong>'+esc(t.name)+'</strong>'+btn('Edit jenis','permission-edit-type:'+t.id,'wide','edit')+'</div></article>').join('')+'</div></section>';

}
function updatePermissionTimers(){
 if(!permissionPageActive()||!permissionData||permissionKey!==currentPermissionKey())return;
 for(const p of permissionData.active){
  const t=permissionSeconds(p,permissionNow());
  document.querySelectorAll('[data-permission-timer="'+p.id+'"]').forEach(timer=>{timer.textContent=formatPermissionSeconds(Math.abs(t.remaining));timer.classList.toggle('red',t.overdue);});
  const elapsed=$('[data-permission-elapsed="'+p.id+'"]');
  if(elapsed)elapsed.textContent=formatPermissionSeconds(t.elapsed);
  const label=$('[data-permission-label="'+p.id+'"]');
  if(label)label.textContent=t.overdue?'Melebihi batas':'Sisa waktu izin';
  const status=$('[data-permission-status="'+p.id+'"]');
  if(status){status.textContent=t.overdue?'TERLAMBAT':'SEDANG IZIN';status.classList.toggle('danger',t.overdue);status.classList.toggle('gold',!t.overdue);}
 }
}
async function permissionMutation(path,method,body,message){
 if(permissionBusy)return;
 const key=currentPermissionKey();
 permissionBusy=true;permissionVersion++;permissionLoading=false;
 // Avoid repainting a settings modal or losing focus while saving.
 if(!$('#modal-root').children.length)renderPage();
 try{
  const result=await api(path,method,body);
  if(currentPermissionKey()===key){
   if(path==='/permissions/start'&&result.permission?.staff_id===state.user.id){state.ownPermissionActive=true;refreshVersion++;}
   permissionSelection='';await loadPermissions(true);
   toast(message);
  }
 }catch(e){
  if(currentPermissionKey()===key&&e.status===409)await loadPermissions(true);
  throw e;
 }finally{
  if(currentPermissionKey()===key){
   permissionBusy=false;if(!$('#modal-root').children.length)renderPage();
  }else if(permissionKey===key){permissionBusy=false;}
 }
}
async function permissionAction(a,id){
 if(!permissionPageActive())return;
 if(a==='permission-refresh'){await loadPermissions(true);return;}
 if(permissionBusy||!permissionData||permissionError)return;
 if(a==='permission-select'&&page==='permission'){
  if(!permissionData.types.some(t=>t.active&&t.id===id))return;
  permissionSelection=id;renderPage();$('[data-action="permission-select:'+id+'"]')?.focus();return;
 }
 if(a==='permission-start'&&page==='permission'){
  if(!permissionSelection)return;
  await permissionMutation('/permissions/start','POST',{type_id:permissionSelection},'Izin dimulai.');return;
 }
 if(a==='permission-end'&&page==='permission'){
  await permissionMutation('/permissions/'+id+'/end','POST',{},'Selamat kembali bekerja.');return;
 }
 if(a==='permission-manager-end'&&isAdmin()&&page==='permission'){
  const r=permissionData.active.find(p=>p.id===id);if(!r)return;
  await confirmAction('Tandai staff sudah masuk?',r.staff_name+' — pastikan staff benar-benar sudah kembali bekerja.',()=>permissionMutation('/permissions/'+id+'/end','POST',{},'Izin staff selesai.'),'Tandai masuk','primary');return;
 }
 if(!isAdmin()||page!=='permission-management')return;
 if(a==='permission-rule'){
  const r=permissionData.rules.find(r=>r.role===id);if(!r)return;
  modal('Pengaturan izin '+esc(r.role),
   field('MAKSIMAL ORANG IZIN BERSAMAAN','max_concurrent','number',r.max_concurrent,'required min="0" max="500" step="1"')+
   field('DURASI MAKSIMAL (MENIT)','max_minutes','number',r.max_minutes,'required min="1" max="240" step="1"')+
   field('MAKSIMAL IZIN PER STAFF PER HARI (KALI)','max_daily','number',r.max_daily??4,'required min="0" max="100" step="1"')+
   '<p class="muted tiny">Kuota bersamaan 0 menghentikan izin baru. Jatah harian 0 berarti tanpa batas harian. Jatah dihitung dari waktu mulai izin dan reset pukul 00:00 WIB. Durasi baru berlaku untuk izin berikutnya; izin aktif tidak diubah.</p>',
   b=>permissionMutation('/permissions/rules','PUT',{role:r.role,max_concurrent:Number(b.max_concurrent),max_minutes:Number(b.max_minutes),max_daily:Number(b.max_daily)},'Pengaturan role disimpan.'));
  return;
 }
 if(a==='permission-add-type'||a==='permission-edit-type'){
  const t=a==='permission-edit-type'?permissionData.types.find(t=>t.id===id):null;
  if(a==='permission-edit-type'&&!t)return;
  modal(t?'Edit jenis izin':'Tambah jenis izin',field('NAMA JENIS IZIN','name','text',t?.name||'','required maxlength="80"')+
   (t?selectField('STATUS','active',[['true','Aktif'],['false','Nonaktif']],String(t.active))+'<p class="muted tiny">Nonaktifkan agar jenis izin tidak tersedia untuk izin baru. Riwayat tetap tersimpan.</p>':''),
   b=>permissionMutation('/permissions/types'+(t?'/'+t.id:''),t?'PUT':'POST',t?{name:b.name,active:b.active==='true'}:{name:b.name},'Jenis izin disimpan.'));
 }
}
setInterval(()=>{
 if(!permissionPageActive())return;
 updatePermissionTimers();
 if(!document.hidden&&!permissionBusy&&!permissionLoading&&!$('#modal-root').children.length&&Date.now()-permissionLastPoll>=10000)void loadPermissions();
},1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&permissionPageActive()&&!permissionBusy&&!$('#modal-root').children.length)void loadPermissions();});


function renderPage(){desktopNotifications.sync(state);if(!page||!allowedNav([page]))page=defaultPage();if(page==='data-management'&&isAdmin()&&dataManagementView?.userId!==state.user.id)queueMicrotask(()=>{if(page==='data-management'&&dataManagementView?.userId!==state.user.id)void loadDataManagement();});const map={dashboard,shift:isAdmin()?shiftPage:shiftRosterPage,staff:staffPage,whitelist:wlPage,otp:()=>otpPage(false),request:()=>otpPage(true),'live-chat':liveChatPage,pk:pkPage,attendance:attendancePage,permission:permissionPage,'permission-management':permissionManagementPage,recap:recapPage,'data-management':dataManagementPage,background:backgroundPage};$('#main').innerHTML=!page?empty('Belum ada menu aktif','Hubungi Kapten Kasir atau CS Line untuk mengatur menu.'):canUseMenu(page,state.user.role)?map[page]():pageHead(navs.find(([id])=>id===page)[1],'')+empty('Akses terbatas','Menu ini memerlukan izin role yang sesuai.','lock');if(page==='background')renderBackgroundPreview();document.querySelectorAll('.nav button,.mobile-nav [data-page]').forEach(b=>{b.classList.toggle('active',b.dataset.page===page);if(b.dataset.page===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});}
function go(p){if(!navs.some(n=>n[0]===p&&allowedNav(n)))return;if(page!==p&&(['permission','permission-management'].includes(page)||['permission','permission-management'].includes(p)))resetPermissionView();if(page!==p&&(page==='background'||p==='background'))clearBackgroundDraft();page=p;if(['dashboard','attendance','request'].includes(p))lastRequestAttempt=0;if(p==='pk')pkView=null;if(p==='data-management'){dataManagementView=null;permissionHistoryView=null;}rememberPage();search='';window.scrollTo({top:0,behavior:'instant'});renderPage();if(p==='recap'&&isAdmin())loadRecapRange().catch(e=>toast(e.message));if(p==='data-management'&&isAdmin()&&dataManagementView?.userId!==state.user.id)void loadDataManagement();}
function modal(title,body,onSubmit){lastFocus=document.activeElement;$('#modal-root').innerHTML=`<div class="modal-overlay"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-head"><h2 id="modal-title">${title}</h2><button class="icon-btn" data-action="close-modal" aria-label="Tutup">${icon('close')}</button></div><div class="modal-body">${onSubmit?`<form id="modal-form">${body}<div class="form-error" role="alert"></div><div class="modal-actions">${btn('Batal','close-modal')}<button class="btn primary" type="submit">Simpan</button></div></form>`:body}</div></section></div>`;$('#modal-root').querySelector('input,select,button')?.focus();if(onSubmit)$('#modal-form').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,button=f.querySelector('[type=submit]');button.disabled=true;try{await onSubmit(Object.fromEntries(new FormData(f)));closeModal();render();}catch(e){f.querySelector('.form-error').textContent=e.message;}finally{button.disabled=false;}};}
let codeTimer;function closeModal(){stopQrCamera();qrImportSession=null;cleanupOtpExport();clearInterval(codeTimer);activeQrPaste=null;if(qrPreviewUrl){URL.revokeObjectURL(qrPreviewUrl);qrPreviewUrl='';}$('#modal-root').innerHTML='';lastFocus?.focus();}
function selectField(label,name,options,value=''){return `<div class="field"><label for="f-${name}">${label}</label><select name="${name}" id="f-${name}">${options.map(o=>`<option value="${esc(o[0])}" ${o[0]===value?'selected':''}>${esc(o[1])}</option>`).join('')}</select></div>`;}
const shiftOptions=()=>[['','Belum ada shift'],...state.shifts.filter(s=>s.active).map(s=>[s.id,s.name])];
async function mutate(path,method,body,local){refreshVersion++;await api(path,method,body);if(path.startsWith('/accounts')||path.startsWith('/categories')){managerCodes.clear();managerLast=0;}await refresh(true);toast('Perubahan berhasil disimpan.');}
function editShift(id){const s=state.shifts.find(s=>s.id===id);modal(s?'Edit shift':'Tambah shift',field('NAMA SHIFT','name','text',s?.name||'','required maxlength="80"')+`<div class="form-grid">${field('JAM MASUK (WIB)','start_time','time',s?.start_time.slice(0,5)||'07:45','required')}${field('JAM PULANG (WIB)','end_time','time',s?.end_time.slice(0,5)||'19:45','required')}</div>`+(s?selectField('STATUS','active',[['true','Aktif'],['false','Nonaktif']],String(s.active)):''),async b=>{b.tolerance=0;b.active=b.active!=='false';await mutate('/shifts'+(id?'/'+id:''),id?'PUT':'POST',b,()=>{if(s)Object.assign(s,b);else state.shifts.push({...b,id:crypto.randomUUID()});});});}
function registerWhitelist(id){
 if(!isAdmin())return;const entry=state.whitelist.find(w=>w.id===id&&!w.registered);if(!entry)return;
 modal('Daftarkan staff',`<div class="info-box"><strong>${esc(entry.name)}</strong><br>${rolePill(entry.role)}</div>`+field('USERNAME','username','text','','required minlength="3" maxlength="40" autocomplete="off"')+field('PASSWORD','password','password','','required minlength="1" maxlength="128" autocomplete="new-password"')+'<p class="muted tiny">Password minimal 1 karakter. Nama dan role otomatis mengikuti whitelist. Shift dapat diatur setelah akun terdaftar.</p>',async data=>{await mutate('/whitelist/'+id+'/register','POST',{username:data.username,password:data.password});toast('Akun staff berhasil didaftarkan.');});
}
function addWhitelist(){
 const options=[['','Pilih role staff…'],...roleOrder.map(r=>[r,r])];
 modal('Tambah nama staff',field('NAMA LENGKAP','name','text','','required maxlength="120"')+selectField('ROLE STAFF','role',options,'')+'<p class="muted tiny">Nama dan role wajib diisi. Akun baru akan mengikuti role ini; shift diatur setelah pendaftaran melalui menu Staff.</p>',async b=>{
  if(!b.role)throw new Error('Pilih role staff terlebih dahulu.');
  if(demo&&(state.whitelist.some(w=>w.name.toLowerCase()===b.name.trim().toLowerCase())||state.staff.some(s=>s.name.toLowerCase()===b.name.trim().toLowerCase())))throw new Error('Nama sudah tersedia atau memiliki akun staff.');
  await mutate('/whitelist','POST',{name:b.name,role:b.role},()=>state.whitelist.push({id:crypto.randomUUID(),name:b.name.trim().toUpperCase(),role:b.role,registered:false,created_at:new Date().toISOString()}));
 });$('#f-role').required=true;
}
function editStaff(id){
 const s=state.staff.find(s=>s.id===id);if(!s||!isAdmin()||page!=='staff')return;
 if(id===state.user.id){
  if(onLeave(id)){toast('Anda sedang cuti. Atur shift setelah cuti selesai.');return;}
  const options=[['','Pilih shift…'],...state.shifts.filter(shift=>shift.active).map(shift=>[shift.id,shift.name+' · '+shiftTime(shift.start_time)+' – '+shiftTime(shift.end_time)+' WIB'])];
  modal('Ubah shift saya',`<div class="info-box"><strong>${esc(s.name)}</strong><br>${rolePill(s.role)}<br>Shift saat ini: ${esc(shiftName(s.shift_id))}</div>`+selectField('SHIFT BARU','shift_id',options,s.shift_id||'')+'<p class="muted tiny">Perubahan hanya mengatur shift akun Anda. Riwayat absensi tetap tersimpan.</p>',async b=>{
   if(!state.shifts.some(shift=>shift.id===b.shift_id&&shift.active))throw new Error('Pilih shift aktif.');
   await mutate('/staff/'+id,'PUT',{shift_id:b.shift_id});
  });$('#f-shift_id').required=true;return;
 }
 modal('Edit akun staff',field('NAMA LENGKAP STAFF','name','text',s.name,'required maxlength="120"')+field('USERNAME STAFF','username','text',s.username||'','required minlength="3" maxlength="40" autocomplete="off" pattern="[a-zA-Z0-9_.-]{3,40}"')+field('PASSWORD BARU STAFF (OPSIONAL)','password','password','','minlength="1" maxlength="128" autocomplete="new-password" placeholder="Kosongkan untuk mempertahankan password"')+selectField('ROLE','role',roleOrder.map(r=>[r,r]),s.role)+selectField('SHIFT / CUTI','shift_id',[...shiftOptions(),['__leave__','Cuti — atur tanggal mulai & selesai']],s.shift_id)+'<p class="muted tiny">Pilih Cuti untuk membuka pengaturan tanggal terpisah. Simpan perubahan akun terlebih dahulu sebelum mengatur cuti.</p>'+selectField('STATUS AKUN','active',[['true','Aktif'],['false','Nonaktif']],String(s.active))+(demo?'<div class="info-box">Demo hanya menyimpan nama, username, role dan shift. Password tidak disimpan atau dipakai untuk login.</div>':field('PASSWORD ANDA (UNTUK UBAH USERNAME / PASSWORD)','admin_password','password','','autocomplete="current-password"')+'<p class="muted tiny">Password lama staff tidak ditampilkan. Sesi staff akan diakhiri setelah perubahan disimpan.</p>'),async b=>{
  b.name=b.name.trim();b.username=b.username.trim().toLowerCase();b.active=b.active==='true';if(!/^[a-z0-9_.-]{3,40}$/.test(b.username))throw new Error('Format username tidak valid.');
  if(demo&&state.staff.some(x=>x.id!==id&&x.username===b.username))throw new Error('Username sudah digunakan.');
  const oldName=s.name;
  await mutate('/staff/'+id,'PUT',b,()=>{const {password,admin_password,...metadata}=b;Object.assign(s,metadata);state.whitelist.filter(w=>w.registered&&w.name.toLowerCase()===oldName.toLowerCase()).forEach(w=>{w.name=b.name;w.role=b.role;});});
 });
 $('#f-shift_id').addEventListener('change',e=>{if(e.target.value==='__leave__'){closeModal();leaveForm(null,id);}});
 if(!demo){const check=()=>{$('#f-admin_password').required=$('#f-username').value.trim().toLowerCase()!==s.username||$('#f-password').value.length>0;};$('#f-username').addEventListener('input',check);$('#f-password').addEventListener('input',check);}
}
function leaveForm(id=null,staffId=''){
 if(page!=='staff'||!isAdmin())return;
 const row=id?(state.leaves||[]).find(l=>l.id===id):null;
 if(id&&!row){toast('Jadwal cuti tidak ditemukan.');return;}
 const people=state.staff.filter(s=>s.active);
 if(!people.length){toast('Belum ada staff aktif.');return;}
 modal(row?'Edit jadwal cuti':'Atur cuti staff',
  (row?`<div class="info-box"><strong>${esc(staffName(row.staff_id))}</strong><br>Shift harus diatur ulang setelah cuti.</div>`:selectField('STAFF YANG CUTI','staff_id',[['','Pilih staff…'],...people.map(s=>[s.id,s.name+' · '+shiftName(s.shift_id)])],staffId))+
  `<div class="form-grid">${field('MULAI CUTI','start_date','date',row?dateKey(row.start_date):today(),'required')}${field('SAMPAI TANGGAL (TERMASUK)','end_date','date',row?dateKey(row.end_date):today(),'required')}</div>`+
  '<p class="muted tiny">Periode dihitung berdasarkan tanggal WIB, termasuk tanggal mulai dan selesai. Staff otomatis kembali ke shift utama pada hari berikutnya.</p>',async b=>{
   const target=row?.staff_id||b.staff_id;if(!target||!validLeaveDates(b.start_date,b.end_date))throw new Error('Pilih staff dan tanggal selesai yang tidak mendahului tanggal mulai.');
   if((state.leaves||[]).some(l=>l.id!==row?.id&&l.staff_id===target&&!l.cancelled_at&&dateKey(l.start_date)<=b.end_date&&dateKey(l.end_date)>=b.start_date))throw new Error('Periode ini bertabrakan dengan jadwal cuti lain untuk staff tersebut.');
   const payload={staff_id:target,start_date:b.start_date,end_date:b.end_date};
   await mutate('/leaves'+(row?'/'+row.id:''),row?'PUT':'POST',payload,()=>{state.leaves??=[];if(row)Object.assign(row,payload);else state.leaves.push({...payload,id:crypto.randomUUID()});});
  });
 const start=$('#f-start_date'),end=$('#f-end_date');end.min=start.value;start.addEventListener('input',()=>{end.min=start.value;});
}
let activeQrPaste=null,qrPreviewUrl='',qrImportSession=null,qrCameraStream=null,qrCameraTimer=null;
function categoryForm(id){
 if(page!=='otp'||!isAdmin())return;
 const category=state.categories.find(c=>c.id===id);if(!isAdmin())return;
 modal(category?'Atur kategori OTP':'Tambah kategori OTP',field('NAMA KATEGORI OTP','name','text',category?.name||'','required maxlength="80"')+selectField('TAMPILKAN OTP KEPADA','visibility',[['owner','Staff sesuai Nama Staff pada akun OTP'],['all','All Staff — semua staff'],['managers','Khusus CS LINE dan KAPTEN KASIR']],category?.visibility||'owner')+'<p class="muted tiny">Pilih ALL STAFF pada tujuan akun untuk membagikan OTP ke semua staff. Jika memilih nama staff, akun hanya terlihat oleh staff tersebut dan pengelola. Kategori khusus pengelola tetap dibatasi untuk CS LINE dan KAPTEN KASIR.</p>',async b=>{
  if(b.name.trim().toUpperCase()==='ALL STAFF'&&b.visibility!=='all')throw new Error('Kategori ALL STAFF harus ditampilkan ke semua staff.');
  await mutate('/categories'+(category?'/'+id:''),category?'PUT':'POST',b,()=>{if(category)Object.assign(category,b);else state.categories.push({...b,id:crypto.randomUUID()});});
 });$('#f-name').addEventListener('input',e=>{if(e.target.value.trim().toUpperCase()==='ALL STAFF')$('#f-visibility').value='all';});
}
function accountForm(prefill={},id=null){
 if(!isAdmin())return;if(!state.categories.length){toast('Tambahkan kategori terlebih dahulu.');return;}
 const editing=!!id;
 modal(editing?'Edit akun OTP':'Tambah akun OTP',field('NAMA OTP','label','text',prefill.label||'','required maxlength="120"')+
 selectField('NAMA STAFF','owner_id',[['','Pilih nama staff…'],['__all__','ALL STAFF'],['__managers__','CS LINE & KAPTEN KASIR'],...state.staff.filter(s=>s.active).map(s=>[s.id,s.name])],prefill.audience==='managers'?'__managers__':prefill.all_staff?'__all__':prefill.owner_id||'')+
 selectField('KATEGORI OTP','category_id',[['','Pilih kategori OTP…'],...state.categories.map(c=>[c.id,c.name+' · '+(audienceLabel(c))])],prefill.category_id||'')+
 '<div id="category-audience" class="muted tiny"></div>'+field(editing?'KODE 2FA / SECRET BARU (OPSIONAL)':'KODE 2FA / KUNCI RAHASIA BASE32','secret','password',prefill.secret||'',(editing?'':'required ')+'autocomplete="off" maxlength="512" placeholder="Kunci rahasia dari authenticator"')+
 '<p class="muted tiny">Masukkan kunci rahasia 2FA (Base32), bukan kode OTP 6 digit yang berubah. '+(editing?'Kosongkan untuk mempertahankan kunci yang sudah tersimpan.':'Kunci akan disimpan terenkripsi.')+'</p>'+
 `<details><summary>Pengaturan authenticator</summary><div style="display:grid;gap:13px;margin-top:12px">${field('LAYANAN / ISSUER','issuer','text',prefill.issuer||'','maxlength="120"')}<div class="form-grid">${selectField('ALGORITMA','algorithm',[['SHA-1','SHA-1'],['SHA-256','SHA-256'],['SHA-512','SHA-512']],prefill.algorithm||'SHA-1')}${selectField('DIGIT','digits',[['6','6 digit'],['8','8 digit']],String(prefill.digits||6))}</div>${field('PERIODE (DETIK)','period','number',prefill.period||30,'min="15" max="120" required')}</div></details>`,async b=>{
  if(!b.owner_id||!b.category_id)throw new Error('Nama Staff dan Kategori OTP wajib dipilih.');
  if(b.secret&&!/^[A-Z2-7\s=-]{16,}$/i.test(b.secret))throw new Error('Kode 2FA harus berupa kunci rahasia Base32, bukan kode OTP 6 digit.');
  b.period=+b.period;b.digits=+b.digits;if(editing&&!b.secret)delete b.secret;
  await mutate('/accounts'+(editing?'/'+id:''),editing?'PUT':'POST',b,()=>{const {secret,...metadata}=b;metadata.all_staff=b.owner_id==='__all__';metadata.audience=b.owner_id==='__managers__'?'managers':metadata.all_staff?'all':'owner';metadata.owner_name=metadata.audience==='managers'?'CS LINE & KAPTEN KASIR':metadata.all_staff?'ALL STAFF':staffName(b.owner_id);if(editing)Object.assign(state.accounts.find(a=>a.id===id),metadata);else state.accounts.push({...metadata,id:crypto.randomUUID()});});
 });$('#f-owner_id').required=true;$('#f-category_id').required=true;const staffSelect=$('#f-owner_id');staffSelect.outerHTML=staffPicker(staffSelect.outerHTML,staffSelect.id);
 const describe=()=>{const category=state.categories.find(c=>c.id===$('#f-category_id').value);$('#category-audience').textContent=category?(category.visibility==='managers'||$('#f-owner_id').value==='__managers__'?'Hanya tersedia untuk CS LINE dan KAPTEN KASIR.':$('#f-owner_id').value==='__all__'?'Terlihat oleh ALL STAFF.':'Hanya terlihat oleh staff yang dipilih dan pengelola.'):'';};$('#f-category_id').addEventListener('change',describe);$('#f-owner_id').addEventListener('change',describe);describe();
}
function stopQrCamera(){clearTimeout(qrCameraTimer);qrCameraTimer=null;if(qrCameraStream){qrCameraStream.getTracks().forEach(track=>track.stop());qrCameraStream=null;}const video=$('#qr-video');if(video){video.srcObject=null;video.hidden=true;}const button=$('#qr-camera');if(button)button.innerHTML=icon('qr')+' Kamera';}
let openStaffPicker=null;
function staffPicker(html,id){
 const selected=html.match(/<option[^>]*\sselected[^>]*>([\s\S]*?)<\/option>/)?.[1]||html.match(/<option[^>]*>([\s\S]*?)<\/option>/)?.[1]||'Pilih staff…';
 return `<div class="staff-picker">${html.replace('<select ','<select tabindex="-1" class="staff-native-select" ')}<button type="button" class="staff-picker-trigger" data-staff-picker="${esc(id)}" aria-haspopup="dialog" aria-expanded="false"><span>${selected}</span><span aria-hidden="true">⌄</span></button></div>`;
}
function closeStaffPicker(restore=false){
 if(!openStaffPicker)return;const {panel,trigger}=openStaffPicker;openStaffPicker=null;panel.remove();trigger.setAttribute('aria-expanded','false');if(restore&&trigger.isConnected)trigger.focus();
}
function showStaffPicker(trigger){
 if(openStaffPicker?.trigger===trigger){closeStaffPicker(true);return;}closeStaffPicker();
 const select=document.getElementById(trigger.dataset.staffPicker);if(!select)return;
 const panel=document.createElement('div');panel.className='staff-picker-popup';panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Pilih staff');panel.setAttribute('popover','manual');
 panel.innerHTML='<div class="staff-picker-search"><input type="search" placeholder="Cari nama staff…" aria-label="Cari nama staff" autocomplete="off" maxlength="120"></div><div class="staff-picker-options" role="listbox" aria-label="Nama staff"></div><small class="staff-picker-empty" role="status" hidden>Nama tidak ditemukan.</small>';
 document.body.append(panel);if(panel.showPopover)panel.showPopover();
 const rect=trigger.getBoundingClientRect(),width=Math.min(Math.max(rect.width,260),window.innerWidth-16),below=window.innerHeight-rect.bottom-12,above=rect.top-12,up=below<240&&above>below,height=Math.min(360,Math.max(140,up?above:below));
 Object.assign(panel.style,{width:width+'px',maxHeight:height+'px',left:Math.max(8,Math.min(rect.left,window.innerWidth-width-8))+'px',top:up?'auto':(rect.bottom+4)+'px',bottom:up?(window.innerHeight-rect.top+4)+'px':'auto'});
 openStaffPicker={panel,trigger};trigger.setAttribute('aria-expanded','true');
 const input=panel.querySelector('input'),list=panel.querySelector('[role="listbox"]'),options=Array.from(select.options);
 function render(){
  const term=input.value.trim().toLocaleLowerCase('id-ID'),visible=options.filter(o=>!o.value||o.value.startsWith('__')||o.textContent.toLocaleLowerCase('id-ID').includes(term));
  list.innerHTML=visible.map(o=>`<button type="button" role="option" aria-selected="${o.value===select.value}" data-staff-value="${esc(o.value)}">${esc(o.textContent)}</button>`).join('');
  panel.querySelector('.staff-picker-empty').hidden=!term||options.some(o=>o.value&&!o.value.startsWith('__')&&o.textContent.toLocaleLowerCase('id-ID').includes(term));
 }
 render();input.addEventListener('input',render);
 list.addEventListener('click',event=>{const option=event.target.closest('[data-staff-value]');if(!option)return;select.value=option.dataset.staffValue;trigger.querySelector('span').textContent=select.selectedOptions[0]?.textContent||'Pilih staff…';closeStaffPicker(true);select.dispatchEvent(new Event('change',{bubbles:true}));});
 panel.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();closeStaffPicker(true);return;}
  const buttons=Array.from(list.querySelectorAll('button'));
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();const index=buttons.indexOf(document.activeElement),next=event.key==='ArrowDown'?Math.min(index+1,buttons.length-1):Math.max(index-1,0);buttons[next]?.focus();}
  if(event.key==='Enter'&&event.target===input){event.preventDefault();buttons.find(b=>b.dataset.staffValue&&!b.dataset.staffValue.startsWith('__'))?.focus();}
  if(event.key==='Tab')closeStaffPicker();
 });
 input.focus();
}
document.addEventListener('click',event=>{const trigger=event.target.closest?.('[data-staff-picker]');if(trigger){event.preventDefault();showStaffPicker(trigger);}else if(openStaffPicker&&!openStaffPicker.panel.contains(event.target))closeStaffPicker();});
document.addEventListener('scroll',event=>{if(openStaffPicker&&!openStaffPicker.panel.contains(event.target))closeStaffPicker();},true);
window.addEventListener('resize',()=>{if(openStaffPicker&&!openStaffPicker.panel.contains(document.activeElement))closeStaffPicker();});
function importBatchComplete(session){return [...session.batches.values()].every(batch=>batch.indices.size===batch.size);}
function updateImportSave(session){
 const save=$('#modal-form [type="submit"]');if(!save)return;
 const complete=session.entries.length>0&&session.entries.every(e=>e.label.trim()&&e.owner_id&&e.category_id);
 save.disabled=!complete||session.reading||!!session.saving;
 save.textContent=session.entries.length?'Simpan '+session.entries.length+' akun':'Simpan';
 save.title=complete?'Simpan akun OTP yang sudah terbaca':'Lengkapi nama OTP, staff dan kategori setiap akun.';
}
function renderImportResults(session){
 if(qrImportSession!==session||!$('#qr-results'))return;
 const owners=[['','Pilih staff…'],['__all__','ALL STAFF'],['__managers__','CS LINE & KAPTEN KASIR'],...state.staff.filter(s=>s.active).sort(byRole).map(s=>[s.id,s.name])],categories=[['','Pilih kategori…'],...state.categories.map(c=>[c.id,c.name])];
 const select=(id,options,value,attrs='')=>{const html=`<select id="${id}" ${attrs}>${options.map(([key,label])=>`<option value="${esc(key)}" ${key===value?'selected':''}>${esc(label)}</option>`).join('')}</select>`;return id==='import-owner-all'||id.startsWith('owner-')?staffPicker(html,id):html;};
 $('#qr-results').innerHTML=session.entries.length?`<p class="import-read-success">${session.entries.length} akun OTP terbaca${importBatchComplete(session)?'':' · sebagian QR transfer sudah terbaca. Akun di bawah dapat disimpan sekarang; QR lainnya dapat diimpor terpisah.'}</p>${session.entries.length>1?`<div class="import-common"><label>Staff untuk semua${select('import-owner-all',owners,session.owner||'')}</label><label>Kategori untuk semua${select('import-category-all',categories,session.category||'')}</label></div>`:''}<div class="import-account-list">${session.entries.map(e=>`<div class="import-account-row"><label>Nama OTP<input type="text" data-import-id="${e.id}" data-import-field="label" value="${esc(e.label)}" required maxlength="120"></label><label>Nama Staff${select('owner-'+e.id,owners,e.owner_id||'',`data-import-id="${e.id}" data-import-field="owner_id" required`)}</label><label>Kategori OTP${select('category-'+e.id,categories,e.category_id||'',`data-import-id="${e.id}" data-import-field="category_id" required`)}</label></div>`).join('')}</div>`:'';
 updateImportSave(session);
}
function acceptImportedQr(session,value){
 value=value.trim();if(qrImportSession!==session||session.seen.has(value))return;
 let decoded,batch=null;if(value.startsWith('otpauth-migration:')){batch=decodeMigrationUri(value);decoded=batch.accounts;}else decoded=[parseOtpUri(value)];
 const key=e=>[e.label,e.secret,e.issuer,e.algorithm,e.digits,e.period].join('\u0000'),known=new Set(session.entries.map(key)),fresh=[];
 for(const item of decoded){const entry={...item};if(entry.issuer&&entry.label.startsWith(entry.issuer+':'))entry.label=entry.label.slice(entry.issuer.length+1);if(known.has(key(entry)))continue;known.add(key(entry));fresh.push({...entry,id:crypto.randomUUID(),owner_id:session.owner||'',category_id:session.category||''});}
 if(session.entries.length+fresh.length>50)throw Error('Maksimal 50 akun per sesi import. Simpan dahulu lalu import QR berikutnya.');
 session.seen.add(value);session.entries.push(...fresh);
 if(batch&&batch.batchSize>1){const id=batch.batchId+':'+batch.batchSize;if(!session.batches.has(id))session.batches.set(id,{size:batch.batchSize,indices:new Set()});session.batches.get(id).indices.add(batch.batchIndex);}
 $('#qr-note').textContent=fresh.length?'QR berhasil dibaca. Pilih ALL STAFF atau nama staff, lalu kategori dan Simpan.':'Akun di QR ini sudah ada dalam daftar import.';renderImportResults(session);
}
async function startImportCamera(session){
 if(session.cameraStarting)return;
 if(qrCameraStream){stopQrCamera();return;}
 if(!navigator.mediaDevices?.getUserMedia){$('#qr-note').textContent='Kamera tidak tersedia. Buka dashboard melalui HTTPS atau gunakan upload gambar.';return;}
 try{
  session.cameraStarting=true;$('#qr-note').textContent='Meminta akses kamera…';const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
  if(qrImportSession!==session){stream.getTracks().forEach(track=>track.stop());return;}
  qrCameraStream=stream;const video=$('#qr-video');video.hidden=false;video.muted=true;video.srcObject=stream;await video.play();$('#qr-camera').innerHTML=icon('close')+' Tutup kamera';$('#qr-note').textContent='Arahkan kamera ke QR authenticator.';
  const scan=async()=>{if(qrImportSession!==session||qrCameraStream!==stream)return;try{const value=await readQrFrame(video);if(value&&qrImportSession===session)acceptImportedQr(session,value);}catch(e){if(qrImportSession===session)$('#qr-note').textContent=e.message;}if(qrImportSession===session&&qrCameraStream===stream)qrCameraTimer=setTimeout(scan,200);};scan();
 }catch(e){if(qrImportSession===session){stopQrCamera();$('#qr-note').textContent=e.name==='NotAllowedError'?'Akses kamera ditolak. Izinkan kamera pada pengaturan browser, atau gunakan upload gambar.':'Kamera belum dapat dibuka. Tutup aplikasi lain yang memakai kamera, atau gunakan upload gambar.';}}finally{session.cameraStarting=false;}
}
function openOtpRecovery(){
 if(!isAdmin()||page!=='otp'||demo)return;
 const userId=state.user.id;
 modal('Pulihkan OTP dari dashboard lama',`<div class="info-box"><strong>Gunakan file HTML ekspor QR standar dari dashboard lama.</strong><p class="tiny">Pemulihan hanya mengganti kunci akun lama yang tidak dapat dibuka. Tidak membuat akun baru, mengubah pembagian staff, atau menghapus riwayat.</p></div>
 <div class="field"><label for="recovery-file">File HTML ekspor OTP lama</label><input type="file" id="recovery-file" accept=".html,.htm,text/html"></div>
 <p class="muted tiny">Pilih format QR standar (1 akun / QR) saat ekspor. File dibaca secara lokal; kunci mentah tidak ditampilkan dan file HTML tidak dikirim.</p>
 <p id="recovery-progress" role="status" class="muted" aria-live="polite">Pilih file untuk memeriksa kecocokan akun.</p>
 <div id="recovery-report" hidden></div>
 <label class="check-label" id="recovery-confirm-label" hidden><input type="checkbox" id="recovery-confirm"> Saya memastikan file berasal dari dashboard lama yang benar dan setuju memulihkan akun yang cocok.</label>
 <div class="modal-actions"><button class="btn" type="button" data-action="close-modal">Tutup</button><button id="recovery-apply" class="btn primary" type="button" disabled>Pulihkan akun yang cocok</button></div>`);
 const root=$('#modal-root .modal'),input=$('#recovery-file'),progress=$('#recovery-progress'),report=$('#recovery-report'),confirm=$('#recovery-confirm'),confirmLabel=$('#recovery-confirm-label'),apply=$('#recovery-apply');
 root.classList.add('otp-history-modal','otp-recovery-modal');
 let entries=[],busy=false;
 const active=()=>root.isConnected&&state?.user.id===userId&&isAdmin()&&page==='otp';
 const labels={matched:'Cocok',missing:'Tidak ditemukan',ambiguous:'Tidak unik',duplicate:'Duplikat QR',restored:'Dipulihkan',already:'Sudah berfungsi',conflict:'Kunci aktif berbeda — dilewati',mismatch:'Data berubah — dilewati',changed:'Data berubah — coba lagi'};
 function draw(){
  const matched=entries.filter(e=>e.status==='matched').length;
  report.hidden=entries.length===0;
  if(entries.length)report.innerHTML=`<div class="recovery-summary"><strong>${entries.length} akun terbaca</strong> · ${matched} siap dipulihkan · ${entries.length-matched} lainnya</div><div class="recovery-list">${entries.map(e=>`<div class="recovery-row"><div><strong>${esc(e.label)}</strong><small class="muted">${esc(e.owner_name||'Tanpa nama pemilik')}</small></div>${pill(labels[e.status]||'Perlu diperiksa',['matched','restored','already'].includes(e.status)?'success':'gold')}</div>`).join('')}</div>`;
  confirmLabel.hidden=!matched;confirm.disabled=busy;
  input.disabled=busy;apply.disabled=busy||!matched||!confirm.checked;
  apply.textContent=matched?'Pulihkan '+matched+' akun':'Pulihkan akun yang cocok';
 }
 input.onchange=async()=>{
  const file=input.files?.[0];if(!file||busy)return;
  entries=[];confirm.checked=false;busy=true;draw();progress.textContent='Membaca file secara lokal…';
  try{
   const decoded=await readRecoveryFile(file,{cancelled:()=>!active(),progress:(n,total)=>{if(active())progress.textContent='Membaca QR '+n+' dari '+total+'…';}});
   if(!active())return;
   entries=matchRecoveryAccounts(decoded,state.accounts);
   progress.textContent='Periksa daftar dan pastikan setiap nama akun serta pemilik benar sebelum melanjutkan.';
  }catch(e){if(active())progress.textContent=e.message;}
  finally{busy=false;if(active())draw();}
 };
 confirm.onchange=draw;
 apply.onclick=async()=>{
  if(busy||!active()||!confirm.checked)return;
  const ready=entries.filter(e=>e.status==='matched');
  if(!ready.length)return;
  busy=true;draw();let finished=0;
  try{
   for(let i=0;i<ready.length;i+=20){
    if(!active())return;
    progress.textContent='Memulihkan akun '+(i+1)+'–'+Math.min(i+20,ready.length)+' dari '+ready.length+'…';
    const part=ready.slice(i,i+20);
    const response=await api('/accounts/recover','POST',{confirmed:true,accounts:part.map(({id,label,issuer,owner_name,algorithm,digits,period,secret})=>({id,label,issuer,owner_name,algorithm,digits,period,secret}))});
    if(!active())return;
    const mapped=new Map(response.results.map(r=>[r.id,r.status]));
    for(const e of part){e.status=mapped.get(e.id)||'changed';e.secret='';}
    finished+=part.length;draw();
   }
   const restored=entries.filter(e=>e.status==='restored').length,already=entries.filter(e=>e.status==='already').length;
   progress.textContent=restored+' berhasil dipulihkan · '+already+' sudah berfungsi · '+(entries.length-restored-already)+' tidak diubah.';
   toast('Pemulihan selesai. Periksa angka OTP di Kelola OTP.');
  }catch(e){if(active())progress.textContent='Pemulihan berhenti setelah '+finished+' akun. '+e.message+' Pilih ulang file jika diperlukan; akun yang telah berfungsi tidak akan ditimpa.';}
  finally{managerCodes.clear();managerLast=0;busy=false;confirm.checked=false;if(active()){draw();refresh(true).catch(()=>{});}}
 };
 draw();
}

function importQR(){
 if(!isAdmin())return;if(!state.categories.length){toast('Tambahkan kategori terlebih dahulu.');return;}
 stopQrCamera();const session={entries:[],seen:new Set(),batches:new Map(),reading:false,owner:'',category:''};qrImportSession=session;
 modal('Import QR Authenticator',`<div class="qr-import-options"><button type="button" class="btn" id="qr-paste">${icon('list')} Tempel gambar / Ctrl+V</button><label class="btn" for="qr-file">${icon('plus')} Upload gambar</label><button type="button" class="btn" id="qr-camera">${icon('qr')} Kamera</button><input type="file" id="qr-file" accept="image/*" hidden></div><div id="qr-drop" class="qr-import-zone" tabindex="0" role="region" aria-label="Tempel gambar QR dengan Ctrl V"><strong>Tempel gambar QR di sini</strong><span>Tekan Ctrl+V / ⌘V, upload gambar, atau scan menggunakan kamera.</span><img id="qr-preview" alt="Pratinjau gambar QR" hidden></div><video id="qr-video" autoplay muted playsinline hidden></video><p id="qr-note" class="muted tiny" role="status">Mendukung QR satu akun dan transfer Google Authenticator.</p><div id="qr-results"></div>`,async()=>{
  if(qrImportSession!==session||!session.entries.length)throw Error('Tempel, upload, atau scan QR terlebih dahulu.');
  if(session.reading)throw Error('Tunggu sampai pembacaan QR selesai.');
  if(session.entries.some(e=>!e.label.trim()||!e.owner_id||!e.category_id))throw Error('Isi Nama OTP, Nama Staff dan Kategori pada semua akun.');
  stopQrCamera();await mutate('/accounts/import','POST',{accounts:session.entries},()=>{for(const e of session.entries){if(state.accounts.some(a=>a.id===e.id))continue;const {secret,...metadata}=e;state.accounts.push({...metadata,owner_name:staffName(e.owner_id)});}});toast(session.entries.length+' akun OTP berhasil disimpan.');
 });$('#modal-root .modal').classList.add('qr-import-modal');
 const process=async file=>{if(qrImportSession!==session||session.reading)return;session.reading=true;renderImportResults(session);$('#qr-note').textContent='Membaca QR…';try{const value=await readQrFile(file);if(qrImportSession!==session)return;if(qrPreviewUrl)URL.revokeObjectURL(qrPreviewUrl);qrPreviewUrl=URL.createObjectURL(file);$('#qr-preview').src=qrPreviewUrl;$('#qr-preview').hidden=false;acceptImportedQr(session,value);}catch(e){if(qrImportSession===session)$('#qr-note').textContent=e.message;}finally{session.reading=false;if(qrImportSession===session)renderImportResults(session);}};
 activeQrPaste=e=>{const file=clipboardImage(e.clipboardData);if(file){e.preventDefault();process(file);}else if(!e.target?.matches?.('input,textarea')){$('#qr-note').textContent='Clipboard belum berisi gambar. Gunakan Copy image atau screenshot, lalu Ctrl+V.';}};
 $('#qr-paste').onclick=async()=>{try{if(!navigator.clipboard?.read)throw Error('Gunakan Ctrl+V untuk menempel gambar.');const items=await navigator.clipboard.read();for(const item of items){const type=item.types.find(type=>type.startsWith('image/'));if(type){await process(await item.getType(type));return;}}throw Error('Clipboard belum berisi gambar QR. Salin gambar atau screenshot terlebih dahulu.');}catch(e){if(qrImportSession===session)$('#qr-note').textContent=e.name==='NotAllowedError'?'Gunakan Ctrl+V atau izinkan akses clipboard browser.':e.message;}};
 $('#qr-file').onchange=e=>{if(e.target.files[0])process(e.target.files[0]);e.target.value='';};$('#qr-camera').onclick=()=>startImportCamera(session);
 const zone=$('#qr-drop');zone.onclick=()=>zone.focus();zone.ondragover=e=>e.preventDefault();zone.ondrop=e=>{e.preventDefault();const file=clipboardImage(e.dataTransfer);if(file)process(file);};zone.focus();
 const update=e=>{const field=e.target.dataset.importField,id=e.target.dataset.importId;if(field&&id){const row=session.entries.find(e=>e.id===id);if(row)row[field]=e.target.value;}if(e.target.id==='import-owner-all'||e.target.id==='import-category-all'){const field=e.target.id==='import-owner-all'?'owner_id':'category_id';session[field==='owner_id'?'owner':'category']=e.target.value;session.entries.forEach(entry=>entry[field]=e.target.value);renderImportResults(session);}};
 $('#qr-results').addEventListener('input',e=>{update(e);updateImportSave(session);});$('#qr-results').addEventListener('change',e=>{update(e);updateImportSave(session);});renderImportResults(session);
}


document.addEventListener('paste',e=>{if($('#qr-drop')&&activeQrPaste)activeQrPaste(e);});

async function showOtpHistory(offset){
 if(!isAdmin())return;
 const {rows,total}=await api('/requests/history?offset='+offset);
 const pages=Math.max(1,Math.ceil(total/50)),pageNumber=Math.floor(offset/50)+1;
 if(pageNumber>pages)return showOtpHistory((pages-1)*50);
 const managing=page==='data-management';
 const columns=['Nama staff','Akun OTP','Waktu (WIB)','Status',...(managing?['Aksi']:[])];
 const history=table(columns,rows.map(r=>{
  const status=({pending:'Menunggu',approved:'Disetujui',rejected:'Ditolak',cancelled:'Dibatalkan',expired:'Kedaluwarsa'})[r.status]||r.status;
  const values=[
   esc(r.name),
   esc(r.label),
   esc(leaveDate(attendanceDay({clock_in:r.created_at})))+' '+esc(time(r.created_at)),
   esc(status),
   ...(managing?[btn('Hapus','delete-otp-history:'+r.id,'small danger','trash')]:[])
  ];
  return `<tr>${values.map((value,index)=>`<td><span class="otp-history-label" aria-hidden="true">${columns[index]}</span>${value}</td>`).join('')}</tr>`;
 }),{scroll:false});
 const range=`<div class="otp-history-range">
  <div class="field"><label for="otp-history-from">Tanggal awal</label><input id="otp-history-from" type="date"></div>
  <div class="field"><label for="otp-history-to">Tanggal akhir</label><input id="otp-history-to" type="date"></div>
  ${btn('Hapus rentang tanggal','delete-otp-history-range','danger','trash')}
 </div>`;
 const start=Math.max(1,Math.min(pageNumber-2,pages-4));
 const pageButtons=Array.from({length:Math.min(5,pages)},(_,index)=>{
  const number=start+index;
  return number===pageNumber
   ?`<span class="btn small" aria-current="page" aria-label="Halaman ${number}">${number}</span>`
   :btn(String(number),'otp-history:'+((number-1)*50),'small');
 }).join('');
 const pagination=`<nav class="modal-actions otp-history-pages" aria-label="Halaman riwayat OTP">
  <span class="muted">Halaman ${pageNumber} dari ${pages}</span>
  ${pageNumber>1?btn('Kembali','otp-history:'+(offset-50),'small'):''}
  ${pageButtons}
  ${pageNumber<pages?btn('Berikutnya','otp-history:'+(offset+50),'small'):''}
 </nav>`;
 modal('Riwayat permintaan OTP',(managing?range:'')+history+pagination);
 $('#modal-root .modal').classList.add('otp-history-modal');
}
async function deleteOtpHistoryRange(){
 if(!isAdmin()||page!=='data-management')return;
 const from=$('#otp-history-from').value,to=$('#otp-history-to').value;
 if(!validLeaveDates(from,to))throw new Error('Pilih tanggal awal dan akhir yang valid.');
 await confirmAction('Hapus riwayat OTP permanen?',`Semua permintaan OTP dari ${leaveDate(from)} sampai ${leaveDate(to)} (WIB) akan dihapus dari database. Persetujuan yang masih aktif dalam rentang itu juga dicabut.`,async()=>{
  const {deleted}=await api('/requests/history','DELETE',{from,to});
  await refresh(true);await loadDataManagement(dataManagementView?.before||today());
  toast(deleted?deleted+' permintaan OTP dihapus permanen.':'Tidak ada permintaan OTP dalam rentang tanggal itu.');
 },'Hapus permanen');
}
async function confirmAction(title,description,callback,label='Lanjutkan',tone='danger'){
 const message=Array.isArray(description)?description.map(part=>typeof part==='string'?esc(part):`<strong>${esc(part.strong)}</strong>`).join(''):esc(description);
 modal(title,`<p class="muted" style="margin-bottom:22px">${message}</p><div class="actions" style="justify-content:end">${btn('Batal','close-modal')}<button class="btn ${tone}" id="confirm">${esc(label)}</button></div>`);$('#confirm').onclick=async e=>{e.target.disabled=true;try{await callback();closeModal();render();}catch(err){toast(err.message);e.target.disabled=false;}};}
async function loadRecap(){from=$('#f-from')?.value||from;to=$('#f-to')?.value||to;if(from>to||new Date(to)-new Date(from)>93*86400000)throw new Error('Pilih rentang maksimal 93 hari dengan urutan yang benar.');await loadRecapRange(true);}
function exportCSV(){if(!recap.length){toast('Lihat rekap yang berisi data terlebih dahulu.');return;}const safe=v=>{let s=String(v??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};const rows=[['Tanggal','Nama','Role','Shift','Clock In WIB','Terlambat menit'],...recap.map(a=>[a.work_date.slice(0,10),a.name||staffName(a.staff_id),a.role||state.staff.find(s=>s.id===a.staff_id)?.role,a.shift_name||shiftName(a.shift_id),time(a.clock_in),a.late_minutes])];const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(safe).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`Rekap-OTP-Request-${from}-${to}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
let autoApproveBusy=false;
async function toggleAutoApprove(){
 if(!isAdmin()||autoApproveBusy)return;
 autoApproveBusy=true;
 const userId=state.user.id;
 try{
  const {autoApprove}=await api('/requests/auto-approve','PUT',{enabled:!state.autoApprove});
  if(state?.user.id!==userId)return;
  refreshVersion++;
  state.autoApprove=autoApprove;
  redrawRequestView();
  toast(autoApprove?'Auto Approve aktif.':'Auto Approve nonaktif.');
 }finally{autoApproveBusy=false;}
}
async function action(raw,button){const [a,id]=raw.split(':');if(a.startsWith('permission-'))return permissionAction(a,id);if(a==='theme-music'){themeMusic.toggle();return;}if(a.startsWith('background-'))return backgroundAction(a,id);if(a.startsWith('pk-'))return pkAction(a,id);if(['add-leave','edit-leave','cancel-leave'].includes(a)&&(page!=='staff'||!isAdmin()))return;switch(a){case'control-center':controlCenter();break;case'menu-visibility':await changeMenuVisibility(button);break;case'mobile-menu':mobileMenu();break;case'install-app':{const result=await installPwa();if(result==='manual')modal('Pasang OTP Request','<p>Android: buka menu browser lalu pilih Install aplikasi atau Tambahkan ke layar utama.</p><p style="margin-top:12px">iPhone/iPad: buka melalui Safari, tekan Bagikan lalu Tambahkan ke Layar Utama.</p>');break;}case'check-register-name':await checkRegistrationName();break;case'auth-register':authMode='register';renderAuth();break;case'auth-login':authMode='login';renderAuth();break;case'auth-setup':authMode='setup';renderAuth();break;case'close-modal':closeModal();break;case'logout':if(!demo)await api('/logout','POST',{});demo=false;state=null;sessionStorage.removeItem('wdbos-demo');renderAuth();break;case'notifications':{if(!isAdmin())break;const permission=await desktopNotifications.enable();toast(permission==='granted'?'Notifikasi desktop aktif · otomatis ditutup setelah 10 detik.':permission==='denied'?'Notifikasi diblokir. Izinkan notifikasi di pengaturan situs browser.':'Browser ini belum mendukung notifikasi desktop.');break;}case'otp-history':await showOtpHistory(Number(id));break;case'delete-otp-history-range':await deleteOtpHistoryRange();break;case'delete-otp-history':if(isAdmin()&&page==='data-management')await confirmAction('Hapus riwayat OTP?','Permintaan ini akan dihapus permanen dan persetujuan OTP yang masih aktif akan dicabut.',async()=>{await api('/requests/'+id,'DELETE',{});await refresh(true);await loadDataManagement(dataManagementView?.before||today());toast('Riwayat OTP dihapus permanen.');},'Hapus permanen');break;case'auto-approve':await toggleAutoApprove();break;case'refresh':await refresh();toast('Data berhasil diperbarui.');break;case'go-whitelist':go('whitelist');break;case'go-request':go('request');break;case'go-attendance':go('attendance');break;case'add-shift':editShift();break;case'edit-shift':editShift(id);break;case'delete-shift':await confirmAction('Nonaktifkan shift?','Staff pada shift ini tidak dapat Clock In sampai shift diaktifkan kembali.',()=>mutate('/shifts/'+id,'DELETE',{},()=>state.shifts.find(s=>s.id===id).active=false));break;case'register-whitelist':registerWhitelist(id);break;case'add-whitelist':addWhitelist();break;case'delete-whitelist':case'delete-staff':await removeStaffFromDirectory(a==='delete-whitelist'?'whitelist':'staff',id);break;case'data-reload':await loadDataManagement($('#data-before')?.value);break;case'data-cutoff':await loadDataManagement(rangeStart(Number(id)));break;case'data-delete':await purgeDataScope(id);break;case'data-recap':await showCleanupRecap();break;case'data-recap-filter':await showCleanupRecap($('#cleanup-recap-from')?.value,$('#cleanup-recap-to')?.value);break;case'data-requests':await showOtpHistory(0);break;case'data-permissions':await loadPermissionCleanup(Number(id),true);break;case'data-permissions-close':permissionHistoryView=null;renderPage();break;case'data-permission-delete':await deletePermissionHistory(id);break;case'edit-staff':editStaff(id);break;case'add-leave':leaveForm();break;case'edit-leave':leaveForm(id);break;case'cancel-leave':await confirmAction('Batalkan cuti staff?','Jadwal cuti dibatalkan. Atur ulang shift staff melalui menu Staff agar masuk tabel pagi atau malam.',()=>mutate('/leaves/'+id+'/cancel','POST',{},()=>{state.leaves.find(l=>l.id===id).cancelled_at=new Date().toISOString();}));break;case'toggle-category':toggleCategory(id);break;case'add-category':categoryForm();break;case'edit-category':categoryForm(id);break;case'delete-category':if(!isAdmin())return;if(state.accounts.some(a=>a.category_id===id))throw new Error('Kategori masih berisi akun OTP. Pindahkan atau nonaktifkan semua akun terlebih dahulu.');await confirmAction('Arsipkan kategori OTP?', 'Kategori akan diarsipkan. Gunakan Kelola Data untuk menghapus permanen kategori yang tidak lagi memiliki akun OTP.',()=>mutate('/categories/'+id,'DELETE',{},()=>state.categories=state.categories.filter(c=>c.id!==id)));break;case'edit-account':accountForm({...state.accounts.find(a=>a.id===id)},id);break;case'add-account':accountForm();break;case'import-qr':importQR();break;case'recover-otp':openOtpRecovery();break;case'delete-account':await confirmAction('Nonaktifkan akun OTP?','Akun ini tidak lagi tersedia untuk permintaan kode.',()=>mutate('/accounts/'+id,'DELETE',{},()=>state.accounts=state.accounts.filter(a=>a.id!==id)));break;case'request':await sendOtpRequest(id);break;case'request-again':closeModal();await sendOtpRequest(id);break;case'approve':case'reject':if(a==='approve'&&!canApproveRequest(state.requests.find(r=>r.id===id)))throw new Error('Approval tersedia saat sisa kode OTP di atas 10 detik. Tunggu kode baru.');await mutate('/requests/'+id+'/decision','POST',{status:a==='approve'?'approved':'rejected'},()=>{const r=state.requests.find(r=>r.id===id);r.status=a==='approve'?'approved':'rejected';r.expires_at=new Date((Math.floor(Date.now()/30000)+1)*30000).toISOString();});renderPage();break;case'copy-otp':await copyOtp(id);break;case'copy-account-otp':await copyManagerOtp(id);break;case'export-otp':await exportSelectedOtp();break;case'download-otp-export':downloadOtpExport();break;case'hide-request':await hideOwnRequest(id);break;case'clock-in':await directClockIn();break;case'range':{from=rangeStart(+id);to=today();await loadRecapRange(true);break;}case'load-recap':await loadRecap();break;case'export':exportCSV();break;case'delete-recap':await deleteRecap(id);break;case'delete-recap-range':await deleteRecap();break;case'password':modal('Ganti password',field('PASSWORD LAMA','current','password','','required autocomplete="current-password"')+field('PASSWORD BARU','password','password','','required minlength="1" maxlength="128" autocomplete="new-password"')+'<p class="muted tiny">Semua sesi akan diakhiri setelah password diganti.</p>',async b=>{await api('/password','POST',b);state=null;toast('Password diganti. Silakan masuk kembali.');});break;}}
async function loadRecapRange(updateControls=false){
 const request=++recapRequest,userId=state.user.id;
 const dates=new URLSearchParams({from,to});
 const rows=await api('/recap?'+dates);
 if(request!==recapRequest||state?.user.id!==userId||dates.get('from')!==from||dates.get('to')!==to)return;
 if(!updateControls&&JSON.stringify(recap)===JSON.stringify(rows))return;
 recap=rows;
 if(page==='recap')renderPage();
}
document.addEventListener('click',async e=>{const eye=e.target.closest('[data-password-target]');if(eye){togglePassword(eye);return;}const b=e.target.closest('[data-action],[data-page]');if(!b)return;if(b.dataset.page){if($('#modal-root').children.length)closeModal();go(b.dataset.page);return;}try{await action(b.dataset.action,b);}catch(err){toast(err.message);}});
document.addEventListener('change',e=>{if(e.target.id==='f-from'||e.target.id==='f-to'){syncRangeButtons();return;}if(e.target.id==='otp-export-mode'){if(isAdmin()&&page==='otp')exportMode=e.target.value==='single'?'single':'migration';return;}if(e.target.matches?.('.otp-export-select')){if(!isAdmin()||page!=='otp')return;const id=e.target.dataset.accountId;if(e.target.checked)exportSelection.add(id);else exportSelection.delete(id);renderPage();return;}if(e.target.id==='otp-select-all'){if(!isAdmin()||page!=='otp')return;exportSelection.clear();if(e.target.checked)state.accounts.forEach(a=>exportSelection.add(a.id));renderPage();return;}if(e.target.id==='leave-filter'){leaveView=e.target.value;renderPage();}});
document.addEventListener('input',e=>{if(e.target.id==='search'){search=e.target.value;const start=e.target.selectionStart;renderPage();const input=$('#search');input.focus();input.setSelectionRange(start,start);}});
document.addEventListener('keydown',e=>{const modal=$('#modal-root .modal');if(!modal)return;if(e.key==='Escape')closeModal();if(e.key==='Tab'){const els=[...modal.querySelectorAll('button,input,select,textarea,a[href]')].filter(el=>!el.disabled);const first=els[0],last=els.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
document.addEventListener('submit',async e=>{if(e.target.id!=='auth-form')return;e.preventDefault();const form=e.target,b=Object.fromEntries(new FormData(form)),button=form.querySelector('[type=submit]');button.disabled=true;try{if(authMode==='register'&&form.dataset.verifiedName!==registrationName(b.name))throw new Error('Cek nama lengkap di whitelist terlebih dahulu.');if(!configured)throw new Error('Layanan database belum terhubung. Hubungi pengelola.');await api('/'+authMode,'POST',b);if(authMode!=='login'){authMode='login';renderAuth();toast('Berhasil. Silakan login dengan akun Anda.');}else{demo=false;await refresh();}}catch(err){form.querySelector('.form-error').textContent=err.message;}finally{button.disabled=authMode==='register'&&form.dataset.verifiedName!==registrationName(form.querySelector('[name="name"]')?.value);}});
function updateWorkspaceClock(){
 const clock=$('[data-clock]'),date=$('[data-workspace-date]');
 if(clock)clock.textContent=fullTime();
 if(date){
  const label=dateLabel();
  if(date.textContent!==label)date.textContent=label;
 }
}
setInterval(updateWorkspaceClock,1000);
// One lightweight scheduler; HTTP requests only when due.
setInterval(async()=>{
 if(!state||demo||document.hidden||fullRefreshes||requestRefreshBusy||clockInBusy||$('#modal-root').children.length||Date.now()-lastFullAttempt<fullPollDelay())return;
 try{await refresh(true);if((['dashboard','request','live-chat','attendance'].includes(page)||(!isAdmin()&&page==='shift'))&&!$('#search')?.matches(':focus'))renderPage();}catch(error){if(error.status===401&&state)renderAuth();}
},1000);
let lastDay=today(),lastCycles='',dayResetTimer;
function checkDayRollover(){
 const day=today(),cycles=(state?.shifts||[]).map(s=>attendanceCycleDay(s,attendanceNow())).join('|');if(day===lastDay&&cycles===lastCycles)return;lastDay=day;lastCycles=cycles;
 if(!state)return;
 renderPage();
 if(!demo)refresh(true).then(()=>{if(state)renderPage();}).catch(()=>{});
}
function scheduleDayReset(){
 clearTimeout(dayResetTimer);
 const nextMidnight=Date.parse(today()+'T00:00:00+07:00')+86400000;
 dayResetTimer=setTimeout(()=>{checkDayRollover();scheduleDayReset();},Math.max(1,nextMidnight-Date.now()));
}
scheduleDayReset();
setInterval(checkDayRollover,1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){checkDayRollover();scheduleDayReset();if(['dashboard','attendance','request'].includes(page))lastRequestAttempt=0;}});
window.addEventListener('focus',()=>{checkDayRollover();scheduleDayReset();});
let lastRequestStatus='';setInterval(()=>{if(!state||page!=='request'||$('#modal-root').children.length)return;const signature=currentRequests().map(r=>r.id+':'+r.status).join('|');if(signature!==lastRequestStatus){lastRequestStatus=signature;renderPage();}},1000);
function finishThemeStartup(){document.documentElement?.removeAttribute?.('data-theme-loading');}
async function boot(){try{localStorage.removeItem('wdbos-theme');localStorage.removeItem('wdbos-demo-v1');sessionStorage.removeItem('wdbos-demo');}catch{}if(navigator.onLine===false){renderAuth();toast('Koneksi internet diperlukan untuk login, absensi dan OTP.');return;}try{const h=await api('/health');configured=h.configured===true;}catch{configured=false;renderAuth();toast('Layanan belum dapat dihubungi. Coba lagi sebentar.');return;}if(!configured){renderAuth();return;}try{await refresh();}catch{
  // Do not paint Classic Glass and then replace it when the public theme arrives.
  // A slow or unavailable appearance service must not block the login form indefinitely.
  let timer;try{await Promise.race([syncAuthTheme(true,true),new Promise(resolve=>{timer=setTimeout(resolve,2500);})]);}finally{clearTimeout(timer);}
  if(!state)renderAuth();
 }}

boot();

setInterval(()=>{if(!state||document.hidden)return;if(codeUser!==state.user.id){forgetOtpCodes();codeUser=state.user.id;}for(const [id,c]of codeCache){if(c.expiresAt<=Date.now()){codeCache.delete(id);const r=state.requests.find(r=>r.id===id);if(r)r.status='expired';redrawRequestView();}else{const el=document.querySelector('[data-otp-countdown="'+id+'"]');if(el)el.textContent='Berlaku '+Math.ceil((c.expiresAt-Date.now())/1000)+' detik'+(demo?' · Kode contoh':'');}}syncApprovedCodes().catch(()=>{});},1000);

const managerCodes=new Map();let managerBusy=false,managerUser='',managerOffset=0,managerLast=0;
const managerNow=()=>Date.now()+managerOffset;
function canApproveRequest(r){
 if(!state||!isAdmin()||!r||r.status!=='pending'||new Date(r.expires_at).getTime()<=managerNow())return false;
 const c=managerCodes.get(r.account_id);return managerUser===state.user.id&&!!c&&c.expiresAt-managerNow()>10000;
}
function approvalButton(r){const allowed=canApproveRequest(r);return `<button class="btn small primary approval-button" data-action="approve:${esc(r.id)}" ${allowed?'':'disabled'} title="${allowed?'Setujui request':'Tunggu kode OTP dengan sisa durasi di atas 10 detik'}">${icon('check')} Setujui</button>`;}
function managerOtp(id){
 const c=managerCodes.get(id),valid=c&&managerUser===state.user.id&&c.expiresAt>managerNow();
 const remaining=valid?Math.ceil((c.expiresAt-managerNow())/1000):0,critical=valid&&c.expiresAt-managerNow()<=10000;
 return `<div class="manager-otp ${valid?(critical?'otp-critical':'otp-safe'):''}" data-manager-otp="${esc(id)}"><div class="manager-otp-code">${valid?esc(c.code):'······'}</div><div class="otp-time-label tiny">${valid?'Kode berganti dalam '+remaining+' detik':c?.blocked==='legacy-key-required'?'Kunci OTP lama belum dikonfigurasi':c?.blocked==='key-required'?'Kunci enkripsi belum dikonfigurasi':c?.blocked==='decrypt-failed'?'Kunci enkripsi tidak cocok atau data akun rusak':c?.blocked==='request-error'?'Gagal memuat kode · mencoba kembali':c?.blocked==='unavailable'?'Akun tidak tersedia':'Memuat kode terbaru…'}${demo?' · Contoh demo':''}</div>${critical?'<div class="otp-warning tiny">Tunggu kode baru · Approval terkunci</div>':''}</div>`;
}

function renderedManagerAccountIds(){
 return [...new Set(Array.from(document.querySelectorAll('[data-manager-otp]')).filter(el=>{
  if(el.closest('[hidden]'))return false;
  const box=el.getBoundingClientRect();
  return box.height>0&&box.bottom>=-450&&box.top<=window.innerHeight+450;
 }).map(el=>el.dataset.managerOtp))];
}
async function syncManagerCodes(explicitIds=null){
 if(!state||!isAdmin()||document.hidden||!['otp','dashboard','request'].includes(page)||managerBusy)return;
 if(managerUser!==state.user.id){managerCodes.clear();managerUser=state.user.id;managerLast=0;}
 // Only fetch rendered/near-viewport accounts whose code is absent or actually expired.
 const now=managerNow();
 const needed=[...new Set(explicitIds||renderedManagerAccountIds())].filter(id=>{
  const cached=managerCodes.get(id);
  return !(cached?.retryAt>Date.now())&&(!cached||cached.expiresAt<=now);
 }).slice(0,200);
 if(!needed.length||Date.now()-managerLast<1500)return;
 managerBusy=true;const userId=state.user.id;managerLast=Date.now();
 try{
  const data=await api('/accounts/live-codes','POST',{ids:needed});
  if(!state||state.user.id!==userId||!isAdmin())return;
  managerOffset=data.serverTime-Date.now();
  const returned=new Set();
  data.codes.forEach(c=>{returned.add(c.id);managerCodes.set(c.id,c.blocked?{...c,retryAt:Date.now()+60000}:c);});
  for(const id of needed)if(!returned.has(id))managerCodes.set(id,{expiresAt:0,blocked:'unavailable',retryAt:Date.now()+30000});
  updateManagerDisplays();
 }catch(error){
  managerLast=Date.now()+3500;if(error.status===401&&state?.user.id===userId)renderAuth();else if(state?.user.id===userId){for(const id of needed)managerCodes.set(id,{expiresAt:0,blocked:'request-error',retryAt:Date.now()+7000});updateManagerDisplays();}
 }finally{managerBusy=false;}
}
function updateManagerDisplays(){
 if(!state||!isAdmin()||document.hidden||!['otp','dashboard','request'].includes(page))return;
 document.querySelectorAll('[data-manager-otp]').forEach(el=>{const holder=document.createElement('div');holder.innerHTML=managerOtp(el.dataset.managerOtp);const next=holder.firstElementChild;if(el.className!==next.className)el.className=next.className;if(el.innerHTML!==next.innerHTML)el.innerHTML=next.innerHTML;});
 document.querySelectorAll('.copy-manager-otp').forEach(button=>{const c=managerCodes.get(button.dataset.accountId);button.disabled=!(c&&managerUser===state.user.id&&c.expiresAt>managerNow());});
 document.querySelectorAll('.approval-button').forEach(button=>{const id=button.dataset.action.slice('approve:'.length),allowed=canApproveRequest(state.requests.find(r=>r.id===id));button.disabled=!allowed;button.title=allowed?'Setujui request':'Tunggu kode OTP dengan sisa durasi di atas 10 detik';});
}
let cleanupRecapRows=[],cleanupRecapFrom='',cleanupRecapTo='';
async function showCleanupRecap(start=rangeStart(7),end=today()){
 if(!isAdmin()||page!=='data-management')return;
 if(!validLeaveDates(start,end)||new Date(end)-new Date(start)>93*86400000||end>today())throw new Error('Pilih rentang tanggal valid, maksimal 93 hari.');
 cleanupRecapFrom=start;cleanupRecapTo=end;
 const userId=state.user.id,rows=await api('/recap?from='+encodeURIComponent(start)+'&to='+encodeURIComponent(end));
 if(!state||state.user.id!==userId||page!=='data-management')return;
 cleanupRecapRows=rows;
 modal('Kelola rekap absensi',`<p class="muted tiny">Pilih rentang atau catatan tertentu. Periksa tanggal sebelum penghapusan permanen.</p><div class="otp-history-range"><div class="field"><label for="cleanup-recap-from">Tanggal awal</label><input id="cleanup-recap-from" type="date" max="${today()}" value="${esc(start)}"></div><div class="field"><label for="cleanup-recap-to">Tanggal akhir</label><input id="cleanup-recap-to" type="date" max="${today()}" value="${esc(end)}"></div>${btn('Lihat','data-recap-filter','primary','search')}${btn('Hapus rentang','delete-recap-range','danger','trash')}</div>`+
 table(['Tanggal','Nama staff','Shift','Clock In','Aksi'],rows.map(a=>`<tr><td>${esc(a.work_date.slice(0,10))}</td><td>${esc(a.name||staffName(a.staff_id))}</td><td>${esc(a.shift_name||shiftName(a.shift_id))}</td><td>${time(a.clock_in)}</td><td>${btn('Hapus','delete-recap:'+a.id,'small danger','trash')}</td></tr>`)));
 $('#modal-root .modal').classList.add('otp-history-modal');
}
async function deleteRecap(id){
 if(!isAdmin()||page!=='data-management')return;
 const selected=cleanupRecapRows.find(r=>r.id===id),rangeFrom=id?cleanupRecapFrom:($('#cleanup-recap-from')?.value||cleanupRecapFrom),rangeTo=id?cleanupRecapTo:($('#cleanup-recap-to')?.value||cleanupRecapTo);
 if(!id&&(!validLeaveDates(rangeFrom,rangeTo)||rangeTo>today()||new Date(rangeTo)-new Date(rangeFrom)>93*86400000))throw new Error('Pilih rentang valid, maksimal 93 hari.');
 if(id&&!selected)throw new Error('Catatan tidak ditemukan.');
 await confirmAction('Hapus absensi permanen?',id?`Catatan ${selected.name||staffName(selected.staff_id)} tanggal ${selected.work_date.slice(0,10)} akan dihapus permanen dari database.`:`Semua catatan absensi tanggal ${rangeFrom} sampai ${rangeTo} akan dihapus permanen, termasuk hari ini jika terpilih. Tindakan ini tidak bisa dibatalkan.`,async()=>{
  const result=await api(id?'/recap/'+id:'/recap','DELETE',id?{}:{from:rangeFrom,to:rangeTo});
  await refresh(true);await loadDataManagement(dataManagementView?.before||today());toast(formatDataCount(result.deleted)+' catatan absensi dihapus permanen.');
 },'Hapus permanen');
}
setInterval(()=>{updateManagerDisplays();syncManagerCodes().catch(()=>{});},1000);

// Background manager notifications continue; idle staff do not poll unnecessarily.
setInterval(()=>{if(state&&!demo&&Date.now()>=requestBackoffUntil&&Date.now()-lastRequestAttempt>=requestPollDelay())refreshRequests().catch(()=>{});},1000);

setInterval(()=>{if(state)void syncBackground();else void syncAuthTheme();},1000);
document.addEventListener('visibilitychange',()=>{document.documentElement.toggleAttribute('data-scene-paused',document.hidden);if(!document.hidden){if(state||$('#auth-form'))applyGlobalBackground();if(state)void syncBackground(true);else void syncAuthTheme();}else updateBackgroundVideo();});
window.addEventListener('focus',()=>{if(state){if(Date.now()-bgLastCheck>=15000)void syncBackground(true);}else void syncAuthTheme();});
