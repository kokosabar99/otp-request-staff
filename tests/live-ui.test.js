import {test} from 'node:test';
import {createThemeMusic} from '../public/theme-music.js';
import {installButtonFeedback} from '../public/ui-feedback.js';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import * as policy from '../public/otp-policy.js';
import * as leave from '../public/leave-rules.js';
import * as attendance from '../public/attendance-rules.js';
import * as permission from '../public/permission-clock.js';
import {parseOtpUri,clipboardImage,readQrFrame} from '../public/qr-import.js';
import {buildMigrationBatches,decodeMigrationUri} from '../public/otp-migration.js';
import {buildOtpAuthUri,qrExportDocument,svgImageUrl} from '../public/otp-export.js';
import {createRequestNotifier} from '../public/desktop-notifications.js';
async function context(Clock=Date){
 const source=(await readFile(new URL('../public/app.js',import.meta.url),'utf8')).replace(/^import .*;$/gm,'').replace('\nboot();','');
 const ctx=vm.createContext({createThemeMusic,installButtonFeedback,...policy,...leave,...attendance,...permission,createRequestNotifier,buildOtpAuthUri,qrExportDocument,svgImageUrl,buildMigrationBatches,decodeMigrationUri,parseOtpUri,clipboardImage,readQrFrame,console,Date:Clock,URLSearchParams,crypto,window:{addEventListener(){}},document:{addEventListener(){},querySelectorAll(){return[]},hidden:false},setInterval(){},setTimeout(){},clearTimeout(){},clearInterval(){}});
 vm.runInContext(source,ctx);vm.runInContext(await readFile(new URL('./fixtures/staff-state.js',import.meta.url),'utf8'),ctx);return ctx;
}
test('live code is visible to manager in pending and management, hidden before staff approval and after expiry',async()=>{
 const ctx=await context();
 vm.runInContext(`state=demoSeed();normalizeDemo();demo=true;managerUser=state.user.id;managerCodes.set('a2',{code:'654321',expiresAt:Date.now()+20000});`,ctx);
 const pending=vm.runInContext(`requestItem(state.requests[0],true)`,ctx);assert(pending.includes('654321'));assert.match(pending,/Kode berganti dalam \d+ detik/);assert(pending.includes('Setujui'));
 const grid=vm.runInContext('otpPage(false)',ctx);assert(grid.includes('management-grid'));assert(grid.includes('654321'));
 vm.runInContext(`state.user=state.staff.find(s=>s.id==='s1');state.user.role='CS LC';`,ctx);
 assert(!vm.runInContext(`requestItem(state.requests[0])`,ctx).includes('654321'));assert(!vm.runInContext(`otpPage(true)`,ctx).includes('654321'));
 vm.runInContext(`state.user=state.staff[0];managerCodes.get('a2').expiresAt=Date.now()-1;`,ctx);assert(!vm.runInContext(`requestItem(state.requests[0],true)`,ctx).includes('654321'));
});

test('night attendance survives midnight and resets at noon; morning resets at midnight without deleting history',async()=>{
 let now=Date.parse('2026-11-16T23:59:59+07:00');
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const ctx=await context(Clock);
 vm.runInContext(`state=demoSeed();normalizeDemo();demo=true;page='dashboard';state.attendance=[{id:'night',staff_id:state.staff[0].id,shift_id:'malam',work_date:'2026-11-16',clock_in:'2026-11-16T19:45:00+07:00',clock_out:null,late_minutes:0},{id:'morning',staff_id:state.staff[1].id,shift_id:'pagi',work_date:'2026-11-16',clock_in:'2026-11-16T07:45:00+07:00'}];globalThis.draws=0;renderPage=()=>{draws++;};`,ctx);
 assert.equal(vm.runInContext('attToday().length',ctx),2);
 const history=vm.runInContext('JSON.stringify(state.attendance)',ctx);
 now=Date.parse('2026-11-17T00:00:00+07:00');vm.runInContext('checkDayRollover()',ctx);
 assert.equal(vm.runInContext('draws',ctx),1);assert.equal(vm.runInContext('attToday().length',ctx),1);
 now=Date.parse('2026-11-17T07:45:00+07:00');assert.equal(vm.runInContext('attToday().length',ctx),1);
 vm.runInContext('checkDayRollover()',ctx);assert.equal(vm.runInContext('draws',ctx),1);
 now=Date.parse('2026-11-17T11:59:59+07:00');assert.equal(vm.runInContext('attToday().length',ctx),1);
 now=Date.parse('2026-11-17T12:00:00+07:00');vm.runInContext('checkDayRollover()',ctx);
 assert.equal(vm.runInContext('draws',ctx),2);assert.equal(vm.runInContext('attToday().length',ctx),0);
 assert.equal(vm.runInContext('JSON.stringify(state.attendance)',ctx),history);
});
test('pending approval switches from green to locked red at 10 seconds and reopens for new code',async()=>{
 let now=Date.now();class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const ctx=await context(Clock);vm.runInContext(`state=demoSeed();normalizeDemo();demo=true;managerUser=state.user.id;managerCodes.set('a2',{code:'654321',expiresAt:Date.now()+11000});`,ctx);
 assert(vm.runInContext('canApproveRequest(state.requests[0])',ctx));let html=vm.runInContext('requestItem(state.requests[0],true)',ctx);assert(html.includes('otp-safe'));assert(!/approval-button[^>]*disabled/.test(html));
 now+=1000;assert(!vm.runInContext('canApproveRequest(state.requests[0])',ctx));html=vm.runInContext('requestItem(state.requests[0],true)',ctx);assert(html.includes('otp-critical'));assert(html.includes('10 detik'));assert(/approval-button[^>]*disabled/.test(html));
 now+=1000;assert(!vm.runInContext('canApproveRequest(state.requests[0])',ctx));
 now+=9000;html=vm.runInContext('requestItem(state.requests[0],true)',ctx);assert(!html.includes('654321'));assert(!vm.runInContext('canApproveRequest(state.requests[0])',ctx));
 vm.runInContext(`managerCodes.set('a2',{code:'123456',expiresAt:Date.now()+30000});`,ctx);assert(vm.runInContext('canApproveRequest(state.requests[0])',ctx));html=vm.runInContext('requestItem(state.requests[0],true)',ctx);assert(html.includes('otp-safe'));assert(html.includes('123456'));
 const dashboardHtml=vm.runInContext('dashboard()',ctx);assert(dashboardHtml.indexOf('pending-refresh')<dashboardHtml.indexOf('data-request-id='));
});

test('dashboard shows ON TIME until the end of shift starting minute, then red TERLAMBAT and seconds',async()=>{
 const now=Date.parse('2026-11-17T08:15:00+07:00');class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const ctx=await context(Clock);vm.runInContext(`state=demoSeed();normalizeDemo();state.user=state.staff[0];state.attendance=[{staff_id:state.user.id,shift_id:'pagi',work_date:today(),clock_in:today()+'T07:45:59+07:00',late_minutes:0}];`,ctx);
 let html=vm.runInContext(`shiftTable(state.shifts[0])`,ctx);assert(html.includes('pill success">ON TIME'));assert(html.includes('pill danger">Belum'));assert(!html.includes('TERLAMBAT'));assert(html.includes('07:45:59'));
 vm.runInContext(`state.attendance[0].clock_in=today()+'T07:46:00+07:00'`,ctx);html=vm.runInContext(`shiftTable(state.shifts[0])`,ctx);assert(html.includes('pill danger">TERLAMBAT'));assert(html.includes('07:46:00'));
 html=vm.runInContext('shiftPage()',ctx);assert(!html.includes('Toleransi'));assert(html.includes('07:45:00'));assert(html.includes('19:45:00'));
});

