import {test,before,after,beforeEach,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {totp,passwordHash,passwordCheck,encrypt,decrypt,b64,sha,shiftWindow} from '../server/security.js';
import worker,{api} from '../server/worker.js';
import {returningTomorrow,validLeaveDates,isOnLeave,leaveStatus,rosterStats} from '../public/leave-rules.js';
let db,sql,ownerCookie,owner,memberCookie,member,account,requestId;
const env={SETUP_TOKEN:'test-token-only',OTP_ENCRYPTION_KEY:b64(new Uint8Array(32).fill(3))};
const call=async(path,method='GET',body,cookie=ownerCookie)=>{const req=new Request('https://dashboard.test/api'+path,{method,headers:{Origin:'https://dashboard.test',...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined});return api(req,env,sql);};
before(async()=>{db=new PGlite();await db.exec(await readFile(new URL('../schema.sql',import.meta.url),'utf8'));sql={query(q,params=[]){return {q,params,then(resolve,reject){return db.query(q,params).then(r=>r.rows).then(resolve,reject)}}},transaction(queries){return db.transaction(async tx=>{const results=[];for(const {q,params} of queries)results.push((await tx.query(q,params)).rows);return results;});}};});
after(async()=>db.close());
const realNow=Date.now;beforeEach(()=>{const safeTime=Math.floor(realNow()/30000)*30000+2000;Date.now=()=>safeTime;});afterEach(()=>{Date.now=realNow;});
test('RFC 6238 SHA1 reference codes',async()=>{const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';for(const [time,code]of [[59000,'94287082'],[1111111109000,'07081804'],[20000000000000,'65353130']])assert.equal(await totp(secret,{time,digits:8}),code);});
test('password hashing and encrypted secrets',async()=>{const hash=await passwordHash('a-test-password-123');assert.equal(await passwordCheck('a-test-password-123',hash),true);assert.equal(await passwordCheck('wrong',hash),false);const cipher=await encrypt('secret-value',env.OTP_ENCRYPTION_KEY);assert(!cipher.includes('secret-value'));assert.equal(await decrypt(cipher,env.OTP_ENCRYPTION_KEY),'secret-value');});
test('overnight shift attributes 03:00 WIB to previous date',()=>{const s={start_time:'19:45',end_time:'07:45',tolerance:15};assert.equal(shiftWindow(s,new Date('2026-11-16T03:00:00+07:00')).date,'2026-11-15');assert.equal(shiftWindow(s,new Date('2026-11-16T19:55:00+07:00')).late,10);});
test('unconfigured health is explicit',async()=>{const r=await worker.fetch(new Request('https://dashboard.test/api/health'),{});assert.equal((await r.json()).configured,false);});
test('setup creates one owner and is single-use',async()=>{const b={token:env.SETUP_TOKEN,name:'Test Owner',username:'owner',password:'owner-test-password'};assert.equal((await call('/setup','POST',b)).status,200);await assert.rejects(call('/setup','POST',b),/sudah selesai/);assert.equal((await db.query('SELECT * FROM staff')).rows.length,1);});
test('login, httpOnly cookie and no hash in state',async()=>{const r=await call('/login','POST',{username:'owner',password:'owner-test-password'});ownerCookie=r.headers.get('Set-Cookie').split(';')[0];assert.match(r.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Strict/);const s=await(await call('/state')).json();owner=s.user;assert.equal(s.staff.length,1);assert(!JSON.stringify(s).includes('password_hash'));await assert.rejects(call('/login','POST',{username:'owner',password:'wrong'}),/salah/);});

test('public name check permits only an unregistered whitelist match without claiming it',async()=>{
 await call('/whitelist','POST',{name:'Check Name Only',role:'CS LC'});
 const check=async name=>(await(await call('/register/check-name','POST',{name},'')).json());
 assert.equal((await check('Unknown Staff')).eligible,false);
 await assert.rejects(call('/register/check-name','POST',{name:''},''),/Lengkapi/);
 const eligible=await check('  check name only  ');assert.equal(eligible.eligible,true);assert.deepEqual(Object.keys(eligible).sort(),['eligible','message']);
 assert.equal((await db.query("SELECT registered FROM whitelist WHERE name='Check Name Only'")).rows[0].registered,false);
 await assert.rejects(call('/register','POST',{name:'Unknown Staff',username:'unknown-user',password:'1'},''),/whitelist/);
 await call('/register','POST',{name:'Check Name Only',username:'check-only',password:'1'},'');
 assert.equal((await check('Check Name Only')).eligible,false);
 await call('/whitelist','POST',{name:'Removed Before Save',role:'CS LC'});
 assert.equal((await check('Removed Before Save')).eligible,true);
 await db.query("DELETE FROM whitelist WHERE name='Removed Before Save'");
 await assert.rejects(call('/register','POST',{name:'Removed Before Save',username:'removed-user',password:'1'},''),/whitelist/);
});

test('whitelist registration is atomic and role protected',async()=>{const shift=(await db.query('SELECT id FROM shifts LIMIT 1')).rows[0].id;await call('/whitelist','POST',{name:'Test Member',role:'KASIR'});await call('/register','POST',{name:'Test Member',username:'member',password:'member-test-password'},'');await assert.rejects(call('/register','POST',{name:'Test Member',username:'member2',password:'member-test-password'},''),/whitelist/);const r=await call('/login','POST',{username:'member',password:'member-test-password'},'');memberCookie=r.headers.get('Set-Cookie').split(';')[0];member=(await(await call('/state','GET',null,memberCookie)).json()).user;await call('/staff/'+member.id,'PUT',{role:'KASIR',shift_id:shift,active:true});member.shift_id=shift;const assignedLogin=await call('/login','POST',{username:'member',password:'member-test-password'},'');memberCookie=assignedLogin.headers.get('Set-Cookie').split(';')[0];await assert.rejects(call('/categories','POST',{name:'Illegal'},memberCookie),/Akses khusus/);});
test('managers register whitelist accounts using only credentials, with atomic claim and role enforcement',async()=>{
 await call('/whitelist','POST',{name:'Managed Kasir',role:'KASIR'});
 const row=(await db.query("SELECT * FROM whitelist WHERE name='Managed Kasir'")).rows[0];
 const body={username:'managed-kasir',password:'1'};
 await assert.rejects(call('/whitelist/'+row.id+'/register','POST',body,memberCookie),/Akses khusus/);
 await assert.rejects(call('/whitelist/'+row.id+'/register','POST',body,''),/login/);
 await assert.rejects(call('/whitelist/'+row.id+'/register','POST',{...body,role:'CS LINE'}),/hanya menerima/);
 await assert.rejects(call('/whitelist/'+row.id+'/register','POST',{...body,password:''}),/1–128/);
 await assert.rejects(call('/whitelist/'+row.id+'/register','POST',{...body,username:'member'}));
 assert.equal((await db.query('SELECT registered FROM whitelist WHERE id=$1',[row.id])).rows[0].registered,false);
 assert.deepEqual(await(await call('/whitelist/'+row.id+'/register','POST',body)).json(),{ok:true});
 const created=(await db.query("SELECT * FROM staff WHERE username='managed-kasir'")).rows[0];
 const shortLogin=await call('/login','POST',{username:body.username,password:'1'},'');assert.equal(shortLogin.status,200);
 assert.equal(created.name,'Managed Kasir');assert.equal(created.role,'KASIR');assert.equal(created.shift_id,null);assert(await passwordCheck(body.password,created.password_hash));
 assert.equal((await db.query('SELECT registered FROM whitelist WHERE id=$1',[row.id])).rows[0].registered,true);
 await assert.rejects(call('/whitelist/'+row.id+'/register','POST',{...body,username:'duplicate'}),/sudah terdaftar/);
 await call('/whitelist','POST',{name:'Manager CS Line',role:'CS LINE'});
 const line=(await db.query("SELECT id FROM whitelist WHERE name='Manager CS Line'")).rows[0];
 await call('/whitelist/'+line.id+'/register','POST',{username:'managed-line',password:body.password});
 const login=await call('/login','POST',{username:'managed-line',password:body.password},'');const lineCookie=login.headers.get('Set-Cookie').split(';')[0];
 await call('/whitelist','POST',{name:'Managed LC',role:'CS LC'});
 const lc=(await db.query("SELECT id FROM whitelist WHERE name='Managed LC'")).rows[0];
 await call('/whitelist/'+lc.id+'/register','POST',{username:'managed-lc',password:body.password},lineCookie);
 assert.equal((await db.query("SELECT role FROM staff WHERE username='managed-lc'")).rows[0].role,'CS LC');
});
test('OTP stored encrypted; request needs attendance; manager approval enables only requester',async()=>{await call('/categories','POST',{name:'Test'});const category=(await db.query('SELECT id FROM categories LIMIT 1')).rows[0].id;await call('/accounts','POST',{label:'Test Account',secret:'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',category_id:category,owner_id:member.id});account=(await db.query('SELECT * FROM otp_accounts')).rows[0];assert(!account.secret_encrypted.includes('GEZDGNBV'));await assert.rejects(call('/requests','POST',{account_id:account.id},memberCookie),/Clock In/);await db.query('INSERT INTO attendance(id,staff_id,shift_id,work_date) VALUES($1,$2,$3,current_date)',[crypto.randomUUID(),member.id,member.shift_id]);await call('/requests','POST',{account_id:account.id},memberCookie);requestId=(await db.query('SELECT id FROM otp_requests')).rows[0].id;await assert.rejects(call('/requests/'+requestId+'/code','GET',null,memberCookie),/belum diizinkan/);await call('/requests/'+requestId+'/decision','POST',{status:'approved'});const code=await(await call('/requests/'+requestId+'/code','GET',null,memberCookie)).json();assert.match(code.code,/^\d{6}$/);await assert.rejects(call('/requests/'+requestId+'/code'),/belum diizinkan/);});
test('deactivated accounts never return valid OTP',async()=>{await call('/accounts/'+account.id,'DELETE',{});await assert.rejects(call('/requests/'+requestId+'/code','GET',null,memberCookie),/belum diizinkan/);});
test('category deletion is manager-only, blocks active accounts and preserves historical records',async()=>{
 await call('/categories','POST',{name:'Delete category test',visibility:'owner'});
 const category=(await db.query("SELECT id FROM categories WHERE name='Delete category test'")).rows[0];
 await assert.rejects(call('/categories/'+category.id,'DELETE',{},memberCookie),/Akses/);
 await call('/accounts','POST',{label:'Preserved history',owner_id:member.id,category_id:category.id,secret:'JBSWY3DPEHPK3PXP'});
 const a=(await db.query('SELECT id FROM otp_accounts WHERE category_id=$1',[category.id])).rows[0];
 await assert.rejects(call('/categories/'+category.id,'DELETE',{}),/masih berisi/);
 await call('/accounts/'+a.id,'DELETE',{});await call('/categories/'+category.id,'DELETE',{});
 assert(!(await(await call('/state')).json()).categories.some(c=>c.id===category.id));
 assert.equal((await db.query('SELECT id FROM otp_accounts WHERE id=$1',[a.id])).rows.length,1);
 await assert.rejects(call('/accounts','POST',{label:'Blocked',owner_id:member.id,category_id:category.id,secret:'JBSWY3DPEHPK3PXP'}),/Kategori tidak tersedia/);
 await call('/categories','POST',{name:'Delete category test',visibility:'managers'});
 assert((await(await call('/state')).json()).categories.some(c=>c.id===category.id&&c.visibility==='managers'));
});


test('cross-origin mutation and unauthenticated state blocked',async()=>{await assert.rejects(api(new Request('https://dashboard.test/api/categories',{method:'POST',headers:{Origin:'https://evil.test','Content-Type':'application/json'},body:'{}'}),env,sql),/Origin/);await assert.rejects(call('/state','GET',null,''),/login/);});
test('leave dates and inclusive boundaries automatically restore roster after end',()=>{
 assert(validLeaveDates('2026-11-16','2026-11-16'));assert(!validLeaveDates('2026-11-18','2026-11-16'));assert(!validLeaveDates('2026-02-30','2026-03-02'));
 const staff=[{id:'a',active:true,shift_id:'pagi'},{id:'b',active:true,shift_id:'malam'}],leaves=[{staff_id:'a',start_date:'2026-11-16',end_date:'2026-11-18'}];
 assert(!isOnLeave(leaves,'a','2026-11-15'));assert(isOnLeave(leaves,'a','2026-11-16'));assert(isOnLeave(leaves,'a','2026-11-18'));assert(!isOnLeave(leaves,'a','2026-11-19'));
 assert.equal(leaveStatus(leaves[0],'2026-11-15'),'upcoming');assert.equal(leaveStatus(leaves[0],'2026-11-19'),'ended');
 const attendance=[{staff_id:'a',work_date:'2026-11-16'}];
 assert.deepEqual(rosterStats(staff,attendance,leaves,'2026-11-16'),{total:2,onLeave:1,scheduled:1,present:0,absent:1,percentage:0});
 assert.equal(rosterStats(staff,[] ,leaves,'2026-11-19').scheduled,2);assert.equal(staff[0].shift_id,'pagi');
 assert(!isOnLeave([{...leaves[0],cancelled_at:'2026-11-16'}],'a','2026-11-16'));
});

test('repeated Clock In for the same shift work date is idempotent even outside clock-in hours',async()=>{
 const shift=(await db.query('SELECT * FROM shifts WHERE id=$1',[member.shift_id])).rows[0],date=shiftWindow(shift,new Date()).date;
 await db.query('INSERT INTO attendance(id,staff_id,shift_id,work_date) VALUES($1,$2,$3,$4) ON CONFLICT(staff_id,work_date) DO NOTHING',[crypto.randomUUID(),member.id,shift.id,date]);
 const before=(await db.query('SELECT * FROM attendance WHERE staff_id=$1 AND work_date=$2',[member.id,date])).rows[0];
 const result=await(await call('/attendance','POST',{action:'in'},memberCookie)).json();
 assert.equal(result.alreadyClockedIn,true);
 assert.equal(result.attendance.id,before.id);assert.equal(new Date(result.attendance.clock_in).getTime(),new Date(before.clock_in).getTime());
 const after=(await db.query('SELECT * FROM attendance WHERE staff_id=$1 AND work_date=$2',[member.id,date])).rows;
 assert.equal(after.length,1);assert.equal(after[0].id,before.id);assert.equal(String(after[0].clock_in),String(before.clock_in));
});

test('leave CRUD validates ranges, enforces roles, clears shift, retains history, and blocks leave Clock In',async()=>{
 const day=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'}),future=new Date(Date.now()+5*86400000).toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'});
 await assert.rejects(call('/leaves','POST',{staff_id:member.id,start_date:day,end_date:day},memberCookie),/Akses/);
 await assert.rejects(call('/leaves','POST',{staff_id:member.id,start_date:'2026-02-30',end_date:'2026-03-01'}),/valid/);
 await assert.rejects(call('/leaves','POST',{staff_id:member.id,start_date:future,end_date:day}),/valid/);
 const before=(await db.query('SELECT shift_id FROM staff WHERE id=$1',[member.id])).rows[0].shift_id,history=(await db.query('SELECT id FROM attendance WHERE staff_id=$1',[member.id])).rows.length;
 await call('/leaves','POST',{staff_id:member.id,start_date:day,end_date:day});
 const [leave]=(await db.query('SELECT * FROM staff_leaves WHERE staff_id=$1',[member.id])).rows;
 await assert.rejects(call('/leaves','POST',{staff_id:member.id,start_date:day,end_date:future}),/bertabrakan/);
 assert((await(await call('/state')).json()).leaves.some(l=>l.id===leave.id));
 await assert.rejects(call('/attendance','POST',{action:'in'},memberCookie),/sedang cuti/);
 await assert.rejects(call('/attendance','POST',{action:'out'},memberCookie),/shift aktif/);
 await call('/leaves','POST',{staff_id:member.id,start_date:future,end_date:future});
 await assert.rejects(call('/leaves/'+leave.id,'PUT',{start_date:day,end_date:future}),/bertabrakan/);
 await call('/leaves/'+leave.id,'PUT',{start_date:day,end_date:day});
 assert.equal((await db.query('SELECT shift_id FROM staff WHERE id=$1',[member.id])).rows[0].shift_id,null);
 assert.equal((await db.query('SELECT id FROM attendance WHERE staff_id=$1',[member.id])).rows.length,history);
 await call('/leaves/'+leave.id+'/cancel','POST',{});
 assert(!(await(await call('/state')).json()).leaves.some(l=>l.id===leave.id));
 assert((await db.query('SELECT cancelled_at FROM staff_leaves WHERE id=$1',[leave.id])).rows[0].cancelled_at);
 assert.equal((await db.query('SELECT shift_id FROM staff WHERE id=$1',[member.id])).rows[0].shift_id,null);
 // Expired/cancelled leave never restores the old shift; an explicit manager assignment does.
 await db.query('UPDATE staff SET shift_id=$1 WHERE id=$2',[before,member.id]);
 await call('/state');
 assert.equal((await db.query('SELECT shift_id FROM staff WHERE id=$1',[member.id])).rows[0].shift_id,before);
});
test('scheduled leave releases shift once even after missed dates and requires explicit reassignment',async()=>{
 const target=(await db.query("SELECT id FROM staff WHERE username='managed-lc'")).rows[0].id,shift=(await db.query('SELECT id FROM shifts LIMIT 1')).rows[0].id;
 await db.query('UPDATE staff SET shift_id=$1 WHERE id=$2',[shift,target]);
 const future=new Date(Date.now()+10*86400000).toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'});
 await call('/leaves','POST',{staff_id:target,start_date:future,end_date:future});
 const leave=(await db.query('SELECT id FROM staff_leaves WHERE staff_id=$1',[target])).rows[0].id;
 await call('/state');assert.equal((await db.query('SELECT shift_id FROM staff WHERE id=$1',[target])).rows[0].shift_id,shift);
 await db.query("UPDATE staff_leaves SET start_date=current_date-3,end_date=current_date-1 WHERE id=$1",[leave]);
 await call('/state');assert.equal((await db.query('SELECT shift_id FROM staff WHERE id=$1',[target])).rows[0].shift_id,null);
 await call('/state');assert.equal((await db.query('SELECT shift_id FROM staff WHERE id=$1',[target])).rows[0].shift_id,null);
 await call('/staff/'+target,'PUT',{role:'CS LC',shift_id:shift,active:true});
 await call('/state');assert.equal((await db.query('SELECT shift_id FROM staff WHERE id=$1',[target])).rows[0].shift_id,shift);
 await db.query("UPDATE staff_leaves SET start_date=(now() AT TIME ZONE 'Asia/Jakarta')::date,end_date=(now() AT TIME ZONE 'Asia/Jakarta')::date WHERE id=$1",[leave]);
 const state=await(await call('/state','GET',null,memberCookie)).json(),visible=state.leaves.find(l=>l.id===leave);
 assert.equal(visible.staff_name,'Managed LC');assert.equal(visible.role,'CS LC');assert(!('username' in visible));
});

test('leave migration is safe to rerun without clearing staff records',async()=>{const count=(await db.query('SELECT id FROM staff')).rows.length;await db.exec(await readFile(new URL('../migrations/002_staff_cuti.sql',import.meta.url),'utf8'));assert.equal((await db.query('SELECT id FROM staff')).rows.length,count);});
test('whitelist requires name and role, registration inherits role, deletion archives staff and keeps history',async()=>{
 await assert.rejects(call('/whitelist','POST',{name:'Missing Role'}),/Role staff wajib/);await assert.rejects(call('/whitelist','POST',{name:'Empty Role',role:''}),/Role staff wajib/);await assert.rejects(call('/whitelist','POST',{name:'Invalid Role',role:'OWNER'}),/Role staff wajib/);await assert.rejects(call('/whitelist','POST',{name:'Shift Not Allowed',role:'KASIR',shift_id:member.shift_id}),/hanya menerima nama dan role/);
 await call('/whitelist','POST',{name:'Name Only',role:'CS LC'});const [w]=(await db.query('SELECT * FROM whitelist WHERE name=$1',['Name Only'])).rows;assert.equal(w.role,'CS LC');assert.equal(w.shift_id,null);await call('/register','POST',{name:'Name Only',username:'role-inherited',password:'role-test-password'},'');const [registeredRole]=(await db.query('SELECT role,shift_id FROM staff WHERE username=$1',['role-inherited'])).rows;assert.equal(registeredRole.role,'CS LC');assert.equal(registeredRole.shift_id,null);
 // Use a separate staff fixture: other test cases still exercise member login.
 await call('/whitelist','POST',{name:'Staff Archive Test',role:'KASIR'});
 await call('/register','POST',{name:'Staff Archive Test',username:'archive-test',password:'1'},'');
 const archivedLogin=await call('/login','POST',{username:'archive-test',password:'1'},'');
 const archivedCookie=archivedLogin.headers.get('Set-Cookie').split(';')[0];
 const [target]=(await db.query("SELECT id FROM staff WHERE username='archive-test'")).rows;
 const [entry]=(await db.query("SELECT id FROM whitelist WHERE name='Staff Archive Test'")).rows;
 const attId=crypto.randomUUID();await db.query('INSERT INTO attendance(id,staff_id,shift_id,work_date) VALUES($1,$2,$3,current_date)',[attId,target.id,member.shift_id]);
 await assert.rejects(call('/whitelist/'+entry.id,'DELETE',{},archivedCookie),/Akses khusus/);
 const removed=await(await call('/whitelist/'+entry.id,'DELETE',{})).json();
 assert.equal(removed.removed,1);assert.equal(removed.archived,1);
 assert.equal((await db.query('SELECT id FROM whitelist WHERE id=$1',[entry.id])).rows.length,0);
 const [archived]=(await db.query('SELECT active,archived_at FROM staff WHERE id=$1',[target.id])).rows;
 assert.equal(archived.active,false);assert(archived.archived_at);
 assert.equal((await db.query('SELECT id FROM attendance WHERE id=$1',[attId])).rows.length,1);
 assert.equal((await db.query('SELECT token_hash FROM sessions WHERE staff_id=$1',[target.id])).rows.length,0);
 const state=await(await call('/state')).json();assert(!state.staff.some(s=>s.id===target.id));assert(state.archivedStaff.some(s=>s.id===target.id&&s.name==='Staff Archive Test'));
 await assert.rejects(call('/state','GET',null,archivedCookie),/login/);
 await assert.rejects(call('/login','POST',{username:'archive-test',password:'1'},''),/salah/);
 await assert.rejects(call('/staff/'+target.id,'PUT',{role:'KASIR',active:true}),/tidak ditemukan/);
 await assert.rejects(call('/staff/'+owner.id,'DELETE',{}),/Akun sendiri/);
 await assert.rejects(call('/whitelist','POST',{name:'Test Member',role:'KASIR'}),/sudah memiliki akun/);

});
test('CS Line has full staff management including Captain whitelist role',async()=>{
 await call('/whitelist','POST',{name:'Line Manager',role:'CS LINE'});await call('/register','POST',{name:'Line Manager',username:'line-manager',password:'line-manager-password'},'');
 const login=await call('/login','POST',{username:'line-manager',password:'line-manager-password'},'');const cookie=login.headers.get('Set-Cookie').split(';')[0];
 await call('/whitelist','POST',{name:'Escalate',role:'KAPTEN KASIR'},cookie);
 await call('/whitelist','POST',{name:'Staff From Line',role:'KASIR'},cookie);
});
test('Captain and CS Line may approve their own OTP requests; other roles remain denied',async()=>{
 const category=(await db.query('SELECT id FROM categories LIMIT 1')).rows[0].id;
 await call('/accounts','POST',{label:'Self Approval Account',owner_id:owner.id,secret:'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',category_id:category});
 const ownAccount=(await db.query('SELECT id FROM otp_accounts WHERE label=$1',['Self Approval Account'])).rows[0].id;
 const line=(await db.query('SELECT id FROM staff WHERE username=$1',['line-manager'])).rows[0];
 const lineLogin=await call('/login','POST',{username:'line-manager',password:'line-manager-password'},'');const lineCookie=lineLogin.headers.get('Set-Cookie').split(';')[0];
 for(const [staffId,cookie] of [[owner.id,ownerCookie],[line.id,lineCookie]]){
  await db.query('INSERT INTO attendance(id,staff_id,shift_id,work_date) VALUES($1,$2,$3,current_date) ON CONFLICT DO NOTHING',[crypto.randomUUID(),staffId,member.shift_id]);
  await call('/requests','POST',{account_id:ownAccount},cookie);
  const [r]=(await db.query('SELECT id FROM otp_requests WHERE staff_id=$1 AND account_id=$2 AND status=$3',[staffId,ownAccount,'pending'])).rows;
  await assert.rejects(call('/requests/'+r.id+'/decision','POST',{status:'approved'},memberCookie),/Akses khusus/);
  const lcLogin=await call('/login','POST',{username:'role-inherited',password:'role-test-password'},'');const lcCookie=lcLogin.headers.get('Set-Cookie').split(';')[0];
  await assert.rejects(call('/requests/'+r.id+'/decision','POST',{status:'approved'},lcCookie),/Akses khusus/);
  await call('/requests/'+r.id+'/decision','POST',{status:'approved'},cookie);
  const [decision]=(await db.query('SELECT status,decided_by FROM otp_requests WHERE id=$1',[r.id])).rows;assert.equal(decision.status,'approved');assert.equal(decision.decided_by,staffId);
  const code=await(await call('/requests/'+r.id+'/code','GET',null,cookie)).json();assert.match(code.code,/^\d{6}$/);
 }
});
test('staff identity and password edits require manager authorization and revoke sessions',async()=>{
 const body={name:'Renamed Member',username:'member-new',role:'KASIR',shift_id:member.shift_id,active:true,password:'new-member-password'};
 await assert.rejects(call('/staff/'+member.id,'PUT',body,memberCookie),/Akses khusus/);
 await assert.rejects(call('/staff/'+member.id,'PUT',body),/password akun pengelola/);
 await assert.rejects(call('/staff/'+member.id,'PUT',{...body,admin_password:'wrong'}),/password akun pengelola/);
 await call('/staff/'+member.id,'PUT',{...body,admin_password:'owner-test-password'});
 await assert.rejects(call('/state','GET',null,memberCookie),/login/);
 await assert.rejects(call('/login','POST',{username:'member-new',password:'member-test-password'},''),/salah/);
 const login=await call('/login','POST',{username:'member-new',password:'new-member-password'},'');assert.equal(login.status,200);
 const row=(await db.query('SELECT name,username,password_hash FROM staff WHERE id=$1',[member.id])).rows[0];assert.equal(row.name,'Renamed Member');assert(!row.password_hash.includes('new-member-password'));
 await call('/staff/'+member.id,'PUT',{...body,password:'',name:'Member Final'});const after=(await db.query('SELECT password_hash FROM staff WHERE id=$1',[member.id])).rows[0];assert.equal(after.password_hash,row.password_hash);
 await assert.rejects(call('/staff/'+member.id,'PUT',{...body,username:'owner',admin_password:'owner-test-password'}),e=>e.code==='23505');
 assert.equal((await db.query('SELECT name FROM staff WHERE id=$1',[member.id])).rows[0].name,'Member Final');
});
let acl;
test('CS LC and KASIR see only own OTP plus All Staff and must Clock In',async()=>{
 const shift=owner.shift_id,users=[];
 for(const [name,username,role] of [['ACL Kasir','acl-kasir','KASIR'],['ACL CSLC','acl-cslc','CS LC']]){
  await call('/whitelist','POST',{name,role});await call('/register','POST',{name,username,password:'acl-test-password'},'');
  const u=(await db.query('SELECT id FROM staff WHERE username=$1',[username])).rows[0];
  await call('/staff/'+u.id,'PUT',{name,username,role,shift_id:shift,active:true});const login=await call('/login','POST',{username,password:'acl-test-password'},'');
  users.push({...u,role,cookie:login.headers.get('Set-Cookie').split(';')[0]});
 }
 await call('/categories','POST',{name:'Private ACL',visibility:'owner'});await call('/categories','POST',{name:'Public ACL',visibility:'all'});
 const privateId=(await db.query('SELECT id FROM categories WHERE name=$1',['Private ACL'])).rows[0].id,publicId=(await db.query('SELECT id FROM categories WHERE name=$1',['Public ACL'])).rows[0].id;
 const make=async(label,owner_id,category_id)=>{await call('/accounts','POST',{label,owner_id,category_id,secret:'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'});return (await db.query('SELECT id FROM otp_accounts WHERE label=$1',[label])).rows[0].id;};
 const privateAccounts=[await make('ACL Kasir Private',users[0].id,privateId),await make('ACL CSLC Private',users[1].id,privateId)],shared=await make('ACL Shared','__all__',publicId);
 for(let i=0;i<users.length;i++){
  const user=users[i],state=await(await call('/state','GET',null,user.cookie)).json();
  assert(state.accounts.some(a=>a.id===privateAccounts[i]));assert(state.accounts.some(a=>a.id===shared));assert(!state.accounts.some(a=>a.id===privateAccounts[1-i]));assert.deepEqual(state.staff.map(s=>s.id),[user.id]);assert.equal(state.whitelist.length,0);assert(!JSON.stringify(state).includes('secret_encrypted'));
  await assert.rejects(call('/requests','POST',{account_id:privateAccounts[i]},user.cookie),/Clock In/);
  await assert.rejects(call('/requests','POST',{account_id:privateAccounts[1-i]},user.cookie),e=>e.status===404);
  await assert.rejects(call('/categories/'+privateId,'PUT',{name:'Changed',visibility:'all'},user.cookie),/Akses khusus/);
  await db.query('INSERT INTO attendance(id,staff_id,shift_id,work_date) VALUES($1,$2,$3,current_date)',[crypto.randomUUID(),user.id,shift]);
  await call('/requests','POST',{account_id:privateAccounts[i]},user.cookie);
 }
 acl={users,privateAccounts,shared,privateId,publicId};
});
test('mixed imports allow ALL STAFF and keep named recipients private even in an all category',async()=>{
 const {users,privateId,publicId}=acl;
 const sharedId=crypto.randomUUID(),namedId=crypto.randomUUID();
 const entries=[{id:sharedId,label:'Explicit ALL STAFF',owner_id:'__all__',category_id:privateId,secret:'JBSWY3DPEHPK3PXP'},{id:namedId,label:'Explicit Named',owner_id:users[0].id,category_id:publicId,secret:'JBSWY3DPEHPK3PXP'}];
 await call('/accounts/import','POST',{accounts:entries});
 assert.equal((await db.query('SELECT owner_id FROM otp_accounts WHERE id=$1',[sharedId])).rows[0].owner_id,null);
 for(const [i,user]of users.entries()){
  const state=await(await call('/state','GET',null,user.cookie)).json();const shared=state.accounts.find(a=>a.id===sharedId);assert(shared);assert.equal(shared.all_staff,true);assert.equal(shared.owner_name,'ALL STAFF');assert.equal(state.accounts.some(a=>a.id===namedId),i===0);
 }
 await assert.rejects(call('/requests','POST',{account_id:namedId},users[1].cookie),e=>e.status===404);
 await call('/accounts/'+namedId,'PUT',{label:'Now All Staff',owner_id:'__all__',category_id:publicId});
 assert((await(await call('/state','GET',null,users[1].cookie)).json()).accounts.some(a=>a.id===namedId&&a.all_staff));
 await call('/accounts/'+namedId,'PUT',{label:'Now Named Again',owner_id:users[0].id,category_id:publicId});
 assert(!(await(await call('/state','GET',null,users[1].cookie)).json()).accounts.some(a=>a.id===namedId));
 const legacy=crypto.randomUUID();await db.query("INSERT INTO otp_accounts(id,label,owner_id,category_id,secret_encrypted) VALUES($1,'Unmatched legacy',NULL,$2,'legacyhex$unavailable')",[legacy,publicId]);
 assert(!(await(await call('/state','GET',null,users[1].cookie)).json()).accounts.some(a=>a.id===legacy));
 await call('/accounts/'+legacy,'DELETE',{});
});
test('manager recipient group imports without owner and is hidden from regular staff',async()=>{
 const {users,publicId}=acl,groupId=crypto.randomUUID(),allId=crypto.randomUUID();
 const entries=[{id:groupId,label:'Only managers',owner_id:'__managers__',category_id:publicId,secret:'JBSWY3DPEHPK3PXP'},{id:allId,label:'Everyone',owner_id:'__all__',category_id:publicId,secret:'JBSWY3DPEHPK3PXP'}];
 await call('/accounts/import','POST',{accounts:entries});
 const stored=(await db.query('SELECT audience,owner_id FROM otp_accounts WHERE id=$1',[groupId])).rows[0];assert.equal(stored.audience,'managers');assert.equal(stored.owner_id,null);
 const login=await call('/login','POST',{username:'line-manager',password:'line-manager-password'},''),lineCookie=login.headers.get('Set-Cookie').split(';')[0];
 for(const cookie of [ownerCookie,lineCookie]){const state=await(await call('/state','GET',null,cookie)).json();const account=state.accounts.find(a=>a.id===groupId);assert(account);assert.equal(account.owner_name,'CS LINE & KAPTEN KASIR');assert.equal(account.all_staff,false);}
 for(const user of users){const state=await(await call('/state','GET',null,user.cookie)).json();assert(!state.accounts.some(a=>a.id===groupId));assert(state.accounts.some(a=>a.id===allId));await assert.rejects(call('/requests','POST',{account_id:groupId},user.cookie),e=>e.status===404);}
 await call('/accounts/'+groupId,'PUT',{label:'Group changed to named',owner_id:users[0].id,category_id:publicId});
 assert((await(await call('/state','GET',null,users[0].cookie)).json()).accounts.some(a=>a.id===groupId));
 await call('/accounts/'+groupId,'PUT',{label:'Managers again',owner_id:'__managers__',category_id:publicId});
 assert(!(await(await call('/state','GET',null,users[0].cookie)).json()).accounts.some(a=>a.id===groupId));
});
test('OTP expiry requires a new request and visibility changes revoke pending/code access',async()=>{
 const {users,privateAccounts,shared,privateId,publicId}=acl,user=users[0];
 const request=(await db.query("SELECT id FROM otp_requests WHERE staff_id=$1 AND account_id=$2 AND status='pending'",[user.id,privateAccounts[0]])).rows[0];
 await assert.rejects(call('/requests/'+request.id+'/code','GET',null,user.cookie),e=>e.status===403);
 await call('/requests/'+request.id+'/decision','POST',{status:'approved'});
 const data=await(await call('/requests/'+request.id+'/code','GET',null,user.cookie)).json();assert.match(data.code,/^\d{6}$/);assert(data.expiresAt<=Date.now()+30000);assert(data.remaining>=0&&data.remaining<=30);
 await db.query("UPDATE otp_requests SET expires_at=now()-interval '1 second' WHERE id=$1",[request.id]);
 await assert.rejects(call('/requests/'+request.id+'/code','GET',null,user.cookie),e=>e.status===403);
 await call('/requests','POST',{account_id:privateAccounts[0]},user.cookie);
 const pending=(await db.query("SELECT id FROM otp_requests WHERE staff_id=$1 AND account_id=$2 AND status='pending'",[user.id,privateAccounts[0]])).rows[0];assert.notEqual(pending.id,request.id);
 await call('/requests','POST',{account_id:shared},user.cookie);const sharedRequest=(await db.query("SELECT id FROM otp_requests WHERE staff_id=$1 AND account_id=$2 AND status='pending'",[user.id,shared])).rows[0];await call('/requests/'+sharedRequest.id+'/decision','POST',{status:'approved'});
 await call('/categories/'+publicId,'PUT',{name:'Public ACL',visibility:'managers'});
 assert(!(await(await call('/state','GET',null,user.cookie)).json()).accounts.some(a=>a.id===shared));
 await assert.rejects(call('/requests/'+sharedRequest.id+'/code','GET',null,user.cookie),e=>e.status===403);await assert.rejects(call('/requests','POST',{account_id:shared},user.cookie),e=>e.status===404);
 const oldSecret=(await db.query('SELECT secret_encrypted FROM otp_accounts WHERE id=$1',[privateAccounts[0]])).rows[0].secret_encrypted;
 await call('/accounts/'+privateAccounts[0],'PUT',{label:'Reassigned Private',owner_id:users[1].id,category_id:privateId});
 assert.equal((await db.query('SELECT secret_encrypted FROM otp_accounts WHERE id=$1',[privateAccounts[0]])).rows[0].secret_encrypted,oldSecret);
 await assert.rejects(call('/requests/'+pending.id+'/decision','POST',{status:'approved'}),e=>e.status===409);
 assert(!(await(await call('/state','GET',null,user.cookie)).json()).accounts.some(a=>a.id===privateAccounts[0]));
 const managerState=await(await call('/state')).json();assert(managerState.accounts.some(a=>a.id===shared));
 await db.query('DELETE FROM attendance WHERE staff_id=$1',[owner.id]);await call('/requests','POST',{account_id:shared});
});
test('role/access migration preserves legacy staff and can run twice',async()=>{
 const legacy=new PGlite();try{
  await legacy.exec("CREATE TABLE staff(id uuid PRIMARY KEY,role text CHECK(role IN ('STAFF','CS LC','CS LINE','KAPTEN KASIR')));CREATE TABLE whitelist(id uuid PRIMARY KEY,role text CHECK(role IN ('STAFF','CS LC','CS LINE','KAPTEN KASIR')));CREATE TABLE categories(id uuid PRIMARY KEY,name text UNIQUE);");
  const id=crypto.randomUUID();await legacy.query("INSERT INTO staff VALUES($1,'STAFF')",[id]);await legacy.query("INSERT INTO whitelist VALUES($1,'STAFF')",[id]);
  const migration=await readFile(new URL('../migrations/003_otp_access_roles.sql',import.meta.url),'utf8');await legacy.exec(migration);await legacy.exec(migration);
  assert.deepEqual((await legacy.query('SELECT * FROM staff')).rows,[{id,role:'KASIR'}]);assert.equal((await legacy.query('SELECT role FROM whitelist')).rows[0].role,'KASIR');assert.equal((await legacy.query("SELECT visibility FROM categories WHERE name='ALL STAFF'")).rows[0].visibility,'all');
 }finally{await legacy.close();}
});
test('staff hide only their own request without changing approval or code access',async()=>{
 const user=acl.users[0];await call('/categories','POST',{name:'History Shared',visibility:'all'});const category=(await db.query("SELECT id FROM categories WHERE name='History Shared'")).rows[0].id;
 await call('/accounts','POST',{label:'History Account',owner_id:'__all__',category_id:category,secret:'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'});const accountId=(await db.query("SELECT id FROM otp_accounts WHERE label='History Account'")).rows[0].id;
 await call('/requests','POST',{account_id:accountId},user.cookie);let row=(await db.query("SELECT id FROM otp_requests WHERE staff_id=$1 AND account_id=$2 AND status='pending'",[user.id,accountId])).rows[0];
 await assert.rejects(call('/requests/'+row.id+'/hide','POST',{}),e=>e.status===404);
 await call('/requests/'+row.id+'/hide','POST',{},user.cookie);const hidden=(await db.query('SELECT status,requester_hidden_at FROM otp_requests WHERE id=$1',[row.id])).rows[0];assert.equal(hidden.status,'pending');assert(hidden.requester_hidden_at);
 assert((await(await call('/requests/sync')).json()).requests.some(r=>r.id===row.id&&r.status==='pending'));assert(!(await(await call('/requests/sync','GET',null,user.cookie)).json()).requests.some(r=>r.id===row.id));
 await call('/requests/'+row.id+'/hide','POST',{},user.cookie);
 const duplicate=await (await call('/requests','POST',{account_id:accountId},user.cookie)).json();
 assert.equal(duplicate.status,null);
 const locks=(await (await call('/requests/sync','GET',null,user.cookie)).json()).hiddenRequestLocks;
 assert(locks.some(lock=>lock.account_id===accountId));
 await call('/requests/'+row.id+'/decision','POST',{status:'approved'});
 await db.query("UPDATE otp_requests SET expires_at=now()-interval '1 second' WHERE id=$1",[row.id]);
 await call('/requests','POST',{account_id:accountId},user.cookie);row=(await db.query("SELECT id FROM otp_requests WHERE staff_id=$1 AND account_id=$2 AND status='pending'",[user.id,accountId])).rows[0];
 await call('/requests/'+row.id+'/decision','POST',{status:'approved'});const [auditBefore]=(await db.query('SELECT decided_by FROM otp_requests WHERE id=$1',[row.id])).rows;
 await call('/requests/'+row.id+'/hide','POST',{},user.cookie);assert.match((await (await call('/requests/'+row.id+'/code','GET',null,user.cookie)).json()).code,/^\d{6}$/);
 const [stored]=(await db.query('SELECT decided_by,requester_hidden_at FROM otp_requests WHERE id=$1',[row.id])).rows;assert.equal(stored.decided_by,auditBefore.decided_by);assert(stored.requester_hidden_at);
});
test('shared pending queue includes every simultaneous request and only one approval wins',async()=>{
 const category=(await db.query("SELECT id FROM categories WHERE name='History Shared'")).rows[0].id;
 const account=(await db.query("SELECT id FROM otp_accounts WHERE label='History Account'")).rows[0].id;
 await db.query(`WITH created AS (INSERT INTO staff(id,name,username,password_hash,role,active) SELECT gen_random_uuid(),'Queue '||i,'queue-user-'||i,'test-only-hash','KASIR',true FROM generate_series(1,325) i RETURNING id) INSERT INTO otp_requests(id,staff_id,account_id) SELECT gen_random_uuid(),id,$1 FROM created`,[account]);
 const queue=(await(await call('/requests/sync')).json()).requests.filter(r=>r.status==='pending'&&r.account_id===account);assert.equal(queue.length,325);
 const id=queue[0].id,lineLogin=await call('/login','POST',{username:'line-manager',password:'line-manager-password'},''),lineCookie=lineLogin.headers.get('Set-Cookie').split(';')[0];
 const outcomes=await Promise.allSettled([call('/requests/'+id+'/decision','POST',{status:'approved'}),call('/requests/'+id+'/decision','POST',{status:'approved'},lineCookie)]);
 assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);assert.equal(outcomes.filter(r=>r.status==='rejected'&&r.reason.status===409).length,1);
 for(const cookie of [ownerCookie,lineCookie])assert(!(await(await call('/requests/sync','GET',null,cookie)).json()).requests.some(r=>r.id===id&&r.status==='pending'));
 const rows=(await db.query('SELECT decided_by,status FROM otp_requests WHERE id=$1',[id])).rows;assert.equal(rows.length,1);assert.equal(rows[0].status,'approved');assert(rows[0].decided_by);
 await db.exec(await readFile(new URL('../migrations/004_request_history.sql',import.meta.url),'utf8'));await db.exec(await readFile(new URL('../migrations/004_request_history.sql',import.meta.url),'utf8'));
 assert.equal((await db.query('SELECT status FROM otp_requests WHERE id=$1',[id])).rows[0].status,'approved');
});

test('only managers can preview live OTP; preview rotates without modifying requests',async()=>{
 const before=await db.query('SELECT id,status,expires_at FROM otp_requests ORDER BY id');
 const response=await call('/accounts/live-codes');const data=await response.json();assert(data.codes.length>0);assert(!JSON.stringify(data).includes('secret_encrypted'));
 for(const row of data.codes){assert.match(row.code,/^\d{6,8}$/);const stored=(await db.query('SELECT * FROM otp_accounts WHERE id=$1',[row.id])).rows[0];assert(stored.active);assert.equal(row.code,await totp(await decrypt(stored.secret_encrypted,env.OTP_ENCRYPTION_KEY),{...stored,time:data.serverTime}));assert.equal(row.expiresAt,(Math.floor(data.serverTime/1000/stored.period)+1)*stored.period*1000);}
 for(const user of acl.users)await assert.rejects(call('/accounts/live-codes','GET',null,user.cookie),e=>e.status===403);
 const line=await call('/login','POST',{username:'line-manager',password:'line-manager-password'},'');assert.equal((await call('/accounts/live-codes','GET',null,line.headers.get('Set-Cookie').split(';')[0])).status,200);
 assert.deepEqual((await db.query('SELECT id,status,expires_at FROM otp_requests ORDER BY id')).rows,before.rows);
 const originalNow=Date.now,baseTime=Date.now();try{Date.now=()=>baseTime;const first=await(await call('/accounts/live-codes')).json();Date.now=()=>baseTime+60000;const second=await(await call('/accounts/live-codes')).json();assert(second.codes[0].expiresAt>first.codes[0].expiresAt);assert.notEqual(second.codes[0].code,first.codes[0].code);}finally{Date.now=originalNow;}
});
test('free-plan state and request sync return unchanged versions without repeated account/request payloads',async()=>{
 const first=await(await call('/state')).json();
 assert.match(first.accountsVersion,/^[a-f0-9]{32}$/);
 assert(Array.isArray(first.accounts));
 const second=await(await call('/state?accountsVersion='+first.accountsVersion)).json();
 assert.equal(second.accounts,null);assert.equal(second.accountsVersion,first.accountsVersion);
 const target=first.accounts[0];assert(target);
 await db.query('UPDATE otp_accounts SET label=$1 WHERE id=$2',[target.label+' test version',target.id]);
 try{const updated=await(await call('/state?accountsVersion='+first.accountsVersion)).json();assert.notEqual(updated.accountsVersion,first.accountsVersion);assert(updated.accounts.some(a=>a.id===target.id&&a.label.endsWith(' test version')));}
 finally{await db.query('UPDATE otp_accounts SET label=$1 WHERE id=$2',[target.label,target.id]);}
 const list=await(await call('/requests/sync')).json();assert.match(list.version,/^[a-f0-9]{32}$/);assert(Array.isArray(list.requests));
 const unchanged=await(await call('/requests/sync?version='+list.version)).json();assert.equal(unchanged.version,list.version);assert.equal(unchanged.unchanged,true);assert(Number.isFinite(unchanged.serverTime));assert(!Object.hasOwn(unchanged,'attendance'));
 const staffRead=await(await call('/requests/sync?version='+list.version,'GET',null,acl.users[0].cookie)).json();
 assert(Array.isArray(staffRead.requests));assert(staffRead.requests.every(r=>r.staff_id===acl.users[0].id));
 assert(Array.isArray(staffRead.attendance));assert(staffRead.attendance.every(r=>r.staff_id===acl.users[0].id));
});
test('free-plan live-codes accepts targeted account IDs only and rejects unauthorized and unbounded calls',async()=>{
 const [a,b]= (await db.query('SELECT id FROM otp_accounts WHERE active=true ORDER BY id LIMIT 2')).rows;
 assert(a&&b);
 const {codes}=await(await call('/accounts/live-codes','POST',{ids:[a.id,a.id]})).json();
 assert.equal(codes.length,1);assert.equal(codes[0].id,a.id);assert.match(codes[0].code,/^\d{6,8}$/);
 assert.deepEqual((await(await call('/accounts/live-codes','POST',{ids:[]})).json()).codes,[]);
 await assert.rejects(call('/accounts/live-codes','POST',{ids:Array(201).fill(a.id)}),e=>e.status===400);
 await assert.rejects(call('/accounts/live-codes','POST',{ids:[a.id]},acl.users[0].cookie),e=>e.status===403);
});
test('a broken encrypted OTP cannot suppress valid codes in a targeted batch',async()=>{
 const good=(await db.query('SELECT id,category_id FROM otp_accounts WHERE active=true ORDER BY id LIMIT 1')).rows[0];
 const invalid=crypto.randomUUID();
 await db.query('INSERT INTO otp_accounts(id,label,category_id,secret_encrypted,active) VALUES($1,$2,$3,$4,true)',[invalid,'Broken fixture',good.category_id,'invalid-encryption']);
 try{
  const {codes}=await(await call('/accounts/live-codes','POST',{ids:[good.id,invalid]})).json();
  assert.match(codes.find(row=>row.id===good.id).code,/^\d{6,8}$/);
  assert.equal(codes.find(row=>row.id===invalid).blocked,'decrypt-failed');
  assert.equal(codes.find(row=>row.id===invalid).code,'');
  assert(!JSON.stringify(codes).includes('invalid-encryption'));
 }finally{await db.query('DELETE FROM otp_accounts WHERE id=$1',[invalid]);}
});
test('permanent attendance deletion is manager-only and range-scoped',async()=>{
 const ids=[crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID()],shift=(await db.query('SELECT id FROM shifts LIMIT 1')).rows[0].id;
 const staff=(await db.query("SELECT id FROM staff WHERE username LIKE 'queue-user-%' LIMIT 1")).rows[0].id;
 for(let i=0;i<ids.length;i++)await db.query('INSERT INTO attendance(id,staff_id,shift_id,work_date,clock_out) VALUES($1,$2,$3,$4,now())',[ids[i],staff,shift,['2025-01-01','2025-01-02','2025-01-03'][i]]);
 for(const u of acl.users){await assert.rejects(call('/recap/'+ids[0],'DELETE',{},u.cookie),e=>e.status===403);await assert.rejects(call('/recap','DELETE',{from:'2025-01-01',to:'2025-01-03'},u.cookie),e=>e.status===403);}
 await assert.rejects(call('/recap','DELETE',{from:'2025-02-30',to:'2025-03-03'}),e=>e.status===400);await assert.rejects(call('/recap','DELETE',{}),e=>e.status===400);
 assert.equal((await(await call('/recap/'+ids[0],'DELETE',{})).json()).deleted,1);assert.equal((await db.query('SELECT id FROM attendance WHERE id=$1',[ids[0]])).rows.length,0);await assert.rejects(call('/recap/'+ids[0],'DELETE',{}),e=>e.status===404);
 assert.equal((await(await call('/recap','DELETE',{from:'2025-01-02',to:'2025-01-02'})).json()).deleted,1);assert.equal((await db.query('SELECT id FROM attendance WHERE id=$1',[ids[1]])).rows.length,0);assert.equal((await db.query('SELECT id FROM attendance WHERE id=$1',[ids[2]])).rows.length,1);
 assert((await db.query("SELECT id FROM audit_log WHERE action LIKE 'attendance.deleted%'")).rows.length>=2);
});
test('approval is blocked at 10 seconds and below, rejection remains available, new code reopens approval',async()=>{
 const originalNow=Date.now,base=Date.now(),category=(await db.query("SELECT id FROM categories WHERE name='History Shared'")).rows[0].id;
 try{for(const period of [30,60]){
  Date.now=()=>base;
  await call('/accounts','POST',{label:'Threshold '+period,owner_id:owner.id,category_id:category,secret:'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',period});
  const account=(await db.query('SELECT id FROM otp_accounts WHERE label=$1',['Threshold '+period])).rows[0].id,end=(Math.floor(base/1000/period)+1)*period*1000;
  await call('/requests','POST',{account_id:account});let id=(await db.query("SELECT id FROM otp_requests WHERE staff_id=$1 AND account_id=$2 AND status='pending'",[owner.id,account])).rows[0].id;
  Date.now=()=>end-11000;await call('/requests/'+id+'/decision','POST',{status:'approved'});
  assert.equal(new Date((await db.query('SELECT expires_at FROM otp_requests WHERE id=$1',[id])).rows[0].expires_at).getTime(),end);
  await call('/requests','POST',{account_id:account});id=(await db.query("SELECT id FROM otp_requests WHERE staff_id=$1 AND account_id=$2 AND status='pending'",[owner.id,account])).rows[0].id;
  for(const ms of [10000,9000,1]){Date.now=()=>end-ms;await assert.rejects(call('/requests/'+id+'/decision','POST',{status:'approved'}),e=>e.status===409&&/10 detik/.test(e.message));const r=(await db.query('SELECT status,decided_by FROM otp_requests WHERE id=$1',[id])).rows[0];assert.equal(r.status,'pending');assert.equal(r.decided_by,null);}
  Date.now=()=>end+1000;await call('/requests/'+id+'/decision','POST',{status:'approved'});assert.equal((await db.query('SELECT status FROM otp_requests WHERE id=$1',[id])).rows[0].status,'approved');
  await call('/requests','POST',{account_id:account});id=(await db.query("SELECT id FROM otp_requests WHERE staff_id=$1 AND account_id=$2 AND status='pending'",[owner.id,account])).rows[0].id;
  Date.now=()=>end+period*1000-9000;await call('/requests/'+id+'/decision','POST',{status:'rejected'});assert.equal((await db.query('SELECT status FROM otp_requests WHERE id=$1',[id])).rows[0].status,'rejected');
 }}finally{Date.now=originalNow;}
});
test('Clock In stores the exact timestamp used for ON TIME/late, and old tolerance cannot change the cutoff',async()=>{
 const NativeDate=globalThis.Date,originalShift=owner.shift_id,day=new NativeDate().toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'});
 await call('/shifts','POST',{name:'Exact cutoff',start_time:'07:45',end_time:'19:45',tolerance:15});const shift=(await db.query("SELECT * FROM shifts WHERE name='Exact cutoff'")).rows[0];assert.equal(shift.tolerance,0);
 await db.query('UPDATE staff SET shift_id=$1 WHERE id=$2',[shift.id,owner.id]);
 try{for(const [time,late] of [['07:45:00.000',0],['07:45:59.999',0],['07:46:00.000',1],['07:46:01.000',1]]){
  const now=NativeDate.parse(day+'T'+time+'+07:00');class Clock extends NativeDate{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}globalThis.Date=Clock;
  await db.query('DELETE FROM attendance WHERE staff_id=$1',[owner.id]);
  const beforeSync=await(await call('/requests/sync')).json();
  const result=await(await call('/attendance','POST',{action:'in'})).json();
  const row=(await db.query('SELECT * FROM attendance WHERE staff_id=$1',[owner.id])).rows[0];assert.equal(row.late_minutes,late);assert.equal(new NativeDate(row.clock_in).getTime(),now);
  assert.equal(result.attendance.id,row.id);assert.equal(new NativeDate(result.attendance.clock_in).getTime(),now);assert.equal(result.attendance.late_minutes,late);assert.equal(result.alreadyClockedIn,false);
  const synced=await(await call('/requests/sync?version='+beforeSync.version)).json();
  assert.notEqual(synced.version,beforeSync.version);assert(synced.attendance.some(a=>a.id===row.id&&a.late_minutes===late));
  const staffSync=await(await call('/requests/sync','GET',null,acl.users[0].cookie)).json();assert(!staffSync.attendance.some(a=>a.staff_id===owner.id));
 }}finally{globalThis.Date=NativeDate;await db.query('UPDATE staff SET shift_id=$1 WHERE id=$2',[originalShift,owner.id]);}
});
test('QR export returns only selected active accounts to managers and retains authenticator parameters',async()=>{
 const selected=(await db.query("SELECT * FROM otp_accounts WHERE label='Threshold 60'")).rows[0];
 await db.query("UPDATE otp_accounts SET issuer='OTP & Team',algorithm='SHA-256',digits=8 WHERE id=$1",[selected.id]);
 const response=await call('/accounts/export','POST',{ids:[selected.id,selected.id]});assert.equal(response.headers.get('Cache-Control'),'no-store');const {accounts}=await response.json();assert.equal(accounts.length,1);assert.equal(accounts[0].id,selected.id);assert.equal(accounts[0].period,60);assert(!JSON.stringify(accounts).includes('secret_encrypted'));
 const uri=new URL(accounts[0].uri);assert.equal(uri.protocol,'otpauth:');assert.equal(uri.hostname,'totp');assert.equal(uri.searchParams.get('issuer'),'OTP & Team');assert.equal(uri.searchParams.get('digits'),'8');assert.equal(uri.searchParams.get('period'),'60');assert.equal(uri.searchParams.get('algorithm'),'SHA256');assert.equal(uri.searchParams.get('secret'),await decrypt(selected.secret_encrypted,env.OTP_ENCRYPTION_KEY));
 for(const user of acl.users)await assert.rejects(call('/accounts/export','POST',{ids:[selected.id]},user.cookie),e=>e.status===403);
 const line=await call('/login','POST',{username:'line-manager',password:'line-manager-password'},'');assert.equal((await call('/accounts/export','POST',{ids:[selected.id]},line.headers.get('Set-Cookie').split(';')[0])).status,200);
 for(const ids of [[],['bad-id'],Array(201).fill(selected.id)])await assert.rejects(call('/accounts/export','POST',{ids}),e=>e.status===400);
 await assert.rejects(call('/accounts/export','POST',{ids:[crypto.randomUUID()]}),e=>e.status===404);
 const disabled=(await db.query('SELECT id FROM otp_accounts WHERE active=false LIMIT 1')).rows[0];await assert.rejects(call('/accounts/export','POST',{ids:[disabled.id]}),e=>e.status===404);
 const audits=(await db.query("SELECT action FROM audit_log WHERE action LIKE 'otp.exported:%'")).rows;assert(audits.length>=2);assert(audits.every(a=>!a.action.includes(uri.searchParams.get('secret'))));
});
test('QR import validates assignments, saves encrypted accounts atomically and retries without duplicates',async()=>{
 const category=(await db.query("SELECT id FROM categories WHERE name='History Shared'")).rows[0].id;
 const rows=[0,1].map(i=>({id:crypto.randomUUID(),label:'Import batch '+i,issuer:'QR Test',owner_id:owner.id,category_id:category,secret:'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',algorithm:'SHA-256',digits:8,period:30}));
 for(const user of acl.users)await assert.rejects(call('/accounts/import','POST',{accounts:rows},user.cookie),e=>e.status===403);
 await assert.rejects(call('/accounts/import','POST',{accounts:[rows[0],{...rows[1],category_id:crypto.randomUUID()}]}),/Staff atau kategori/);assert.equal((await db.query('SELECT id FROM otp_accounts WHERE id=ANY($1::uuid[])',[rows.map(r=>r.id)])).rows.length,0);
 await db.exec("CREATE FUNCTION fail_test_import() RETURNS trigger AS $$ BEGIN IF NEW.label='FAIL_IMPORT' THEN RAISE EXCEPTION 'test-import-rollback'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql; CREATE TRIGGER fail_import BEFORE INSERT ON otp_accounts FOR EACH ROW EXECUTE FUNCTION fail_test_import();");
 try{await assert.rejects(call('/accounts/import','POST',{accounts:[rows[0],{...rows[1],label:'FAIL_IMPORT'}]}),/test-import-rollback/);assert.equal((await db.query('SELECT id FROM otp_accounts WHERE id=ANY($1::uuid[])',[rows.map(r=>r.id)])).rows.length,0);}finally{await db.exec('DROP TRIGGER fail_import ON otp_accounts; DROP FUNCTION fail_test_import();');}
 assert.equal((await(await call('/accounts/import','POST',{accounts:rows})).json()).imported,2);await call('/accounts/import','POST',{accounts:rows});
 const saved=(await db.query('SELECT * FROM otp_accounts WHERE id=ANY($1::uuid[])',[rows.map(r=>r.id)])).rows;assert.equal(saved.length,2);for(const row of saved){assert(!row.secret_encrypted.includes(rows[0].secret));assert.equal(await decrypt(row.secret_encrypted,env.OTP_ENCRYPTION_KEY),rows[0].secret);assert.equal(row.digits,8);assert.equal(row.algorithm,'SHA-256');}
});
test('logout invalidates the server-side session',async()=>{await call('/logout','POST',{});await assert.rejects(call('/state'),/login/);});

test('return-to-work reminder respects inclusive dates, year rollover, cancellation and extended leave',()=>{
 const leave={staff_id:'one',start_date:'2026-12-29',end_date:'2026-12-31'};
 assert(!returningTomorrow([leave],'one','2026-12-30'));
 assert(returningTomorrow([leave],'one','2026-12-31'));
 assert(!returningTomorrow([leave],'one','2027-01-01'));
 assert(!returningTomorrow([{...leave,cancelled_at:'now'}],'one','2026-12-31'));
 assert(!returningTomorrow([leave,{staff_id:'one',start_date:'2027-01-01',end_date:'2027-01-02'}],'one','2026-12-31'));
 assert(returningTomorrow([{staff_id:'one',start_date:'2026-11-16',end_date:'2026-11-16'}],'one','2026-11-16'));
});


test('CS LC and Kasir can change their own password and revoke all their sessions',async()=>{
 const login=async(username,password)=>(await call('/login','POST',{username,password},'')).headers.get('Set-Cookie').split(';')[0];
 const managerSession=await login("owner","owner-test-password");
 for(const username of ['managed-lc','managed-kasir']){
  const current='1';
  const password='updated-self-service-password';
  const cookie=await login(username,current);
  const otherSession=await login(username,current);
  await assert.rejects(call('/password','POST',{current,password},''),/login/);
  await assert.rejects(call('/password','POST',{current:'wrong',password},cookie),/Password lama salah/);
  assert.equal((await call('/password','POST',{current,password,id:owner.id},cookie)).status,200);
  for(const session of [cookie,otherSession]){
   await assert.rejects(call('/state','GET',null,session),/login/);
  }
  await assert.rejects(login(username,current),/salah/);
  const newCookie=await login(username,password);
  await assert.rejects(call('/categories','POST',{name:'Restricted'},newCookie),/Akses khusus/);
 }
 assert.equal((await call('/state','GET',null,managerSession)).status,200);
});

test('managers share Auto Approve, and eligible new requests receive a single audited approval',async()=>{
 const session=async(username,password)=>(await call('/login','POST',{username,password},'')).headers.get('Set-Cookie').split(';')[0];
 const captain=await session('owner','owner-test-password');
 const line=await session('line-manager','line-manager-password');
 const cashier=await session('managed-kasir','updated-self-service-password');
 const endpoint='/requests/auto-approve';
 const sync=async cookie=>(await call('/requests/sync','GET',null,cookie)).json();
 const toggle=(enabled,cookie)=>call(endpoint,'PUT',{enabled},cookie);
 assert.equal((await sync(captain)).autoApprove,false);
 await assert.rejects(toggle(true,cashier),e=>e.status===403);
 await assert.rejects(toggle('true',captain),e=>e.status===400);

 await call('/categories','POST',{name:'Auto Approve test'},captain);
 const [{id:category}]=(await db.query("SELECT id FROM categories WHERE name='Auto Approve test'")).rows;
 const now=realNow();
 const period=Array.from({length:91},(_,i)=>120-i).find(p=>p-now/1000%p>20);
 Date.now=()=>now;
 await call('/accounts','POST',{label:'Auto Approve shared',category_id:category,owner_id:'__all__',secret:'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',period},captain);
 const [{id:accountId}]=(await db.query("SELECT id FROM otp_accounts WHERE label='Auto Approve shared'")).rows;
 const request=(cookie=cashier)=>call('/requests','POST',{account_id:accountId},cookie);
 assert.equal((await (await request(captain)).json()).status,'pending');

 await toggle(true,line);
 assert.equal((await sync(captain)).autoApprove,true);
 assert.equal((await (await call('/state','GET',null,line)).json()).autoApprove,true);
 assert.equal((await sync(captain)).requests.find(r=>r.account_id===accountId).status,'pending');
 const queued=(await (await call('/requests/sync','POST',{},captain)).json()).requests.find(r=>r.account_id===accountId);
 assert.equal(queued.status,'approved');
 assert.equal(queued.decided_by,(await (await call('/state','GET',null,line)).json()).user.id);
 await assert.rejects(request(),/Clock In/);
 const [{id:staffId}]=(await db.query("SELECT id FROM staff WHERE username='managed-kasir'")).rows;
 await db.query('INSERT INTO attendance(id,staff_id,shift_id,work_date) SELECT $1,$2,id,current_date FROM shifts LIMIT 1',[crypto.randomUUID(),staffId]);
 const results=await Promise.all([request(),request()]);
 const statuses=await Promise.all(results.map(async r=>(await r.json()).status));
 assert.deepEqual(statuses.filter(Boolean),['approved']);
 const approved=(await sync(cashier)).requests.filter(r=>r.account_id===accountId);
 assert.equal(approved.length,1);
 const [{id,status,decided_by}]=approved;
 assert.equal(status,'approved');
 const [event]=(await db.query('SELECT staff_id FROM audit_log WHERE action=$1',['request.auto-approved:'+id])).rows;
 assert.equal(event.staff_id,decided_by);
 assert.match((await (await call('/requests/'+id+'/code','GET',null,cashier)).json()).code,/^\d{6}$/);
 await assert.rejects(call('/requests/'+id+'/code','GET',null,captain),e=>e.status===403);

 await call('/requests/'+id+'/hide','POST',{},cashier);
 await db.query("UPDATE otp_requests SET expires_at=now()-interval '1 second' WHERE id=$1",[id]);
 const cycleEnd=(Math.floor(now/1000/period)+1)*period*1000;
 Date.now=()=>cycleEnd-10000;
 assert.equal((await (await request()).json()).status,'pending');
 const pending=(await sync(cashier)).requests.find(r=>r.account_id===accountId);
 assert.equal((await (await request()).json()).status,null);
 const poll=async()=> (await call('/requests/sync','POST',{},cashier)).json();
 for(const remaining of [10000,9000,1]){
  Date.now=()=>cycleEnd-remaining;
  assert.equal((await poll()).requests.find(r=>r.id===pending.id).status,'pending');
 }
 Date.now=()=>cycleEnd+1000;
 const approvedNext=(await poll()).requests.find(r=>r.id===pending.id);
 assert.equal(approvedNext.status,'approved');
 assert.equal(new Date(approvedNext.expires_at).getTime(),cycleEnd+period*1000);
 assert.equal((await poll()).requests.find(r=>r.id===pending.id).status,'approved');
 assert.equal((await db.query('SELECT id FROM audit_log WHERE action=$1',['request.auto-approved:'+pending.id])).rows.length,1);
 await call('/requests/'+pending.id+'/hide','POST',{},cashier);
 Date.now=()=>now;
 await db.query("UPDATE otp_requests SET expires_at=now()-interval '1 second' WHERE id=$1",[pending.id]);
 await toggle(false,captain);
 assert.equal((await sync(line)).autoApprove,false);
 assert.equal((await (await request()).json()).status,'pending');
});

test('CS LC and Kasir receive the five roster fields from staff shift assignments',async()=>{
 await db.query("UPDATE staff_leaves SET cancelled_at=now() WHERE staff_id=(SELECT id FROM staff WHERE username='managed-lc')");
 const shifts=(await db.query("SELECT id,name,start_time,end_time FROM shifts WHERE name IN ('Pagi','Malam') ORDER BY name DESC")).rows;
 await db.query("UPDATE staff SET shift_id=$1 WHERE username='managed-lc'",[shifts[0].id]);
 await db.query("UPDATE staff SET shift_id=$1 WHERE username='managed-kasir'",[shifts[1].id]);

 for(const username of ['managed-lc','managed-kasir']){
  const login=await call('/login','POST',{username,password:'updated-self-service-password'},'');
  const cookie=login.headers.get('Set-Cookie').split(';')[0];
  const data=await (await call('/state','GET',null,cookie)).json();
  assert.deepEqual(data.staff.map(s=>s.username),[username]);
  for(const [i,name] of ['Managed LC','Managed Kasir'].entries()){
   const shift=shifts[i];
   assert.deepEqual(data.shiftRoster.find(s=>s.name===name),{
    name,role:i===0?'CS LC':'KASIR',shift_name:shift.name,start_time:shift.start_time,end_time:shift.end_time
   });
  }
  assert(!data.shiftRoster.some(s=>s.name.startsWith('Queue ')));
  await assert.rejects(call('/shifts','POST',{name:'Restricted'},cookie),e=>e.status===403);
 }
});

test('Live Chat roles see the latest staff to request each Live Chat today',async()=>{
 const captainLogin=await call('/login','POST',{username:'owner',password:'owner-test-password'},'');
 const captain=captainLogin.headers.get('Set-Cookie').split(';')[0];
 const [{id:category}]=(await db.query("SELECT id FROM categories WHERE name='Auto Approve test'")).rows;
 await call('/accounts','POST',{label:'Live Chat (agent19-wdbospng@chatgacor.com)',category_id:category,owner_id:'__all__',secret:'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'},captain);
 const [account]=(await db.query("SELECT id FROM otp_accounts WHERE label LIKE 'Live Chat (%'")).rows;
 await db.query(`INSERT INTO otp_requests(id,staff_id,account_id,created_at)
  SELECT gen_random_uuid(),id,$1,to_timestamp($2::double precision/1000)-
   CASE WHEN username='managed-kasir' THEN interval '1 millisecond' ELSE interval '2 milliseconds' END
  FROM staff WHERE username IN ('managed-kasir','managed-lc')`,[account.id,Date.now()]);
 for(const [username,password,expected] of [
  ['managed-lc','updated-self-service-password',[{numbers:[19],name:'Managed LC',shift:'morning'},{numbers:[19],name:'Managed Kasir',shift:'night'}]],
  ['line-manager','line-manager-password',[{numbers:[19],name:'Managed LC',shift:'morning'},{numbers:[19],name:'Managed Kasir',shift:'night'}]],
  ['managed-kasir','updated-self-service-password',[]],
  ['owner','owner-test-password',[{numbers:[19],name:'Managed LC',shift:'morning'},{numbers:[19],name:'Managed Kasir',shift:'night'}]]
 ]){
  const login=await call('/login','POST',{username,password},'');
  const cookie=login.headers.get('Set-Cookie').split(';')[0];
  const {liveChat}=await (await call('/state','GET',null,cookie)).json();
  assert.deepEqual(liveChat.map(({name,shift,numbers})=>({name,shift,numbers})),expected);
 }
});

test('Live Chat keeps night requests through midnight and resets them at noon WIB',async()=>{
 const login=await call('/login','POST',{username:'owner',password:'owner-test-password'},'');
 const cookie=login.headers.get('Set-Cookie').split(';')[0];
 const [account]=(await db.query("SELECT id FROM otp_accounts WHERE label LIKE 'Live Chat (%'")).rows;
 await db.query('DELETE FROM otp_requests WHERE account_id=$1',[account.id]);
 await db.query(`INSERT INTO otp_requests(id,staff_id,account_id,created_at)
  SELECT gen_random_uuid(),id,$1,CASE WHEN username='managed-kasir'
   THEN '2026-11-19T20:00:00+07:00'::timestamptz ELSE '2026-11-19T21:00:00+07:00'::timestamptz END
  FROM staff WHERE username IN ('managed-kasir','managed-lc')`,[account.id]);
 const second=crypto.randomUUID();
 await db.query(`INSERT INTO otp_accounts(id,label,category_id,secret_encrypted)
  SELECT $1,'agent14-wdbospng@chatgacor.com',category_id,secret_encrypted FROM otp_accounts WHERE id=$2`,[second,account.id]);
 await db.query(`INSERT INTO otp_requests(id,staff_id,account_id,created_at)
  SELECT gen_random_uuid(),id,$1,'2026-11-19T20:00:01+07:00'::timestamptz FROM staff WHERE username='managed-kasir'`,[second]);
 await db.query(`INSERT INTO otp_requests(id,staff_id,account_id,created_at,status)
  SELECT gen_random_uuid(),id,$1,'2026-11-19T20:05:00+07:00'::timestamptz,'expired' FROM staff WHERE username='managed-kasir'`,[account.id]);
 const pendingStaff=crypto.randomUUID();
 await db.query(`WITH added AS (
   INSERT INTO staff(id,name,username,password_hash,role,shift_id)
   SELECT $1,'Pending Night','pending-night',password_hash,'CS LC',shift_id FROM staff WHERE username='managed-kasir'
   RETURNING id,shift_id
  )
  INSERT INTO attendance(id,staff_id,shift_id,work_date,clock_in)
  SELECT gen_random_uuid(),id,shift_id,'2026-11-19','2026-11-19T19:49:04+07:00' FROM added`,[pendingStaff]);
 for(const [time,expected] of [
  ['2026-11-19T23:59:59+07:00',[{numbers:[19],name:'Managed LC',shift:'morning'},{numbers:[14,19],name:'Managed Kasir',shift:'night'}]],
  ['2026-11-20T00:00:00+07:00',[{numbers:[14,19],name:'Managed Kasir',shift:'night'}]],
  ['2026-11-20T11:59:59+07:00',[{numbers:[14,19],name:'Managed Kasir',shift:'night'}]],
  ['2026-11-20T12:00:00+07:00',[]]
 ]){
  Date.now=()=>Date.parse(time);
  const {liveChat,liveChatPending}=await (await call('/state','GET',null,cookie)).json();
  assert.deepEqual(liveChat.map(({name,shift,numbers})=>({name,shift,numbers})),expected);
  assert.deepEqual(liveChatPending.filter(row=>row.name==='Pending Night'),
   time.endsWith('12:00:00+07:00')?[]:[{name:'Pending Night',shift:'night'}]);
  const night=liveChat.find(row=>row.shift==='night');
  if(night){
   assert.equal(Date.parse(night.firstRequests[19]),Date.parse('2026-11-19T20:00:00+07:00'));
   assert.equal(Date.parse(night.firstRequests[14]),Date.parse('2026-11-19T20:00:01+07:00'));
  }
 }
 Date.now=()=>Date.parse('2026-11-19T23:59:59+07:00');
 for(const role of ['CS LINE','KAPTEN KASIR','KASIR']){
  await db.query('UPDATE staff SET role=$1 WHERE id=$2',[role,pendingStaff]);
  const {liveChatPending}=await (await call('/state','GET',null,cookie)).json();
  assert.equal(liveChatPending.some(row=>row.name==='Pending Night'),role==='CS LINE');
 }
 await db.query('DELETE FROM attendance WHERE staff_id=$1',[pendingStaff]);
 await db.query('DELETE FROM staff WHERE id=$1',[pendingStaff]);
});

test('Chat Gacor warns about both same-day conflicts before creating a request and history deletion is manager-only',async()=>{
 const session=async(username,password)=>(await call('/login','POST',{username,password},'')).headers.get('Set-Cookie').split(';')[0];
 const captain=await session('owner','owner-test-password');
 const line=await session('line-manager','line-manager-password');
 const cashier=await session('managed-kasir','updated-self-service-password');
 const [{id:category}]=(await db.query("SELECT id FROM categories WHERE name='Auto Approve test'")).rows;
 const targets=[];
 for(const number of [101,102]){
  const label='agent'+number+'-wdbospng@chatgacor.com';
  await call('/accounts','POST',{label,category_id:category,owner_id:'__all__',secret:'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'},captain);
  const [row]=(await db.query('SELECT id FROM otp_accounts WHERE label=$1',[label])).rows;
  targets.push(row.id);
 }
 const request=async(account_id,cookie,confirm_live_chat=false)=>(await call('/requests','POST',{account_id,confirm_live_chat},cookie)).json();
 assert.equal((await request(targets[0],cashier)).status,'pending');
 const own=await request(targets[1],cashier);
 assert.equal(own.status,'confirmation_required');
 assert.deepEqual(own.warnings.map(({number,own})=>({number,own})),[{number:101,own:true}]);
 assert.equal((await db.query('SELECT id FROM otp_requests WHERE account_id=$1',[targets[1]])).rows.length,0);
 assert.equal((await request(targets[1],cashier,true)).status,'pending');
 const other=await request(targets[0],line);
 assert.equal(other.status,'confirmation_required');
 assert.deepEqual(other.warnings,[{name:'Managed Kasir',number:101,own:false}]);
 assert.equal((await request(targets[0],line,true)).status,'pending');

 const [{id}]=(await db.query('SELECT id FROM otp_requests WHERE account_id=$1',[targets[1]])).rows;
 const historyRow=async()=>{
  for(let offset=0;;offset+=50){
   const {rows,hasMore}=await (await call('/requests/history?offset='+offset,'GET',null,captain)).json();
   const row=rows.find(r=>r.id===id);
   if(row||!hasMore)return row;
  }
 };
 assert.equal((await historyRow())?.name,'Managed Kasir');
 await call('/requests/'+id+'/hide','POST',{},cashier);
 const hasLiveChat=async()=>{
  const {liveChat}=await (await call('/state','GET',null,captain)).json();
  return liveChat.some(r=>r.name==='Managed Kasir'&&r.numbers.includes(102));
 };
 assert.equal((await historyRow())?.status,'pending');
 assert(await hasLiveChat());
 await call('/requests/'+id+'/decision','POST',{status:'approved'},captain);
 await call('/requests/'+id+'/code','GET',null,cashier);
 const [hidden]=(await db.query('SELECT status,requester_hidden_at FROM otp_requests WHERE id=$1',[id])).rows;
 assert.equal(hidden.status,'approved');
 assert(hidden.requester_hidden_at);
 assert.equal((await historyRow())?.status,'approved');
 assert(await hasLiveChat());

 // Reproduce a record hidden by the previous version.
 await db.query("UPDATE otp_requests SET status='cancelled' WHERE id=$1",[id]);
 assert(await hasLiveChat());
 await assert.rejects(call('/requests/history','GET',null,cashier),e=>e.status===403);
 await assert.rejects(call('/requests/'+id,'DELETE',{},cashier),e=>e.status===403);
 await call('/requests/'+id,'DELETE',{},line);
 assert.equal((await db.query('SELECT id FROM otp_requests WHERE id=$1',[id])).rows.length,0);
 assert.equal((await db.query('SELECT id FROM audit_log WHERE action=$1',['request.deleted:'+id])).rows.length,1);
});

test('manager can permanently delete OTP history for inclusive WIB dates only',async()=>{
 const session=async(username,password)=>(await call('/login','POST',{username,password},'')).headers.get('Set-Cookie').split(';')[0];
 const manager=await session('line-manager','line-manager-password');
 const staff=await session('managed-kasir','updated-self-service-password');
 const [source]=(await db.query('SELECT staff_id,account_id FROM otp_requests LIMIT 1')).rows;
 const dates=['2025-02-02T23:59:59+07:00','2025-02-03T00:00:00+07:00','2025-02-05T23:59:59+07:00','2025-02-06T00:00:00+07:00'];
 const ids=dates.map(()=>crypto.randomUUID());
 for(const [i,time] of dates.entries()){
  await db.query("INSERT INTO otp_requests(id,staff_id,account_id,status,created_at) VALUES($1,$2,$3,'expired',$4)",[ids[i],source.staff_id,source.account_id,time]);
 }
 const path='/requests/history',range={from:'2025-02-03',to:'2025-02-05'};
 await assert.rejects(call(path,'DELETE',range,staff),e=>e.status===403);
 await assert.rejects(call(path,'DELETE',{from:range.to,to:range.from},manager),e=>e.status===400);
 await assert.rejects(call(path,'DELETE',{from:'2025-02-30',to:'2025-03-01'},manager),e=>e.status===400);
 assert.deepEqual(await (await call(path,'DELETE',range,manager)).json(),{ok:true,deleted:2});
 assert.deepEqual(await (await call(path,'DELETE',range,manager)).json(),{ok:true,deleted:0});
 const remaining=(await db.query('SELECT id FROM otp_requests WHERE id=ANY($1::uuid[])',[ids])).rows.map(r=>r.id);
 assert.deepEqual(remaining.sort(),[ids[0],ids[3]].sort());
 assert.equal((await db.query("SELECT id FROM audit_log WHERE action='request.deleted-range:2025-02-03:2025-02-05:2'")).rows.length,1);
});

test('Control Center saves independent menu switches and only managers can change them',async()=>{
 await db.query('DELETE FROM login_limits');
 const session=async(username,password)=>(await call('/login','POST',{username,password},'')).headers.get('Set-Cookie').split(';')[0];
 const captain=await session('owner','owner-test-password');
 const line=await session('line-manager','line-manager-password');
 const cashier=await session('managed-kasir','updated-self-service-password');
 const entry={role:'KASIR',menu:'dashboard',enabled:true};
 await assert.rejects(call('/menu-visibility','PUT',entry,cashier),e=>e.status===403);
 await assert.rejects(call('/menu-visibility','PUT',{...entry,menu:'unknown'},captain),e=>e.status===400);
 await call('/menu-visibility','PUT',entry,captain);
 await call('/menu-visibility','PUT',{role:'KASIR',menu:'attendance',enabled:false},line);
 const {menuVisibility}=await (await call('/state','GET',null,cashier)).json();
 assert.deepEqual(menuVisibility,{'KASIR:dashboard':true,'KASIR:attendance':false});
 await assert.rejects(call('/recap?from=2026-11-21&to=2026-11-21','GET',null,cashier),e=>e.status===403);
 await db.query("UPDATE staff SET name='FAISAL SABARYANTO' WHERE id=$1",[owner.id]);
 await db.exec(await readFile(new URL('../migrations/20261121-master-admin.sql',import.meta.url),'utf8'));
 await call('/menu-visibility','PUT',{role:'KAPTEN KASIR',menu:'control-center',enabled:false},line);
 await call('/menu-visibility','PUT',{role:'CS LINE',menu:'control-center',enabled:false},captain);
 await assert.rejects(call('/menu-visibility','PUT',entry,line),e=>e.status===403);
 const state=await (await call('/state','GET',null,captain)).json();
 assert.equal(state.isMasterAdmin,true);
 assert.equal(state.menuVisibility['KAPTEN KASIR:control-center'],false);
 assert.equal(state.menuVisibility._masterAdminId,undefined);
});

test('Kumpulan PK shares categorized notes and records the authenticated author and editor',async()=>{
 await db.query('DELETE FROM login_limits');
 const session=async(username,password)=>(await call('/login','POST',{username,password},'')).headers.get('Set-Cookie').split(';')[0];
 const captain=await session('owner','owner-test-password');
 const lc=await session('managed-lc','updated-self-service-password');
 const cashier=await session('managed-kasir','updated-self-service-password');
 await assert.rejects(call('/pk','GET',null,cashier),e=>e.status===403);
 await assert.rejects(call('/menu-visibility','PUT',{role:'KASIR',menu:'pk',enabled:true},cashier),e=>e.status===403);
 await call('/menu-visibility','PUT',{role:'KASIR',menu:'control-center',enabled:true},captain);
 await call('/menu-visibility','PUT',{role:'KASIR',menu:'pk',enabled:true},cashier);
 assert.deepEqual((await (await call('/pk','GET',null,cashier)).json()).notes,[]);
 await call('/menu-visibility','PUT',{role:'KASIR',menu:'pk',enabled:false},captain);
 await call('/menu-visibility','PUT',{role:'KASIR',menu:'control-center',enabled:false},captain);
 const category=await (await call('/pk/categories','POST',{name:'Contoh PK'},lc)).json();
 const note=await (await call('/pk','POST',{category_id:category.id,title:'Contoh',body:'aku sayang kamu\nBaris kedua',created_by_name:'Palsu'},lc)).json();
 assert.equal(note.created_by_name,'Managed LC');
 const updated=await (await call('/pk/'+note.id,'PUT',{category_id:category.id,title:'Judul baru',body:note.body},captain)).json();
 assert.equal(updated.created_by_name,'Managed LC');
 assert.equal(updated.edited_by_name,'FAISAL SABARYANTO');
 const data=await (await call('/pk','GET',null,lc)).json();
 assert.deepEqual(data,{categories:[category],notes:[updated]});
 const categoryPath='/pk/categories/'+category.id;
 const permission={role:'KAPTEN KASIR',menu:'pk-category-delete'};
 await assert.rejects(call(categoryPath,'DELETE',{},lc),e=>e.status===403);
 await call('/menu-visibility','PUT',{role:'KASIR',menu:'pk',enabled:true},captain);
 await assert.rejects(call(categoryPath,'DELETE',{},cashier),e=>e.status===403);
 const cashierPermission={...permission,role:'KASIR'};
 const lcPermission={...permission,role:'CS LC'};
 await assert.rejects(call('/menu-visibility','PUT',{...cashierPermission,enabled:true},cashier),e=>e.status===403);
 await call('/menu-visibility','PUT',{...cashierPermission,enabled:true},captain);
 await call('/menu-visibility','PUT',{...lcPermission,enabled:true},captain);
 for(const [token,name] of [[cashier,'Kategori Kasir'],[lc,'Kategori CS LC']]){
  const empty=await (await call('/pk/categories','POST',{name},captain)).json();
  await call('/pk/categories/'+empty.id,'DELETE',{},token);
 }
 await call('/menu-visibility','PUT',{...cashierPermission,enabled:false},captain);
 await call('/menu-visibility','PUT',{...lcPermission,enabled:false},captain);
 await assert.rejects(call(categoryPath,'DELETE',{},cashier),e=>e.status===403);
 await assert.rejects(call(categoryPath,'DELETE',{},lc),e=>e.status===403);
 await call('/menu-visibility','PUT',{role:'KASIR',menu:'pk',enabled:false},captain);
 await call('/menu-visibility','PUT',{...permission,enabled:false},captain);
 await assert.rejects(call(categoryPath,'DELETE',{},captain),e=>e.status===403);
 await call('/menu-visibility','PUT',{...permission,enabled:true},captain);
 await assert.rejects(call(categoryPath,'DELETE',{},captain),e=>e.status===409);
 await call('/pk/'+note.id,'DELETE',{},lc);
 await call(categoryPath,'DELETE',{},captain);
 await assert.rejects(call(categoryPath,'DELETE',{},captain),e=>e.status===404);
 assert.deepEqual((await (await call('/pk','GET',null,captain)).json()).categories,[]);
 assert.deepEqual((await (await call('/pk','GET',null,captain)).json()).notes,[]);
});

test('maintenance is limited to daily activity; permanent purge respects cutoff, count and dependencies',async()=>{
 const before='2020-01-02';
 const cashier=(await call('/login','POST',{username:'managed-kasir',password:'updated-self-service-password'},'')).headers.get('Set-Cookie').split(';')[0];
 const manager=(await call('/login','POST',{username:'managed-line',password:'1'},'')).headers.get('Set-Cookie').split(';')[0];
 const oldShift=crypto.randomUUID(),unreferenced=crypto.randomUUID(),oldCategory=crypto.randomUUID(),oldReq=crypto.randomUUID(),oldAudit=crypto.randomUUID(),oldAtt=crypto.randomUUID();
 await db.query("INSERT INTO shifts(id,name,start_time,end_time,active) VALUES($1,'Unused old shift','09:00','17:00',false)",[oldShift]);
 await db.query("INSERT INTO categories(id,name,deleted_at) VALUES($1,'Unused old category',now())",[oldCategory]);
 await db.query("INSERT INTO otp_accounts(id,label,category_id,secret_encrypted,active) VALUES($1,'Unused old OTP',$2,'test-secret',false)",[unreferenced,oldCategory]);
 await db.query("INSERT INTO otp_requests(id,staff_id,account_id,status,created_at,expires_at) VALUES($1,$2,$3,'expired','2019-01-01','2019-01-01')",[oldReq,member.id,account.id]);
 await db.query("INSERT INTO audit_log(id,staff_id,action,created_at) VALUES($1,$2,$3,'2019-01-01')",[oldAudit,member.id,'otp.viewed:'+oldReq]);
 await db.query("INSERT INTO attendance(id,staff_id,shift_id,work_date,clock_in) VALUES($1,$2,$3,'2019-01-01','2019-01-01')",[oldAtt,member.id,member.shift_id]);
 await db.query("INSERT INTO sessions VALUES('expired-maintenance-fixture',$1,'2019-01-01')",[member.id]);
 await db.query("INSERT INTO login_limits(key,window_start) VALUES('stale-maintenance-fixture','2019-01-01')");
 const oldLeave=crypto.randomUUID();
 await db.query("INSERT INTO staff_leaves(id,staff_id,start_date,end_date,created_by,cancelled_at) VALUES($1,$2,'2019-01-01','2019-01-03',$2,'2019-01-01')",[oldLeave,member.id]);
 const preview=async()=>await(await call('/data-management?before='+before,'GET',null,manager)).json();
 await assert.rejects(call('/data-management?before='+before,'GET',null,cashier),/Akses khusus/);
 const freshAudit=crypto.randomUUID();await db.query("INSERT INTO audit_log(id,staff_id,action,created_at) VALUES($1,$2,'general.fixture',$3)",[freshAudit,member.id,new Date(Date.now()-1000).toISOString()]);
 const first=await preview();assert.deepEqual(first.scopes.map(s=>s.id),['requests','recap','leaves','permissions','audit']);assert.deepEqual(first.inventory,[]);assert.equal(first.archivedStaff,null);
 const eligible=(data,id)=>data.scopes.find(s=>s.id===id).eligible;
 const del=async id=>{const fresh=await preview();return await(await call('/data-management/'+id,'DELETE',{before,confirm:true,expected:eligible(fresh,id),auditBefore:fresh.auditBefore},manager)).json();};
 assert(eligible(first,'requests')>=1);assert(eligible(first,'recap')>=1);
 await assert.rejects(call('/data-management/requests','DELETE',{before,confirm:false,expected:eligible(first,'requests')},manager),/konfirmasi/);
 await assert.rejects(call('/data-management/requests','DELETE',{before,confirm:true,expected:eligible(first,'requests')+1},manager),/Jumlah data berubah/);
 assert.equal((await db.query('SELECT id FROM otp_requests WHERE id=$1',[oldReq])).rows.length,1);
 await assert.rejects(call('/data-management/requests','DELETE',{before,confirm:true,expected:1},cashier),/Akses khusus/);
 for(const excluded of ['staff','whitelist','sessions','login-limits','inactive-accounts','archived-categories','inactive-shifts','pk_notes','app_setup','dashboard_background']){
  await assert.rejects(call('/data-management/'+excluded,'DELETE',{before,confirm:true,expected:1},manager),e=>e.status===404&&/tidak dapat dihapus/.test(e.message));
 }
 // Referenced marker is never eligible while its request exists.
 const auditBefore=eligible(first,'audit');assert(auditBefore>=0);
 if(auditBefore>0)await del('audit');
 assert.equal((await db.query('SELECT id FROM audit_log WHERE id=$1',[freshAudit])).rows.length,0);
 assert.equal((await db.query('SELECT id FROM audit_log WHERE id=$1',[oldAudit])).rows.length,1);
 assert((await del('requests')).deleted>=1);
 assert.equal((await db.query('SELECT id FROM otp_requests WHERE id=$1',[oldReq])).rows.length,0);
 assert((await del('audit')).deleted>=1);
 assert.equal((await db.query('SELECT id FROM audit_log WHERE id=$1',[oldAudit])).rows.length,0);
 assert((await del('recap')).deleted>=1);
 assert.equal((await db.query('SELECT id FROM attendance WHERE id=$1',[oldAtt])).rows.length,0);
 assert((await del('leaves')).deleted>=1);
 assert.equal((await db.query('SELECT id FROM staff_leaves WHERE id=$1',[oldLeave])).rows.length,0);
 assert.equal((await db.query("SELECT token_hash FROM sessions WHERE token_hash='expired-maintenance-fixture'")).rows.length,1);
 assert.equal((await db.query("SELECT key FROM login_limits WHERE key='stale-maintenance-fixture'")).rows.length,1);
 assert(await call('/state','GET',null,manager));
 assert.equal((await db.query('SELECT id FROM otp_accounts WHERE id=$1',[unreferenced])).rows.length,1);
 assert.equal((await db.query('SELECT id FROM categories WHERE id=$1',[oldCategory])).rows.length,1);
 assert.equal((await db.query('SELECT id FROM shifts WHERE id=$1',[oldShift])).rows.length,1);
});

test('shared background only managers can change; authenticated staff see metadata and range media; reset retains no file',async()=>{
 const login=async(username,password)=>(await call('/login','POST',{username,password},'')).headers.get('Set-Cookie').split(';')[0];
 const manager=await login('managed-line','1'),cashier=await login('managed-kasir','updated-self-service-password');
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO2+F9kAAAAASUVORK5CYII=','base64');
 const upload=(bytes=png,cookie=manager,type='image/png',origin='https://dashboard.test',headers={})=>api(new Request('https://dashboard.test/api/background/upload',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':type,'X-Background-Name':'preview.png','X-Background-Opacity':'60','X-Background-Brightness':'85',...headers},body:bytes}),env,sql);
 await assert.rejects(call('/background','GET',undefined,''),e=>e.status===401);
 await assert.rejects(upload(png,cashier),e=>e.status===403);
 await assert.rejects(upload(png,manager,'image/png','https://evil.test'),e=>e.status===403);
 await assert.rejects(upload(png,manager,'image/svg+xml'),e=>e.status===415);
 await assert.rejects(upload(Buffer.from('not png')),e=>e.status===415);
 await assert.rejects(upload(png,manager,'image/png','https://dashboard.test',{'Content-Length':String(5*1024*1024+1)}),e=>e.status===413);
 await assert.rejects(upload(Buffer.alloc(5*1024*1024+1)),e=>e.status===413);
 const meta=(await(await upload()).json()).background;
 assert.equal(meta.preset,'custom');assert.equal(meta.byteSize,png.length);assert.equal(meta.opacity,60);assert.equal(meta.mimeType,'image/png');assert(meta.mediaId);
 const staffMeta=(await(await call('/background','GET',undefined,cashier)).json()).background;
 assert.deepEqual(staffMeta,meta);
 const state=await(await call('/state','GET',undefined,cashier)).json();assert.deepEqual(state.background,meta);assert(!JSON.stringify(state).includes('media_data'));
 const sync=await(await call('/requests/sync','GET',undefined,cashier)).json();assert.deepEqual(sync.background,meta);
 const pathname='/background/media/'+meta.mediaId;
 const media=(method='GET',headers={},cookie=cashier)=>api(new Request('https://dashboard.test/api'+pathname,{method,headers:{Cookie:cookie,...headers}}),env,sql);
 await assert.rejects(media('GET',{},''),e=>e.status===401);
 const file=await media();assert.equal(file.headers.get('Content-Type'),'image/png');assert.match(file.headers.get('Cache-Control'),/immutable/);assert.deepEqual(Buffer.from(await file.arrayBuffer()),png);
 const partial=await media('GET',{Range:'bytes=2-7'});assert.equal(partial.status,206);assert.equal(partial.headers.get('Content-Range'),`bytes 2-7/${png.length}`);assert.deepEqual(Buffer.from(await partial.arrayBuffer()),png.subarray(2,8));
 const tail=await media('GET',{Range:'bytes=-4'});assert.deepEqual(Buffer.from(await tail.arrayBuffer()),png.subarray(-4));
 assert.equal((await media('GET',{Range:'bytes=9999-'})).status,416);
 assert.equal((await media('HEAD')).headers.get('Content-Length'),String(png.length));
 assert.equal((await media('GET',{'If-None-Match':file.headers.get('ETag')})).status,304);
 await assert.rejects(call('/background','PUT',{opacity:12,brightness:33},cashier),e=>e.status===403);
 await assert.rejects(call('/background','PUT',{opacity:101,brightness:33},manager),e=>e.status===400);
 const adjusted=(await(await call('/background','PUT',{opacity:12,brightness:33},manager)).json()).background;
 assert.equal(adjusted.mediaId,meta.mediaId);assert(adjusted.revision>meta.revision);assert.equal(adjusted.opacity,12);
 const changed=await(await call('/requests/sync?version='+sync.version,'GET',undefined,cashier)).json();assert.deepEqual(changed.background,adjusted);
 assert.deepEqual(Buffer.from(await (await media()).arrayBuffer()),png);
 // Preset selection is global, role-validated, preserves the uploaded file, and
 // changes the versioned request-sync metadata without transferring media.
 const caption=await login('owner','owner-test-password');
 const lc=await login('managed-lc','updated-self-service-password');
 const select=(preset,cookie=manager)=>call('/background','PUT',{preset,opacity:65,brightness:85},cookie);
 await assert.rejects(select('christmas',cashier),e=>e.status===403);
 await assert.rejects(select('christmas',lc),e=>e.status===403);
 await assert.rejects(select('unknown-theme'),e=>e.status===400);
 let lastVersion=changed.version;
 for(const preset of ['christmas','new-year','lunar-new-year','eid','independence','classic','custom']){
  const chosen=(await(await select(preset,preset==='eid'?caption:manager)).json()).background;
  assert.equal(chosen.preset,preset);assert.equal(chosen.mediaId,meta.mediaId);
  const publicTheme=await(await call('/auth-theme','GET',undefined,'')).json();
  assert.deepEqual(publicTheme,{theme:{preset:preset==='custom'?'classic':preset,opacity:chosen.opacity,brightness:chosen.brightness}});
  await assert.rejects(call('/background','GET',undefined,''),e=>e.status===401);
  assert.deepEqual((await(await call('/background','GET',undefined,cashier)).json()).background,chosen);
  const update=await(await call('/requests/sync?version='+lastVersion,'GET',undefined,lc)).json();
  assert.equal(update.background.preset,preset);assert.notEqual(update.version,lastVersion);lastVersion=update.version;
  assert.deepEqual((await(await call('/state','GET',undefined,cashier)).json()).background,chosen);
 }
 assert.deepEqual(Buffer.from(await(await media()).arrayBuffer()),png);
 const festival=(await(await select('christmas')).json()).background;
 assert.equal((await(await call('/background','PUT',{opacity:70,brightness:75},manager)).json()).background.preset,'christmas');
 assert.equal(festival.mediaId,meta.mediaId);
 // Replacement changes the media version without keeping old files.
 const replaced=(await(await upload()).json()).background;assert.notEqual(replaced.mediaId,meta.mediaId);
 assert.equal((await db.query('SELECT count(*)::integer AS n FROM dashboard_background')).rows[0].n,1);
 await assert.rejects(media(),e=>e.status===404);
 await assert.rejects(call('/background','DELETE',{},cashier),e=>e.status===403);
 const reset=(await(await call('/background','DELETE',{},manager)).json()).background;assert.equal(reset.preset,'classic');assert.equal(reset.mediaId,null);assert.equal(reset.byteSize,0);assert(reset.revision>replaced.revision);
 assert.equal((await db.query('SELECT media_data FROM dashboard_background')).rows[0].media_data,null);
});

test('theme scheduling uses WIB, keeps future schedules, activates at database time, and respects roles',async()=>{
 const login=async(username,password)=>(await call('/login','POST',{username,password},'')).headers.get('Set-Cookie').split(';')[0];
 const manager=await login('managed-line','1'),captain=await login('owner','owner-test-password'),cashier=await login('managed-kasir','updated-self-service-password'),lc=await login('managed-lc','updated-self-service-password');
 const start=Date.now(),at=mins=>new Date(start+7*3600000+mins*60000).toISOString().slice(0,16);
 const data=(preset,localDateTime)=>({preset,localDateTime,opacity:77,brightness:93});
 const get=async(cookie=cashier)=>(await(await call('/background','GET',undefined,cookie)).json()).background;
 const add=async(body,cookie=manager)=>(await(await call('/background/schedules','POST',body,cookie)).json()).background;
 await assert.rejects(add(data('eid',at(120)),cashier),e=>e.status===403);
 await assert.rejects(add(data('eid',at(120)),lc),e=>e.status===403);
 await assert.rejects(add(data('eid','2025-02-31T08:00')),e=>e.status===400);
 await assert.rejects(add(data('eid',at(-20))),e=>e.status===400);
 await assert.rejects(add(data('custom',at(140))),e=>e.status===400);
 const base=await get(),first=await add(data('christmas',at(120)));
 assert.equal(first.preset,base.preset);assert.equal(first.schedules.length,1);assert(first.revision>base.revision);
 assert.equal(first.schedules[0].activateAt,new Date(at(120)+':00+07:00').toISOString());
 const second=await add(data('new-year',at(180)),captain);assert.equal(second.schedules.length,2);
 await assert.rejects(add(data('eid',at(180))),e=>e.status===409);
 const third=await add(data('eid',at(240)));assert.equal(third.schedules.length,3);
 const thirdId=third.schedules.at(-1).id;
 await assert.rejects(call('/background/schedules/'+thirdId,'DELETE',{},cashier),e=>e.status===403);
 const canceled=(await(await call('/background/schedules/'+thirdId,'DELETE',{},manager)).json()).background;
 assert.equal(canceled.schedules.length,2);
 const manual=(await(await call('/background','PUT',{preset:'classic',opacity:66,brightness:88},manager)).json()).background;
 assert.equal(manual.preset,'classic');assert.equal(manual.schedules.length,2);
 const version=(await(await call('/requests/sync','GET',undefined,cashier)).json()).version;
 // Simulate the database clock passing a due time without changing production data.
 const [a,b]=manual.schedules;
 await db.query("UPDATE dashboard_background SET theme_schedule=jsonb_set(theme_schedule,'{0,activateAt}',to_jsonb($1::text))",[new Date(Date.now()-120000).toISOString()]);
 const activated=await get();assert.equal(activated.preset,'christmas');assert.equal(activated.opacity,77);assert.equal(activated.brightness,93);assert.equal(activated.lastActivation.id,a.id);assert.equal(activated.schedules.length,1);assert(activated.revision>manual.revision);
 const synced=await(await call('/requests/sync?version='+version,'GET',undefined,cashier)).json();
 assert.equal(synced.background.preset,'christmas');assert.notEqual(synced.version,version);
 assert.equal((await(await call('/state','GET',undefined,lc)).json()).background.preset,'christmas');
 assert.deepEqual((await(await call('/auth-theme','GET',undefined,'')).json()).theme,{preset:'christmas',opacity:77,brightness:93});
 await assert.rejects(call('/background/schedules/'+a.id,'DELETE',{},manager),e=>e.status===404);
 await db.query("UPDATE dashboard_background SET theme_schedule=jsonb_set(theme_schedule,'{1,activateAt}',to_jsonb($1::text))",[new Date(Date.now()-30000).toISOString()]);
 const latest=await get();assert.equal(latest.preset,'new-year');assert(latest.revision>activated.revision);assert.equal(latest.schedules.length,0);
 // A new schedule must not revert the effective theme, even if old schedules are pruned.
 const afterAdd=await add(data('independence',at(300)));assert.equal(afterAdd.preset,'new-year');assert(afterAdd.revision>latest.revision);
 const now=(await(await call('/background','PUT',{preset:'eid',opacity:60,brightness:85},manager)).json()).background;
 assert.equal(now.preset,'eid');assert.equal(now.schedules.length,1);assert.equal(now.lastActivation,null);
 await call('/background/schedules/'+now.schedules[0].id,'DELETE',{},manager);
 await call('/background','DELETE',{},manager);
});

test('schedule JSON is sent as text to prepared PostgreSQL statements, for insert and conflict update',async()=>{
 const cookie=(await call('/login','POST',{username:'owner',password:'owner-test-password'},'')).headers.get('Set-Cookie').split(';')[0];
 const original=sql.query;let verified=0;
 // The production driver uses the server's inferred parameter type to choose
 // its serializer; JSONB would double-encode our already serialized string.
 sql.query=(q,params=[])=>{
  if(q.includes('INSERT INTO dashboard_background(singleton,theme_schedule)')){
   return {async then(resolve,reject){
    try{
     const description=await db.describeQuery(q);
     assert.equal(description.queryParams[0].dataTypeID,25,'schedule parameter must be PostgreSQL text, not jsonb');
     assert(Array.isArray(JSON.parse(params[0])));verified++;
     resolve((await db.query(q,params)).rows);
    }catch(e){reject(e);}
   }};
  }
  return original(q,params);
 };
 try{
  await db.query('DELETE FROM dashboard_background');
  const at=mins=>new Date(Date.now()+7*3600000+mins*60000).toISOString().slice(0,16);
  for(const [preset,offset] of [['new-year',120],['eid',180]]){
   const response=await call('/background/schedules','POST',{preset,localDateTime:at(offset),opacity:65,brightness:85},cookie);
   assert.equal(response.status,200);
  }
  const meta=(await(await call('/background','GET',undefined,cookie)).json()).background;
  assert.equal(verified,2);assert.equal(meta.schedules.length,2);
  assert.deepEqual(meta.schedules.map(s=>s.preset),['new-year','eid']);
 }finally{sql.query=original;await db.query('DELETE FROM dashboard_background');}
});

test('QR recovery restores only unreadable existing secrets, preserves IDs and permissions, blocks working accounts and duplicate matches',async()=>{
 const category=(await db.query('SELECT id FROM categories WHERE deleted_at IS NULL LIMIT 1')).rows[0].id;
 const staff=(await db.query("SELECT id,name FROM staff WHERE active=true AND role='KASIR' LIMIT 1")).rows[0];
 const id=crypto.randomUUID(),workingId=crypto.randomUUID(),ownerName=staff.name;
 const token=crypto.randomUUID();await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')",[await sha(token),staff.id]);const cashierCookie='__Host-wdbos='+token;
 const captain=(await db.query("SELECT id FROM staff WHERE active=true AND role='KAPTEN KASIR' LIMIT 1")).rows[0];const managerToken=crypto.randomUUID();await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')",[await sha(managerToken),captain.id]);const managerCookie='__Host-wdbos='+managerToken;
 const recover=(b,cookie=managerCookie)=>call('/accounts/recover','POST',b,cookie);
 const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',different='JBSWY3DPEHPK3PXP',oldKey=b64(new Uint8Array(32).fill(13));
 const label='Recovery Example',issuer='Local test';
 const oldCipher=await encrypt(secret,oldKey),workingCipher=await encrypt(secret,env.OTP_ENCRYPTION_KEY);
 await db.query('INSERT INTO otp_accounts(id,label,issuer,owner_id,category_id,secret_encrypted,algorithm,digits,period,audience) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id,label,issuer,staff.id,category,oldCipher,'SHA-1',6,30,'owner']);
 await db.query('INSERT INTO otp_accounts(id,label,issuer,owner_id,category_id,secret_encrypted,algorithm,digits,period,audience) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[workingId,label+' working',issuer,staff.id,category,workingCipher,'SHA-1',6,30,'owner']);
 const entry={id,label,issuer,owner_name:ownerName,secret,algorithm:'SHA-1',digits:6,period:30};
 const body={confirmed:true,accounts:[entry]};
 await assert.rejects(recover(body,cashierCookie),/Akses khusus/);
 await assert.rejects(recover({...body,confirmed:false}),/Konfirmasi/);
 const mismatched=await(await recover({confirmed:true,accounts:[{...entry,owner_name:'wrong'}]})).json();
 assert.equal(mismatched.results[0].status,'mismatch');
 assert.equal((await db.query('SELECT secret_encrypted FROM otp_accounts WHERE id=$1',[id])).rows[0].secret_encrypted,oldCipher);
 const count=(await db.query('SELECT count(*)::int n FROM otp_accounts')).rows[0].n;
 const result=await(await recover(body)).json();
 assert.deepEqual(result.results,[{id,status:'restored'}]);assert(!JSON.stringify(result).includes(secret));
 const record=(await db.query('SELECT * FROM otp_accounts WHERE id=$1',[id])).rows[0];
 assert.equal(await decrypt(record.secret_encrypted,env.OTP_ENCRYPTION_KEY),secret);assert.equal(record.owner_id,staff.id);assert.equal(record.category_id,category);
 assert.equal((await db.query('SELECT count(*)::int n FROM otp_accounts')).rows[0].n,count);
 assert.equal((await(await recover(body)).json()).results[0].status,'already');
 assert.equal((await(await recover({confirmed:true,accounts:[{...entry,id:workingId,label:label+' working',secret:different}]})).json()).results[0].status,'conflict');
 assert.equal((await db.query('SELECT secret_encrypted FROM otp_accounts WHERE id=$1',[workingId])).rows[0].secret_encrypted,workingCipher);
 const live=await(await call('/accounts/live-codes','POST',{ids:[id]},managerCookie)).json();assert.match(live.codes[0].code,/^\d{6}$/);
});

test('managers including Master Admin can change only their own active shift without losing session or attendance',async()=>{
 const [pagi,malam]=[crypto.randomUUID(),crypto.randomUUID()];
 const disabled=crypto.randomUUID();
 await db.query("INSERT INTO shifts(id,name,start_time,end_time,active) VALUES($1,'Self shift pagi','07:45','19:45',true),($2,'Self shift malam','19:45','07:45',true),($3,'Self shift nonaktif','07:45','19:45',false)",[pagi,malam,disabled]);
 const fixture=async(role)=>{
  const id=crypto.randomUUID(),token=crypto.randomUUID(),username='self-'+id.slice(0,8),hash=await passwordHash('self-test-123');
  await db.query('INSERT INTO staff(id,name,username,password_hash,role,shift_id) VALUES($1,$2,$3,$4,$5,$6)',[id,username,username,hash,role,pagi]);
  await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 hour')",[await sha(token),id]);
  return {id,cookie:'__Host-wdbos='+token,username,hash};
 };
 const captain=await fixture('KAPTEN KASIR'),line=await fixture('CS LINE'),regular=await fixture('CS LC');
 const [setup]=(await db.query('SELECT menu_visibility FROM app_setup WHERE singleton')).rows;
 await db.query("UPDATE app_setup SET menu_visibility=COALESCE(menu_visibility,'{}'::jsonb)||jsonb_build_object('_masterAdminId',$1::text) WHERE singleton",[captain.id]);
 try{
  for(const actor of [captain,line]){
   const att=crypto.randomUUID();await db.query('INSERT INTO attendance(id,staff_id,shift_id,work_date) VALUES($1,$2,$3,current_date)',[att,actor.id,pagi]);
   const path='/staff/'+actor.id;
   const before=(await db.query('SELECT * FROM attendance WHERE id=$1',[att])).rows[0];
   await assert.rejects(call(path,'PUT',{shift_id:malam,role:'KASIR'},actor.cookie),/shift aktif saja/);
   await assert.rejects(call(path,'PUT',{shift_id:malam,active:false},actor.cookie),/shift aktif saja/);
   await assert.rejects(call(path,'PUT',{shift_id:malam,password:'new'},actor.cookie),/shift aktif saja/);
   await assert.rejects(call(path,'PUT',{shift_id:disabled},actor.cookie),/nonaktif/);
   await assert.rejects(call(path,'PUT',{shift_id:crypto.randomUUID()},actor.cookie),/tidak tersedia/);
   await assert.rejects(call(path,'PUT',{shift_id:null},actor.cookie),/shift aktif saja/);
   assert.equal((await call(path,'PUT',{shift_id:malam},actor.cookie)).status,200);
   const [after]=(await db.query('SELECT * FROM staff WHERE id=$1',[actor.id])).rows;
   assert.equal(after.shift_id,malam);assert.equal(after.username,actor.username);assert.equal(after.password_hash,actor.hash);assert.equal(after.active,true);assert.equal(after.role,actor===captain?'KAPTEN KASIR':'CS LINE');
   assert.deepEqual((await db.query('SELECT * FROM attendance WHERE id=$1',[att])).rows[0],before);
   const state=await(await call('/state','GET',null,actor.cookie)).json();assert.equal(state.user.shift_id,malam);assert.equal(state.staff.find(s=>s.id===actor.id).shift_id,malam);
   assert.equal((await db.query('SELECT count(*)::int AS n FROM audit_log WHERE staff_id=$1 AND action=$2',[actor.id,'staff.shift_self_updated:'+actor.id])).rows[0].n,1);
  }
  await assert.rejects(call('/staff/'+captain.id,'PUT',{role:'KAPTEN KASIR',shift_id:pagi,active:true},line.cookie),/Admin Master/);
  await assert.rejects(call('/staff/'+regular.id,'PUT',{shift_id:malam},regular.cookie),/Akses khusus/);
  await assert.rejects(call('/staff/'+line.id,'PUT',{shift_id:pagi},regular.cookie),/Akses khusus/);
  await db.query('INSERT INTO staff_leaves(id,staff_id,start_date,end_date,created_by) VALUES($1,$2,current_date,current_date+1,$2)',[crypto.randomUUID(),line.id]);
  await assert.rejects(call('/staff/'+line.id,'PUT',{shift_id:pagi},line.cookie),/sedang cuti/);
 }finally{await db.query('UPDATE app_setup SET menu_visibility=$1::jsonb WHERE singleton',[JSON.stringify(setup.menu_visibility)]);}
});