test('management provides per-account copy and selection, request screen has no QR export controls',async()=>{
 const ctx=await context();vm.runInContext(`state=demoSeed();normalizeDemo();managerUser=state.user.id;managerCodes.set('a1',{code:'123456',expiresAt:Date.now()+30000});`,ctx);
 let html=vm.runInContext('otpPage(false)',ctx);assert(html.includes('Salin OTP'));assert(html.includes('otp-export-select'));assert(html.includes('otp-select-all'));assert(html.includes('export-otp'));
 vm.runInContext(`exportSelection.add('a1');`,ctx);html=vm.runInContext('otpPage(false)',ctx);assert(html.includes('1 dipilih'));assert(html.includes('is-selected'));
 vm.runInContext(`state.user=state.staff.find(s=>s.id==='s1');state.user.role='CS LC';`,ctx);html=vm.runInContext('otpPage(true)',ctx);assert(!html.includes('otp-export-select'));assert(!html.includes('export-otp'));assert(!html.includes('copy-account-otp'));
});

test('closing camera scanner stops every track and releases video stream',async()=>{
 const ctx=await context();vm.runInContext(`globalThis.stopped=0;globalThis.video={srcObject:'stream',hidden:false};globalThis.cameraButton={innerHTML:''};document.querySelector=s=>s==='#qr-video'?video:s==='#qr-camera'?cameraButton:null;qrCameraStream={getTracks:()=>[{stop:()=>stopped++},{stop:()=>stopped++}]};stopQrCamera();`,ctx);assert.equal(vm.runInContext('stopped',ctx),2);assert.equal(vm.runInContext('qrCameraStream',ctx),null);assert.equal(vm.runInContext('video.srcObject',ctx),null);assert(vm.runInContext('video.hidden',ctx));
});

test('import preview shows names and required assignments, allows completed assignments from partial transfers, and ignores duplicate scans',async()=>{
 const ctx=await context();ctx.testBatches=buildMigrationBatches(Array.from({length:11},(_,i)=>({label:'Import '+i,uri:buildOtpAuthUri({label:'Import '+i,issuer:'Test'},'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')})),{batchId:100});
 vm.runInContext(`state=demoSeed();normalizeDemo();globalThis.nodes={'#qr-note':{textContent:''},'#qr-results':{innerHTML:''},'#modal-form [type="submit"]':{disabled:true,textContent:''}};document.querySelector=s=>nodes[s]||null;qrImportSession={entries:[],seen:new Set(),batches:new Map(),reading:false};acceptImportedQr(qrImportSession,testBatches[0].uri);`,ctx);
 assert.equal(vm.runInContext('qrImportSession.entries.length',ctx),10);assert(vm.runInContext(`nodes['#qr-results'].innerHTML.includes('Import 0')`,ctx));assert(vm.runInContext(`nodes['#qr-results'].innerHTML.includes('Nama Staff')`,ctx));assert(vm.runInContext(`nodes['#modal-form [type="submit"]'].disabled`,ctx));
 vm.runInContext("qrImportSession.owner='__all__';qrImportSession.category='admin';qrImportSession.entries.forEach(e=>{e.owner_id='__all__';e.category_id='admin';});renderImportResults(qrImportSession);",ctx);assert(!vm.runInContext(`nodes['#modal-form [type="submit"]'].disabled`,ctx));
 vm.runInContext('acceptImportedQr(qrImportSession,testBatches[0].uri);acceptImportedQr(qrImportSession,testBatches[1].uri);',ctx);assert.equal(vm.runInContext('qrImportSession.entries.length',ctx),11);assert(!vm.runInContext(`nodes['#modal-form [type="submit"]'].disabled`,ctx));assert(!vm.runInContext(`nodes['#qr-results'].innerHTML.includes('GEZDGNBV')`,ctx));
});
test('mobile navigation and menu preserve staff permissions and expose all manager menus',async()=>{
 const ctx=await context();vm.runInContext(`state=demoSeed();normalizeDemo();page='dashboard';`,ctx);
 let html=vm.runInContext('mobileNavigation()',ctx);assert(html.includes('data-page="dashboard"'));assert(html.includes('data-page="attendance"'));assert(html.includes('data-page="request"'));assert(html.includes('data-page="live-chat"'));assert(html.includes('data-page="permission"'));assert(html.includes('mobile-nav-count:6'));
 vm.runInContext(`modal=(title,body)=>{globalThis.menuHtml=body;};mobileMenu();`,ctx);assert(vm.runInContext(`menuHtml.includes('KELOLA OTP')&&menuHtml.includes('WHITELIST')&&menuHtml.includes('REKAP')`,ctx));
 vm.runInContext(`state.user=state.staff.find(s=>s.id==='s1');state.user.role='KASIR';page='attendance';mobileMenu();`,ctx);html=vm.runInContext('mobileNavigation()',ctx);assert(!html.includes('data-page="dashboard"'));assert(html.includes('data-page="permission"'));assert(html.includes('mobile-nav-count:5'));assert(html.includes('data-page="shift"'));assert(vm.runInContext(`!menuHtml.includes('KELOLA OTP')&&!menuHtml.includes('WHITELIST')`,ctx));assert(vm.runInContext(`menuHtml.includes('Pasang ke layar utama')`,ctx));
 for(const role of ['CS LC','KASIR']){
  ctx.staffRole=role;
  vm.runInContext(`state.user.role=staffRole;mobileMenu();renderPage=()=>{};globalThis.appNode={};document.documentElement={dataset:{}};document.querySelector=selector=>selector==='#app'?appNode:null;render();`,ctx);
  assert(vm.runInContext(`menuHtml.includes('Ganti password')&&appNode.innerHTML.includes('data-action="password"')`,ctx));
 }
});

test('staff SHIFT page shows morning and night assignments as read-only rows',async()=>{
 const ctx=await context();
 vm.runInContext(`state=demoSeed();state.user=state.staff[2];page='shift';
 state.shiftRoster=[
  {name:'Contoh Pagi',role:'CS LC',shift_name:'Pagi',start_time:'07:45:00',end_time:'19:45:00'},
  {name:'Contoh Malam',role:'KASIR',shift_name:'Malam',start_time:'19:45:00',end_time:'07:45:00'}
 ];
 globalThis.mainNode={};document.querySelector=()=>mainNode;renderPage();`,ctx);
 const html=vm.runInContext('mainNode.innerHTML',ctx);
 assert.match(html,/Shift Pagi[\s\S]*Contoh Pagi[\s\S]*07:45:00 WIB[\s\S]*19:45:00 WIB[\s\S]*Shift Malam[\s\S]*Contoh Malam/);
 assert.match(html,/<td data-label="Shift">PAGI<\/td>/);
 assert.match(html,/<td data-label="Shift">MALAM<\/td>/);
 assert.match(html,/<th>Nama staff<\/th><th>Role<\/th><th>Shift<\/th><th>Jam masuk<\/th><th>Jam pulang<\/th>/);
 assert(!html.includes('edit-shift')&&!html.includes('add-shift'));
 for(const role of ['CS LC','KASIR']){
  ctx.staffRole=role;
  vm.runInContext("state.user=state.staff.find(s=>s.role===staffRole);page='shift';renderPage();",ctx);
  assert.match(vm.runInContext('mainNode.innerHTML',ctx),/Staff cuti[\s\S]*Shift Pagi/);
  vm.runInContext(`state.leaves=[
   {staff_id:'demo-active',staff_name:'Contoh Cuti',role:'CS LC',start_date:today(),end_date:today()},
   {staff_id:'demo-upcoming',staff_name:'Cuti Besok',role:'KASIR',start_date:'2099-01-02',end_date:'2099-01-03'}
  ];renderPage();`,ctx);
  const shift=vm.runInContext('mainNode.innerHTML',ctx);
  assert.match(shift,/<th>Nama staff<\/th><th>Role<\/th><th>Mulai cuti<\/th><th>Sampai tanggal<\/th><th>Status<\/th>/);
  assert.match(shift,/Contoh Cuti[\s\S]*Sedang cuti/);
  assert.match(shift,/Cuti Besok[\s\S]*Terjadwal/);
  vm.runInContext("page='attendance';renderPage();",ctx);
  const attendance=vm.runInContext('mainNode.innerHTML',ctx);
  assert.match(attendance,/Kehadiran saya/);
  assert.doesNotMatch(attendance,/attendance-leave-card/);
 }
 for(const role of ['KAPTEN KASIR','CS LINE']){
  ctx.staffRole=role;
  vm.runInContext("state.user=state.staff.find(s=>s.role===staffRole);page='attendance';renderPage();",ctx);
  const attendance=vm.runInContext('mainNode.innerHTML',ctx);
  assert.match(attendance,/Kehadiran saya/);
  assert.doesNotMatch(attendance,/Staff cuti/);
  vm.runInContext("page='dashboard';renderPage();",ctx);
  assert.match(vm.runInContext('mainNode.innerHTML',ctx),/Staff cuti/);
 }
});

test('staff request button locks only the same OTP until its request expires',async()=>{
 const ctx=await context();
 vm.runInContext(`state=demoSeed();state.user=state.staff[2];
 state.attendance=[{staff_id:state.user.id,clock_in:new Date().toISOString()}];
 state.requests=[{staff_id:state.user.id,account_id:'a3',status:'pending',expires_at:new Date(Date.now()+300000).toISOString()}];
 `,ctx);
 const button=()=>vm.runInContext('requestAccountButton(state.accounts[2])',ctx);
 assert.match(button(),/aria-haspopup="dialog".*Menunggu persetujuan/);
 assert.doesNotMatch(button(),/disabled/);
 await vm.runInContext(`modal=(title,body)=>{globalThis.warning={title,body};};sendOtpRequest('a3')`,ctx);
 assert.match(vm.runInContext('warning.title',ctx),/masih menunggu/);
 assert.match(vm.runInContext('warning.body',ctx),/Jangan kirim permintaan berulang/);
 assert.doesNotMatch(vm.runInContext('warning.body',ctx),/<h3>/);
 assert.doesNotMatch(vm.runInContext('requestAccountButton(state.accounts[1])',ctx),/disabled/);
 vm.runInContext("state.requests[0].status='approved'",ctx);
 assert.match(button(),/disabled.*Tunggu kedaluwarsa/);
 vm.runInContext("state.requests[0].expires_at=new Date(Date.now()-1000).toISOString()",ctx);
 assert.match(button(),/Minta kode/);
 assert.doesNotMatch(button(),/disabled/);
});

test('menu visibility updates mobile navigation and falls back when every menu is hidden',async()=>{
 const ctx=await context();
 vm.runInContext(`state=demoSeed();normalizeDemo();state.user.role='KASIR';state.menuVisibility={'KASIR:attendance':false,'KASIR:live-chat':true};`,ctx);
 const html=vm.runInContext('mobileNavigation()',ctx);
 assert(!html.includes('data-page="attendance"'));
 assert(html.includes('data-page="live-chat"'));
 assert.equal(vm.runInContext('defaultPage()',ctx),'shift');
 vm.runInContext(`state.menuVisibility=Object.fromEntries(navs.map(([id])=>['KASIR:'+id,false]));`,ctx);
 assert.equal(vm.runInContext('defaultPage()',ctx),'');
 vm.runInContext('state.ownPermissionActive=true',ctx);
 assert.equal(vm.runInContext('defaultPage()',ctx),'permission');
});

test('Admin Master retains menu and Control Center visibility independently of role switches',async()=>{
 const ctx=await context();
 vm.runInContext(`state=demoSeed();normalizeDemo();state.user.role='KAPTEN KASIR';state.menuVisibility={'KAPTEN KASIR:dashboard':false,'KAPTEN KASIR:control-center':false};`,ctx);
 assert.equal(vm.runInContext("allowedNav(['dashboard'])||canOpenControlCenter()",ctx),false);
 vm.runInContext('state.isMasterAdmin=true',ctx);
 assert.equal(vm.runInContext("allowedNav(['dashboard'])&&canOpenControlCenter()",ctx),true);
});

test('Kumpulan PK copies only the note body and enables PK for Kasir only when switched on',async()=>{
 const ctx=await context();
 let copied;
 ctx.navigator={clipboard:{writeText(value){copied=value;}}};
 vm.runInContext(`state=demoSeed();normalizeDemo();state.user.role='CS LC';page='pk';toast=()=>{};pkView={data:{notes:[{id:'n',title:'Judul PK',body:'aku sayang kamu'}]}};`,ctx);
 await vm.runInContext("pkAction('pk-copy','n')",ctx);
 assert.equal(copied,'aku sayang kamu');
 vm.runInContext("state.user.role='KASIR';state.menuVisibility={'KASIR:pk':true};",ctx);
 assert.equal(vm.runInContext("allowedNav(['pk'])",ctx),true);
 vm.runInContext("state.menuVisibility={}",ctx);
 assert.equal(vm.runInContext("allowedNav(['pk'])||canOpenControlCenter()",ctx),false);
});


test('free-plan polling adapts to active requests, managers and hidden staff tabs',async()=>{
 let now=Date.parse('2026-12-23T10:00:00+07:00');class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const ctx=await context(Clock);
 vm.runInContext("state=demoSeed();normalizeDemo();demo=false;state.requests=[];page='dashboard';",ctx);
 assert.equal(vm.runInContext('requestPollDelay()',ctx),12000);
 now=Date.parse('2026-12-23T07:00:00+07:00');assert.equal(vm.runInContext('requestPollDelay()',ctx),6000);
 now=Date.parse('2026-12-23T10:00:00+07:00');
 assert.equal(vm.runInContext('fullPollDelay()',ctx),180000);
 vm.runInContext("document.hidden=true",ctx);assert.equal(vm.runInContext('requestPollDelay()',ctx),25000);assert.equal(vm.runInContext('fullPollDelay()',ctx),Infinity);
 vm.runInContext("state.user=state.staff.find(x=>x.role==='CS LC');page='request';",ctx);
 assert.equal(vm.runInContext('requestPollDelay()',ctx),Infinity);
 vm.runInContext("document.hidden=false",ctx);assert.equal(vm.runInContext('requestPollDelay()',ctx),60000);
 vm.runInContext("state.requests=[{status:'pending',expires_at:new Date(Date.now()+30000).toISOString()}]",ctx);
 assert.equal(vm.runInContext('requestPollDelay()',ctx),4000);
});
test('free-plan live code scheduler does not refetch a still-valid OTP',async()=>{
 const ctx=await context();
 vm.runInContext(`state=demoSeed();normalizeDemo();demo=false;page='otp';managerUser=state.user.id;let calls=0;let sent=[];
 renderedManagerAccountIds=()=>['a1','a2'];updateManagerDisplays=()=>{};api=async(path,method,body)=>{calls++;sent=body.ids;return {serverTime:Date.now(),codes:body.ids.map(id=>({id,code:'123456',expiresAt:Date.now()+30000}))};};
 managerCodes.set('a1',{code:'111111',expiresAt:Date.now()+30000});`,ctx);
 await vm.runInContext('syncManagerCodes()',ctx);
 assert.equal(vm.runInContext('calls',ctx),1);
 assert.equal(vm.runInContext('sent.join(",")',ctx),'a2');
 vm.runInContext('managerLast=0',ctx);
 await vm.runInContext('syncManagerCodes()',ctx);
 assert.equal(vm.runInContext('calls',ctx),1);
});

test('data management displays only staff activity histories even with a legacy inventory response',async()=>{
 const ctx=await context();
 vm.runInContext(`state=demoSeed();normalizeDemo();page='data-management';
  state.archivedStaff=[{id:'archived-user',name:'Archived Example'}];
  dataManagementView={userId:state.user.id,before:'2020-01-01',data:{
   scopes:[{id:'requests',table:'otp_requests',total:40,eligible:12},{id:'recap',total:8,eligible:3},{id:'leaves',total:1,eligible:0},{id:'permissions',total:10,eligible:4},{id:'audit',total:5,eligible:2},{id:'sessions',total:2,eligible:1},{id:'login-limits',total:3,eligible:2},{id:'inactive-accounts',total:107,eligible:107},{id:'archived-categories',total:5,eligible:5},{id:'inactive-shifts',total:2,eligible:2}],
   inventory:[{table:'staff',total:6},{table:'app_setup',total:1}],archivedStaff:1}};
 `,ctx);
 const html=vm.runInContext('dataManagementPage()',ctx);
 assert.match(html,/Hapus permanen/);
 assert.deepEqual([...html.matchAll(/data-action="data-delete:([^"]+)"/g)].map(m=>m[1]),['requests','recap','leaves','permissions','audit']);
 assert.match(html,/data-delete:leaves" disabled/);
 assert.match(html,/metric-value [^"]*">64</);assert.match(html,/metric-value [^"]*">21</);
 assert.doesNotMatch(html,/Data lainnya|Staff diarsipkan|Akun OTP nonaktif|Kategori OTP diarsipkan|Shift nonaktif|Sesi login kedaluwarsa|Catatan batas login/);
 vm.runInContext("globalThis.confirmed=0;confirmAction=()=>{confirmed++};",ctx);
 await vm.runInContext("purgeDataScope('inactive-accounts')",ctx);
 assert.equal(vm.runInContext('confirmed',ctx),0);
 assert.equal(vm.runInContext("staffName('archived-user')",ctx),'Archived Example');
 assert(!vm.runInContext('staffPage()',ctx).includes('Archived Example'));
 assert(vm.runInContext("allowedNav(['data-management'])",ctx));
 vm.runInContext("state.user=state.staff.find(s=>s.role==='KASIR');state.menuVisibility={'KASIR:data-management':true};",ctx);
 assert(!vm.runInContext("allowedNav(['data-management'])",ctx));
});

test('background menu ignores visibility overrides for ordinary staff and retains newer synced settings',async()=>{
 const ctx=await context();
 vm.runInContext("state=demoSeed();normalizeDemo();page='background';",ctx);
 assert(vm.runInContext("allowedNav(['background'])",ctx));
 const html=vm.runInContext('backgroundPage()',ctx);
 assert.match(html,/image\/jpeg,image\/png,image\/gif,image\/webp,video\/mp4,video\/webm/);
 assert.match(html,/background-opacity/);assert.match(html,/background-brightness/);assert.match(html,/Terapkan sekarang/);assert.match(html,/Terapkan sesuai jadwal/);
 vm.runInContext("document.querySelector=()=>null;applyGlobalBackground=()=>{};acceptBackground({revision:4,mediaId:'version-4',opacity:40,brightness:70}); acceptBackground({revision:3,mediaId:'old',opacity:15,brightness:35});",ctx);
 assert.equal(vm.runInContext('state.background.revision',ctx),4);
 vm.runInContext("state.user=state.staff.find(s=>s.role==='KASIR');state.menuVisibility={'KASIR:background':true};",ctx);
 assert(!vm.runInContext("allowedNav(['background'])",ctx));
 assert(!vm.runInContext("canUseMenu('background','CS LC')",ctx));
 assert(vm.runInContext("canUseMenu('background','CS LINE')",ctx));
 assert(vm.runInContext("canUseMenu('background','KAPTEN KASIR')",ctx));
});

test('recap is view-only and data management provides both detail deletion entrypoints',async()=>{
 const ctx=await context();
 vm.runInContext(`state=demoSeed();normalizeDemo();recap=[{id:'r1',work_date:today(),staff_id:state.user.id,clock_in:new Date().toISOString(),late_minutes:0}];page='recap';`,ctx);
 const recap=vm.runInContext('recapPage()',ctx);
 assert(!recap.includes('delete-recap'));
 assert(recap.includes('Export CSV'));
 vm.runInContext(`page='data-management';dataManagementView={userId:state.user.id,before:today(),data:{scopes:[{id:'requests',total:4,eligible:3},{id:'recap',total:7,eligible:4},{id:'audit',total:3,eligible:2}],inventory:[],archivedStaff:0}};`,ctx);
 const html=vm.runInContext('dataManagementPage()',ctx);
 assert(html.includes('data-requests'));
 assert(html.includes('data-recap'));
 assert(html.includes('Dipertahankan'));
 assert(html.includes('termasuk hari ini'));
});
test('manager OTP shows a specific safe diagnostic instead of indefinite loading',async()=>{
 const ctx=await context();
 vm.runInContext(`state=demoSeed();normalizeDemo();managerUser=state.user.id;managerCodes.set('a1',{blocked:'decrypt-failed',expiresAt:0});`,ctx);
 const html=vm.runInContext("managerOtp('a1')",ctx);
 assert(html.includes('Kunci enkripsi tidak cocok'));
 assert(!html.includes('Memuat kode terbaru'));
});

test('staff shift frames expose every field and action without sideways navigation prompts',async()=>{
 const ctx=await context();vm.runInContext('state=demoSeed();normalizeDemo();',ctx);
 for(const snippet of ['shiftTable(state.shifts[0])','staffRosterTable("Shift Pagi",state.staff.slice(),"sun")']){
  const html=vm.runInContext(snippet,ctx);
  assert(html.includes('fit-roster'));
  assert(!html.includes('geser ke samping')&&!html.includes('geser untuk kolom'));
  assert(html.includes('data-label="Role"')&&html.includes('data-label="Status"'));
 }
 const html=vm.runInContext('staffRosterTable("Shift Malam",state.staff.slice(),"moon")',ctx);
 assert(html.includes('data-label="Username"')&&html.includes('data-label="Aksi"')&&html.includes('edit-staff:')&&html.includes('delete-staff:'));
});

test('seasonal gallery offers six shared themes plus custom media, and draft changes do not publish',async()=>{
 const ctx=await context();
 vm.runInContext("state=demoSeed();normalizeDemo();state.background={revision:3,preset:'custom',mediaId:'file',opacity:65,brightness:85,byteSize:500};page='background';document.querySelector=()=>null;",ctx);
 const html=vm.runInContext('backgroundPage()',ctx);
 assert(html.includes('premium-thumbnail-art'));
 for(const id of ['christmas','new-year','lunar-new-year','eid','independence','classic','custom'])assert(html.includes('data-action="background-theme:'+id+'"'));
 await vm.runInContext("backgroundAction('background-theme','eid')",ctx);
 assert.equal(vm.runInContext('bgDraft.preset',ctx),'eid');
 assert.equal(vm.runInContext('state.background.preset',ctx),'custom');
 assert.equal(vm.runInContext('bgDraft.mediaId',ctx),'file');
 assert.equal(vm.runInContext("presetOf({mediaId:'legacy'})",ctx),'custom');
 assert.equal(vm.runInContext("presetOf({})",ctx),'classic');
 vm.runInContext("const exampleLayer={style:{setProperty(){}},dataset:{},replaceChildren(){this.innerHTML=''}};renderSeasonEffects(exampleLayer,'christmas');",ctx);
 assert.equal(vm.runInContext("exampleLayer.innerHTML.match(/scene-particle/g).length",ctx),18);
 for(const [preset,classes] of Object.entries({christmas:['fest-santa','fest-tree'],'new-year':['fest-firework','firework-rocket'],'lunar-new-year':['fest-lantern','lantern-tassel'],eid:['fest-moon','fest-ketupat'],independence:['fest-flag','flag-cloth'],classic:['fest-crystal']})){
  vm.runInContext('renderSeasonEffects(exampleLayer,'+JSON.stringify(preset)+')',ctx);
  const art=vm.runInContext('exampleLayer.innerHTML',ctx);
  for(const cls of classes)assert(art.includes(cls),cls);
  assert(art.includes('premium-art-'));
  if(preset==='independence')assert(art.includes('premium-flag-segment'));
  assert(art.includes('scene-rail-0')&&art.includes('scene-rail-1'));
 }
 vm.runInContext("renderSeasonEffects(exampleLayer,'custom')",ctx);
 assert.equal(vm.runInContext('exampleLayer.hidden',ctx),true);
});

test('theme schedule controls show WIB and allow preview without global change',async()=>{
 const ctx=await context();
 vm.runInContext("state=demoSeed();normalizeDemo();page='background';state.background={revision:300,preset:'classic',opacity:65,brightness:85,schedules:[{id:'sample-fixture',preset:'eid',opacity:80,brightness:91,activateAt:'2030-03-10T00:30:00.000Z'}]};document.querySelector=()=>null;",ctx);
 const html=vm.runInContext('backgroundPage()',ctx);
 assert(html.includes('Terapkan sekarang')&&html.includes('Terapkan sesuai jadwal')&&html.includes('background-schedule-list'));
 assert(html.includes('Idul Fitri')&&html.includes('07.30')&&html.includes('background-schedule-cancel:sample-fixture'));
 vm.runInContext("bgDraft.preset='christmas';modal=(title,body,submit)=>{globalThis.scheduleModal={title,body,submit}};scheduleBackground()",ctx);
 assert(vm.runInContext("scheduleModal.body.includes('TANGGAL (WIB)')&&scheduleModal.body.includes('JAM (WIB)')",ctx));
 assert.equal(vm.runInContext('state.background.preset',ctx),'classic');
});


test('login and dashboard render without light/dark controls while retaining other header actions',async()=>{
 const ctx=await context();
 vm.runInContext("globalThis.appNode={};document.documentElement={dataset:{theme:'dark'}};document.querySelector=selector=>selector==='#app'?appNode:null;renderPage=()=>{};renderAuth();",ctx);
 const login=vm.runInContext('appNode.innerHTML',ctx);
 assert(login.includes('Masuk dashboard')&&!login.includes('data-action="theme"'));
 vm.runInContext("state=demoSeed();normalizeDemo();page='dashboard';render();",ctx);
 const dashboard=vm.runInContext('appNode.innerHTML',ctx);
 assert(!dashboard.includes('data-action="theme"')&&!dashboard.includes('Ganti tema'));
 assert(dashboard.includes('data-action="control-center"')&&dashboard.includes('data-action="notifications"')&&dashboard.includes('data-action="logout"'));
 assert(dashboard.includes('data-action="theme-music"'));assert(dashboard.indexOf('data-action="notifications"')<dashboard.indexOf('data-action="theme-music"'));assert.match(dashboard,/data-action="theme-music"[^>]*aria-pressed="false"/);
 assert(!login.includes('data-action="theme-music"'));
 vm.runInContext("state.user=state.staff.find(s=>s.id==='s1');state.user.role='CS LC';page='attendance';render();",ctx);
 assert(vm.runInContext('appNode.innerHTML',ctx).includes('data-action="theme-music"'));

});

test('own manager staff row offers a shift-only edit, never a delete or credential fields',async()=>{
 const ctx=await context();
 vm.runInContext(`state=demoSeed();normalizeDemo();page='staff';document.querySelector=()=>({});globalThis.modalData=null;modal=(title,body,submit)=>{modalData={title,body,submit}};globalThis.saved=null;mutate=async(path,method,body)=>{saved={path,method,body}};`,ctx);
 const ownRow=vm.runInContext('staffRosterTable("Shift Pagi",[state.staff[0]],"sun")',ctx);
 assert.match(ownRow,/data-action="edit-staff:s0"/);assert.match(ownRow,/Akun Anda/);assert.doesNotMatch(ownRow,/delete-staff:/);
 vm.runInContext('editStaff("s0")',ctx);
 assert.equal(vm.runInContext('modalData.title',ctx),'Ubah shift saya');
 const modalBody=vm.runInContext('modalData.body',ctx);assert.match(modalBody,/name="shift_id"/);assert.doesNotMatch(modalBody,/name="(?:role|active|password|username|name)"/);
 await vm.runInContext('modalData.submit({shift_id:"malam"})',ctx);
 assert.equal(vm.runInContext('JSON.stringify(saved)',ctx),JSON.stringify({path:'/staff/s0',method:'PUT',body:{shift_id:'malam'}}));
 await assert.rejects(vm.runInContext('modalData.submit({shift_id:"invalid"})',ctx),/Pilih shift aktif/);
 vm.runInContext('state.user=state.staff[1];editStaff("s1")',ctx);assert.equal(vm.runInContext('modalData.title',ctx),'Ubah shift saya');
 vm.runInContext('modalData=null;state.user=state.staff[2];editStaff("s2")',ctx);assert.equal(vm.runInContext('modalData',ctx),null);
});

test('dashboard welcome shows the full staff name and WIB clock only inside its workspace panel',async()=>{
 let now=Date.parse('2026-12-23T23:59:59+07:00');
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const ctx=await context(Clock);
 vm.runInContext(`state=demoSeed();normalizeDemo();page='dashboard';state.user.name='Faisal Sabaryanto';
 globalThis.appNode={};globalThis.clockNode={};globalThis.dateNode={};
 document.documentElement={dataset:{theme:'dark'}};
 document.querySelector=s=>({'#app':appNode,'[data-clock]':clockNode,'[data-workspace-date]':dateNode})[s]||null;
 renderPage=()=>{};render();`,ctx);
 const header=vm.runInContext('appNode.innerHTML',ctx);
 assert.doesNotMatch(header,/data-clock|data-workspace-date|header-clock/);
 const html=vm.runInContext('dashboard()',ctx);
 assert.match(html,/page-head workspace-greeting/);
 assert.match(html,/Selamat datang, <span class="workspace-staff-name">FAISAL SABARYANTO<\/span>/);
 assert.match(html,/data-workspace-date>Rabu, 23 Desember 2026/);
 assert.match(html,/data-clock>23:59:59/);
 assert.doesNotMatch(html,/workspace-clock-zone/);
 assert.match(html,/aria-label="Tanggal dan jam WIB"/);
 assert(html.indexOf('workspace-clock')<html.indexOf('class="metrics"'));
 now+=1000;
 vm.runInContext('updateWorkspaceClock()',ctx);
 assert.equal(vm.runInContext('clockNode.textContent',ctx),'00:00:00');
 assert.equal(vm.runInContext('dateNode.textContent',ctx),'Kamis, 24 Desember 2026');
 vm.runInContext("state.user.name='A & B';",ctx);
 assert.match(vm.runInContext('workspaceGreeting()',ctx),/A &amp; B/);
});

test('toast expires after four seconds, restarts for a new notification and clears on resume',async()=>{
 let now=Date.parse('2026-12-23T04:53:00+07:00');
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const ctx=await context(Clock);
 vm.runInContext(`
  globalThis.node={textContent:'',classList:new Set()};
  node.classList.remove=node.classList.delete.bind(node.classList);
  document.querySelector=s=>s==='#toast'?node:null;
  globalThis.timers=new Map();globalThis.nextTimer=0;
  globalThis.setTimeout=(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,ms});return id;};
  globalThis.clearTimeout=id=>timers.delete(id);
  toast('Perubahan berhasil disimpan.');
 `,ctx);
 assert.equal(vm.runInContext('node.classList.has("show")',ctx),true);
 assert.equal(vm.runInContext('timers.get(toastTimer).ms',ctx),4000);
 now+=3999;vm.runInContext('expireToast()',ctx);
 assert.equal(vm.runInContext('node.classList.has("show")',ctx),true);
 assert.equal(vm.runInContext('timers.get(toastTimer).ms',ctx),1);
 now++;vm.runInContext('timers.get(toastTimer).fn()',ctx);
 assert.equal(vm.runInContext('node.classList.has("show")',ctx),false);
 assert.equal(vm.runInContext('node.textContent',ctx),'');
 assert.equal(vm.runInContext('timers.size',ctx),0);
 vm.runInContext('toast("Pesan pertama");globalThis.oldCallback=timers.get(toastTimer).fn;',ctx);
 now+=3000;vm.runInContext('toast("Pesan terbaru")',ctx);
 now+=1000;vm.runInContext('oldCallback()',ctx);
 assert.equal(vm.runInContext('node.textContent',ctx),'Pesan terbaru');
 assert.equal(vm.runInContext('timers.get(toastTimer).ms',ctx),3000);
 now+=60000;vm.runInContext('expireToast()',ctx);
 assert.equal(vm.runInContext('node.classList.has("show")',ctx),false);
 assert.equal(vm.runInContext('node.textContent',ctx),'');
 assert.equal(vm.runInContext('timers.size',ctx),0);
});

test('Clock In uses the saved server row immediately, despite clock skew and an older poll response',async()=>{
 const now=Date.parse('2026-12-23T07:44:58+07:00');
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const ctx=await context(Clock);
 vm.runInContext(`
 state=demoSeed();normalizeDemo();state.user=state.staff[2];state.attendance=[];state.requests=[];page='attendance';demo=false;
 globalThis.savedRow={id:'stored-clock-in',staff_id:state.user.id,shift_id:'pagi',work_date:'2026-12-23',clock_in:'2026-12-23T07:45:00+07:00',clock_out:null,late_minutes:0};
 globalThis.calls=[];globalThis.html='';globalThis.messages=[];globalThis.resolvePoll=null;
 document.querySelector=()=>null;document.activeElement={};
 renderPage=()=>{html=attendancePage()};toast=t=>messages.push(t);
 api=async(path,method,body)=>{calls.push(path);
  if(path.startsWith('/requests/sync'))return new Promise(resolve=>{resolvePoll=resolve;});
  if(path==='/attendance'&&method==='POST')return {ok:true,attendance:savedRow,serverTime:Date.parse(savedRow.clock_in)};
  throw Error('Unexpected full refresh');
 };
 globalThis.pendingPoll=refreshRequests();
 `,ctx);
 await vm.runInContext('directClockIn()',ctx);
 assert.equal(vm.runInContext('state.attendance[0].id',ctx),'stored-clock-in');
 assert.match(vm.runInContext('html',ctx),/Clock In 07:45:00 WIB/);
 assert.match(vm.runInContext('html',ctx),/data-action="clock-in" disabled[^>]*>/);
 assert.match(vm.runInContext('html',ctx),/Sudah Clock In/);
 assert.match(vm.runInContext('html',ctx),/ON TIME/);
 assert.equal(vm.runInContext('calls.join(",")',ctx),'/requests/sync,/attendance');
 vm.runInContext("resolvePoll({version:'old',attendance:[],requests:[],hiddenRequestLocks:[],autoApprove:false});",ctx);
 await vm.runInContext('pendingPoll',ctx);
 assert.equal(vm.runInContext('state.attendance.length',ctx),1);
 await vm.runInContext('directClockIn()',ctx);
 assert.equal(vm.runInContext('calls.length',ctx),2);
 vm.runInContext("state.attendance=[];api=async()=>{throw Error('Database menolak Clock In')};",ctx);
 await assert.rejects(vm.runInContext('directClockIn()',ctx),/Database menolak Clock In/);
 assert.equal(vm.runInContext('state.attendance.length',ctx),0);
 assert.match(vm.runInContext('html',ctx),/Clock In sekarang/);
 assert.equal(vm.runInContext('clockInBusy',ctx),false);
});

test('existing request sync updates another staff Clock In on the manager dashboard without full refresh',async()=>{
 const now=Date.parse('2026-12-23T07:45:00+07:00');
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const ctx=await context(Clock);
 vm.runInContext(`
 state=demoSeed();normalizeDemo();demo=false;page='dashboard';state.attendance=[];state.requests=[];
 globalThis.draws=0;globalThis.markup='';globalThis.calls=[];
 document.querySelector=()=>null;document.activeElement={};
 renderPage=()=>{draws++;markup=page==='dashboard'?dashboard():attendancePage()};
 globalThis.newRow={id:'remote-clock-in',staff_id:'s2',shift_id:'pagi',work_date:'2026-12-23',clock_in:'2026-12-23T07:44:59+07:00',clock_out:null,late_minutes:0};
 api=async(path)=>{calls.push(path);return {version:'updated',attendance:[newRow],requests:[],hiddenRequestLocks:[],autoApprove:false,serverTime:Date.now()}};
 `,ctx);
 await vm.runInContext('refreshRequests()',ctx);
 assert.match(vm.runInContext('markup',ctx),/1 \/ 10 hadir/);
 assert.match(vm.runInContext('markup',ctx),/07:44:59/);
 assert.match(vm.runInContext('markup',ctx),/ON TIME/);
 assert.equal(vm.runInContext('draws',ctx),1);
 assert.equal(vm.runInContext('calls.join(",")',ctx),'/requests/sync');
 vm.runInContext("api=async()=>({version:'updated',unchanged:true,serverTime:Date.now()})",ctx);
 await vm.runInContext('refreshRequests()',ctx);
 assert.equal(vm.runInContext('draws',ctx),1);
 vm.runInContext("state.user=state.staff[2];state.attendance=[];page='attendance';api=async()=>({version:'updated',attendance:[newRow],requests:[],hiddenRequestLocks:[],autoApprove:false,serverTime:Date.now()});",ctx);
 assert.equal(vm.runInContext('requestPollDelay()',ctx),15000);
 await vm.runInContext('refreshRequests()',ctx);
 assert.match(vm.runInContext('markup',ctx),/Sudah Clock In/);
 assert.equal(vm.runInContext('requestPollDelay()',ctx),Infinity);
});

test('login and registration share current public appearance without replacing fields during sync',async()=>{
 const ctx=await context();
 vm.runInContext(`
  globalThis.nodes={};
  for(const id of ['#app','#auth-form','#dashboard-background','#seasonal-background','#auth-stage-effects','#auth-mini-scene'])
   nodes[id]={dataset:{},style:{setProperty(){}},replaceChildren(){},hidden:true};
  document.documentElement={dataset:{theme:'dark'},toggleAttribute(){}};
  document.querySelector=s=>nodes[s]||null;configured=true;
  globalThis.calls=0;api=async path=>{calls++;if(path!=='/auth-theme')throw Error(path);return {theme:{preset:'christmas',opacity:80,brightness:93,mediaId:'private'}}};
  renderAuth();
 `,ctx);
 await vm.runInContext('Promise.resolve()',ctx);
 assert.equal(vm.runInContext('document.documentElement.dataset.seasonalTheme',ctx),'christmas');
 assert(vm.runInContext("nodes['#auth-stage-effects'].innerHTML.includes('premium-art-santa')",ctx));
 assert(vm.runInContext("nodes['#auth-mini-scene'].innerHTML.includes('premium-art-tree')",ctx));
 assert(vm.runInContext("nodes['#dashboard-background'].hidden&&nodes['#seasonal-background'].hidden",ctx));
 assert.equal(vm.runInContext('Object.keys(authTheme).sort().join(",")',ctx),'brightness,opacity,preset');
 vm.runInContext("authMode='register';renderAuth();",ctx);
 assert(vm.runInContext("nodes['#app'].innerHTML.includes('Buat akun staff')",ctx));
 assert.equal(vm.runInContext('calls',ctx),1);
 vm.runInContext("globalThis.formHtml=nodes['#app'].innerHTML;api=async()=>({theme:{preset:'eid',opacity:70,brightness:90}});",ctx);
 await vm.runInContext('syncAuthTheme(true)',ctx);
 assert.equal(vm.runInContext('document.documentElement.dataset.seasonalTheme',ctx),'eid');
 assert(vm.runInContext("nodes['#app'].innerHTML===formHtml",ctx));
 assert(vm.runInContext("nodes['#auth-stage-effects'].innerHTML.includes('premium-art-ketupat')",ctx));
 vm.runInContext("api=async()=>({theme:{preset:'custom',mediaId:'private-file',opacity:50,brightness:80}})",ctx);
 await vm.runInContext('syncAuthTheme(true)',ctx);
 assert.equal(vm.runInContext('authTheme.preset',ctx),'classic');
 assert(vm.runInContext("nodes['#dashboard-background'].hidden",ctx));
 vm.runInContext("api=async()=>{throw Error('offline')}",ctx);
 await vm.runInContext('syncAuthTheme(true)',ctx);
 assert.equal(vm.runInContext('document.documentElement.dataset.seasonalTheme',ctx),'classic');
});

test('fresh unauthenticated boot waits for authoritative appearance before first login paint',async()=>{
 const ctx=await context();
 vm.runInContext(`
  globalThis.navigator={onLine:true};
  globalThis.saved={};
  globalThis.localStorage={getItem:k=>saved[k]||null,setItem:(k,v)=>saved[k]=v,removeItem:k=>delete saved[k]};
  globalThis.sessionStorage={removeItem(){}};
  document.querySelector=()=>null;
  globalThis.paints=[];renderAuth=()=>paints.push(authTheme.preset);
  refresh=async()=>{throw Object.assign(new Error('login'),{status:401})};
  api=async path=>path==='/health'?{configured:true}:await new Promise(resolve=>{globalThis.deliverTheme=resolve});
  globalThis.bootDone=boot();
 `,ctx);
 for(let i=0;i<5;i++)await vm.runInContext('Promise.resolve()',ctx);
 assert.equal(vm.runInContext('paints.length',ctx),0);
 vm.runInContext("deliverTheme({theme:{preset:'christmas',opacity:80,brightness:85,mediaId:'private'}})",ctx);
 await vm.runInContext('bootDone',ctx);
 assert.equal(vm.runInContext('paints.join(",")',ctx),'christmas');
 assert.equal(vm.runInContext('restoredAppearance().preset',ctx),'christmas');
 assert.equal(vm.runInContext("Object.keys(JSON.parse(saved[appearanceCacheKey])).sort().join(',')",ctx),'brightness,opacity,preset');
});

test('icon geometry matches centered drawn bounds without resizing the clock',async()=>{
 const ctx=await context();
 for(const [name,viewBox] of [['clock','0 0 24 24'],['users','0 1 24 24'],['check','0 -1 24 24'],['key','0.5 0.5 24 24'],['sun','0 0 24 24'],['moon','0 0 24 24'],['bell','0 -1 24 24']]){
  assert(vm.runInContext(`icon(${JSON.stringify(name)})`,ctx).includes('viewBox="'+viewBox+'"'));
 }
});

test('attendance page displays live WIB date and time centered above the full staff name',async()=>{
 let now=Date.parse('2026-12-23T23:59:59+07:00');
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const ctx=await context(Clock);
 vm.runInContext(`state=demoSeed();normalizeDemo();page='attendance';state.user.name='FAISAL SABARYANTO';
 globalThis.clockNode={};globalThis.dateNode={};
 document.querySelector=s=>({'[data-clock]':clockNode,'[data-workspace-date]':dateNode})[s]||null;`,ctx);
 const html=vm.runInContext('attendancePage()',ctx);
 assert.match(html,/data-workspace-date>Rabu, 23 Desember 2026/);
 assert.match(html,/data-clock>23:59:59/);
 assert.doesNotMatch(html,/workspace-clock-zone/);
 assert.match(html,/aria-label="Tanggal dan jam WIB"/);
 assert(html.indexOf('attendance-current-clock')<html.indexOf('attendance-staff-name'));
 assert.match(html,/attendance-staff-name">FAISAL SABARYANTO/);
 assert.equal((html.match(/data-clock>/g)||[]).length,1);
 now+=1000;
 vm.runInContext('updateWorkspaceClock()',ctx);
 assert.equal(vm.runInContext('clockNode.textContent',ctx),'00:00:00');
 assert.equal(vm.runInContext('dateNode.textContent',ctx),'Kamis, 24 Desember 2026');
});

test('IZIN is available for every role, Kelola Izin is manager-only, and timer UI shows stored countdown',async()=>{
 const ctx=await context();
 vm.runInContext(`state=demoSeed();normalizeDemo();state.user.role='KASIR';page='permission';permissionKey=currentPermissionKey();permissionData={rules:[{role:'KASIR',max_concurrent:2,max_minutes:15,max_daily:4,occupied:1}],types:[{id:'t',name:'Merokok',active:true}],active:[],history:[],daily:{used:3,date:'2026-12-23'}};permissionSelection='t';`,ctx);
 let html=vm.runInContext('permissionPage()',ctx);
 assert.match(html,/MULAI IZIN/);assert.match(html,/Merokok/);assert.match(html,/Sisa 1 kali izin/);assert.doesNotMatch(html,/data-action="permission-start" disabled/);
 vm.runInContext('permissionData.daily.used=4',ctx);
 assert.match(vm.runInContext('permissionPage()',ctx),/Jatah izin harian habis/);
 assert.match(vm.runInContext('permissionPage()',ctx),/data-action="permission-start" disabled/);
 vm.runInContext('permissionData.daily.used=3',ctx);
 assert.equal(vm.runInContext("allowedNav(['permission-management'])",ctx),false);
 vm.runInContext("permissionData.rules[0].occupied=2",ctx);
 assert.match(vm.runInContext('permissionPage()',ctx),/data-action="permission-start" disabled/);
 vm.runInContext(`permissionData.active=[{id:'p',staff_id:state.user.id,type_name:'Merokok',max_minutes:10,started_at:new Date(Date.now()-660000).toISOString()}];`,ctx);
 html=vm.runInContext('permissionPage()',ctx);
 assert.match(html,/MASUK \/ KEMBALI/);assert.match(html,/Melebihi batas/);assert.match(html,/permission-timer-large red/);
 assert.doesNotMatch(html,/MULAI IZIN/);
 for(const role of ['CS LINE','KAPTEN KASIR','CS LC','KASIR']){
  ctx.role=role;
  vm.runInContext("state.user.role=role",ctx);
  assert.equal(vm.runInContext("allowedNav(['permission'])",ctx),true);
  assert.equal(vm.runInContext("allowedNav(['permission-management'])",ctx),['CS LINE','KAPTEN KASIR'].includes(role));
 }
});

test('shared active permission list and buttons appear on IZIN; management uses cards',async()=>{
 const ctx=await context();
 vm.runInContext("state=demoSeed();normalizeDemo();state.user.role='KASIR';page='permission';permissionKey=currentPermissionKey();permissionData={rules:[{role:'KASIR',max_concurrent:2,max_minutes:15,max_daily:4,occupied:1}],types:[{id:'t',name:'Merokok',active:true}],active:[{id:'other',staff_id:'someone-else',staff_name:'Staff Lain',role:'CS LC',type_name:'Toilet',max_minutes:15,started_at:new Date(Date.now()-120000).toISOString()}],history:[],daily:{used:0}};permissionSelection='t';",ctx);
 let html=vm.runInContext('permissionPage()',ctx);
 assert.match(html,/Staff sedang izin/);assert.match(html,/Staff Lain/);assert.match(html,/Sudah izin/);assert.match(html,/data-permission-elapsed="other">00:02:00/);
 assert.match(html,/data-action="permission-select:t" aria-pressed="true"/);assert.doesNotMatch(html,/<select id="permission-type"/);
 assert.doesNotMatch(html,/permission-manager-end/);
 vm.runInContext("state.user.role='CS LINE';page='permission-management';permissionKey=currentPermissionKey();",ctx);
 html=vm.runInContext('permissionManagementPage()',ctx);
 assert.match(html,/permission-type-card/);assert.doesNotMatch(html,/<table|Staff sedang izin|Riwayat izin staff/);
});

test('Control Center includes every menu with functional role visibility and safe permission return',async()=>{
 const ctx=await context();
 vm.runInContext("state=demoSeed();normalizeDemo();state.user.role='CS LINE';state.menuVisibility={};modal=(title,body)=>{globalThis.centerHtml=body;};document.querySelector=()=>({classList:{add(){}}});controlCenter();",ctx);
 const html=vm.runInContext('centerHtml',ctx);
 for(const id of ['permission','permission-management','background']){
  assert.equal([...html.matchAll(new RegExp('data-menu="'+id+'"','g'))].length,4);
 }
 assert.match(html,/data-menu="permission-management" data-role="KASIR"[^>]*disabled>OFF/);
 assert.match(html,/data-role="CS LINE" data-menu="permission-management">ON/);
 assert.match(html,/data-role="KASIR" data-menu="permission">ON/);
 vm.runInContext("state.menuVisibility={'CS LINE:permission':false,'CS LINE:permission-management':false,'CS LINE:background':false};",ctx);
 for(const id of ['permission','permission-management','background'])assert.equal(vm.runInContext("allowedNav(['"+id+"'])",ctx),false);
 vm.runInContext("state.ownPermissionActive=true",ctx);
 assert.equal(vm.runInContext("allowedNav(['permission'])",ctx),true);
 vm.runInContext("state.ownPermissionActive=false;state.isMasterAdmin=true",ctx);
 for(const id of ['permission','permission-management','background'])assert.equal(vm.runInContext("allowedNav(['"+id+"'])",ctx),true);
 vm.runInContext("state.isMasterAdmin=false;state.user.role='KASIR';state.menuVisibility={'KASIR:permission':false,'KASIR:permission-management':true,'KASIR:background':true};",ctx);
 assert.equal(vm.runInContext("allowedNav(['permission-management'])||allowedNav(['background'])||allowedNav(['permission'])",ctx),false);
});
