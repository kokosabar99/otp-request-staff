import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {api} from '../server/worker.js';
import {sha} from '../server/security.js';
import {schemaClient} from '../server/db-schema.js';
import {permissionSeconds,formatPermissionSeconds} from '../public/permission-clock.js';

let db,sql;
const people={};
const roles={captain:'KAPTEN KASIR',line:'CS LINE',a:'KASIR',b:'KASIR',lc:'CS LC',lc2:'CS LC'};
const migration=new URL('../migrations/20261223-staff-permissions.sql',import.meta.url);
const dailyMigration=new URL('../migrations/20261223-staff-permission-daily-limit.sql',import.meta.url);
const call=async(who,path,method='GET',body)=>{
 const headers={Origin:'https://dashboard.test',...(body?{'Content-Type':'application/json'}:{}),...(who?{Cookie:'__Host-wdbos='+people[who].token}:{})};
 const response=await api(new Request('https://dashboard.test/api/permissions'+path,{method,headers,body:body?JSON.stringify(body):undefined}),{},sql);
 return response.json();
};
before(async()=>{
 db=new PGlite();
 await db.exec('CREATE SCHEMA otp_dashboard; SET search_path TO otp_dashboard,public;');
 await db.exec(await readFile(new URL('../schema.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(migration,'utf8')); // Migration must be idempotent on a fresh schema.
 await db.exec(await readFile(dailyMigration,'utf8'));
 await db.exec(await readFile(new URL('../migrations/20261223-staff-permission-history-delete.sql',import.meta.url),'utf8'));
 const raw={query(q,params=[]){return {q,params,then(resolve,reject){return db.query(q,params).then(r=>r.rows).then(resolve,reject)}}},transaction(queries){return db.transaction(async tx=>{const results=[];for(const {q,params} of queries)results.push((await tx.query(q,params)).rows);return results;});}};
 sql=schemaClient(raw,'otp_dashboard');
 for(const [who,role] of Object.entries(roles)){
  const id=crypto.randomUUID(),token='test-session-'+who;
  people[who]={id,token};
  await db.query('INSERT INTO staff(id,name,username,password_hash,role) VALUES($1,$2,$3,$4,$5)',[id,who,who,'unused',role]);
  await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 day')",[await sha(token),id]);
 }
});
after(async()=>db?.close());
test('permission API enforces login and role, seeds valid types and rules, and qualifies schema',async()=>{
 await assert.rejects(call(null,''),/login/);
 const staff=await call('a','');
 assert.deepEqual(staff.rules.map(r=>r.role),['KASIR']);
 assert.deepEqual(staff.types.map(t=>t.name),['Ambil makan','Merokok','Toilet']);
 assert.equal(staff.rules[0].max_concurrent,1);
 assert.equal(staff.rules[0].max_minutes,10);
 assert.equal(staff.rules[0].max_daily,4);
 assert.equal(staff.daily.used,0);
 assert.equal((await call('line','')).rules.length,4);
 await assert.rejects(call('a','/rules','PUT',{role:'KASIR',max_concurrent:4,max_minutes:4}),/Akses khusus/);
 await assert.rejects(call('lc','/types','POST',{name:'Dilarang'}),/Akses khusus/);
 await assert.rejects(call('captain','/rules','PUT',{role:'KASIR',max_concurrent:-1,max_minutes:4}),/Kuota/);
 await assert.rejects(call('line','/rules','PUT',{role:'KASIR',max_concurrent:1,max_minutes:0}),/Kuota/);
});
test('shared role quota, per-person unique active session, own return, overdue handling and manager closing',async()=>{
 const type=(await call('a','')).types[0];
 const results=await Promise.allSettled(['a','b'].map(who=>call(who,'/start','POST',{type_id:type.id})));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const winner=results[0].status==='fulfilled'?'a':'b',other=winner==='a'?'b':'a';
 const p=results.find(r=>r.status==='fulfilled').value.permission;
 assert.equal(p.staff_id,people[winner].id);
 assert.equal((await call(other,'')).active.length,1);
 assert.equal((await call(other,'')).active[0].staff_id,people[winner].id);
 assert.equal((await call(other,'')).rules[0].occupied,1);
 assert.equal((await call('captain','')).active.length,1);
 assert.equal((await call('captain','?scope=self')).active.length,1);
 await assert.rejects(call(winner,'/start','POST',{type_id:type.id}),/Kuota/);
 await assert.rejects(call(other,'/'+p.id+'/end','POST',{}),/tidak dapat diakses/);
 await db.query("UPDATE staff_permissions SET started_at=now()-interval '20 minutes' WHERE id=$1",[p.id]);
 assert.equal((await call(other,'')).rules[0].occupied,1);
 assert(permissionSeconds((await call(winner,'')).active[0]).overdue);
 await assert.rejects(call(other,'/start','POST',{type_id:type.id}),/Kuota/);
 await call('line','/rules','PUT',{role:'KASIR',max_concurrent:2,max_minutes:15});
 const second=(await call(other,'/start','POST',{type_id:type.id})).permission;
 assert.equal(second.max_minutes,15);
 assert.equal((await call(winner,'')).active[0].max_minutes,10);
 await call('captain','/rules','PUT',{role:'KASIR',max_concurrent:0,max_minutes:15});
 await call(winner,'/'+p.id+'/end','POST',{});
 const history=(await call(winner,'')).history[0];
 assert.equal(history.ended_by,people[winner].id);
 assert(permissionSeconds(history).overdue);
 await assert.rejects(call(winner,'/start','POST',{type_id:type.id}),/Kuota/);
 await call('line','/'+second.id+'/end','POST',{});
 assert.equal((await call(other,'')).history[0].ended_by,people.line.id);
 assert(!(await call(other,'')).history.some(r=>r.id===p.id));
 assert.equal((await call('captain','')).active.length,0);
 await assert.rejects(call(other,'/'+second.id+'/end','POST',{}),/tidak aktif/);
});
test('type creation, rename, disabling and migration preserve records and rules',async()=>{
 await call('line','/types','POST',{name:'Istirahat'});
 const type=(await call('captain','')).types.find(t=>t.name==='Istirahat');
 await assert.rejects(call('line','/types','POST',{name:' istirahat '}),/sudah digunakan/);
 await call('captain','/rules','PUT',{role:'KASIR',max_concurrent:2,max_minutes:12});
 const p=(await call('a','/start','POST',{type_id:type.id})).permission;
 await call('captain','/types/'+type.id,'PUT',{name:'Istirahat baru',active:false});
 assert(!(await call('b','')).types.some(t=>t.id===type.id));
 await assert.rejects(call('b','/start','POST',{type_id:type.id}),/jenis izin/);
 await call('a','/'+p.id+'/end','POST',{});
 assert.equal((await call('a','')).history.find(r=>r.id===p.id).type_name,'Istirahat');
 await db.exec(await readFile(migration,'utf8'));
 const state=await call('line','');
 assert.equal(state.types.find(t=>t.id===type.id).active,false);
 assert.equal(state.rules.find(r=>r.role==='KASIR').max_minutes,12);
 assert(state.history.some(r=>r.id===p.id));
});
test('timer uses persisted timestamps including time beyond an hour',()=>{
 const p={started_at:'2026-12-23T00:00:00Z',max_minutes:10};
 assert.deepEqual(permissionSeconds(p,Date.parse('2026-12-23T00:09:30Z')),{elapsed:570,remaining:30,overdue:false});
 assert.deepEqual(permissionSeconds(p,Date.parse('2026-12-23T00:11:00Z')),{elapsed:660,remaining:-60,overdue:true});
 assert.equal(formatPermissionSeconds(3661),'01:01:01');
});

test('daily quota is per individual, includes active permission, uses WIB midnight, enforces server limit and preserves settings',async()=>{
 const type=(await call('lc','')).types[0];
 await call('line','/rules','PUT',{role:'CS LC',max_concurrent:2,max_minutes:15,max_daily:4});
 await assert.rejects(call('lc','/rules','PUT',{role:'CS LC',max_concurrent:2,max_minutes:15,max_daily:99}),/Akses khusus/);
 await assert.rejects(call('line','/rules','PUT',{role:'CS LC',max_concurrent:2,max_minutes:15,max_daily:-1}),/jatah harian/);
 await assert.rejects(call('line','/rules','PUT',{role:'CS LC',max_concurrent:2,max_minutes:15,max_daily:1.5}),/jatah harian/);
 // Prior day entry, even one second before midnight, is not charged to today.
 await db.query(`INSERT INTO staff_permissions(id,staff_id,staff_name,role,type_id,type_name,max_minutes,started_at,ended_at,ended_by,ended_by_name)
 VALUES($1,$2,'lc','CS LC',$3,$4,15,(date_trunc('day',now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta')-interval '1 second',(date_trunc('day',now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta'),$2,'lc')`,[crypto.randomUUID(),people.lc.id,type.id,type.name]);
 assert.equal((await call('lc','')).daily.used,0);
 for(let i=1;i<=4;i++){
  const attempts=i===4?await Promise.allSettled([call('lc','/start','POST',{type_id:type.id}),call('lc','/start','POST',{type_id:type.id})]):[{status:'fulfilled',value:await call('lc','/start','POST',{type_id:type.id})}];
  assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
  const p=attempts.find(r=>r.status==='fulfilled').value.permission;
  assert.equal(p.max_minutes,15);
  assert.equal((await call('lc','')).daily.used,i);
  await call('lc','/'+p.id+'/end','POST',{});
 }
 await assert.rejects(call('lc','/start','POST',{type_id:type.id}),/Jatah izin harian Anda telah habis/);
 assert.equal((await call('lc2','')).daily.used,0);
 const other=(await call('lc2','/start','POST',{type_id:type.id})).permission;
 await call('lc2','/'+other.id+'/end','POST',{});
 // Quota settings update without the daily field (older frontend) must preserve it.
 await call('captain','/rules','PUT',{role:'CS LC',max_concurrent:1,max_minutes:15});
 assert.equal((await call('lc','')).rules[0].max_daily,4);
 // Lowering the limit does not remove history. Zero allows unlimited daily starts.
 await call('line','/rules','PUT',{role:'CS LC',max_concurrent:2,max_minutes:15,max_daily:0});
 const fifth=(await call('lc','/start','POST',{type_id:type.id})).permission;
 assert.equal((await call('lc','')).daily.used,5);
 await call('lc','/'+fifth.id+'/end','POST',{});
 await call('line','/rules','PUT',{role:'CS LC',max_concurrent:2,max_minutes:15,max_daily:1});
 await db.exec(await readFile(dailyMigration,'utf8'));
 assert.equal((await call('lc','')).rules[0].max_daily,1);
 // Simulate rollover: all prior permissions belong to yesterday; subsequent start is allowed.
 await db.query(`UPDATE staff_permissions SET started_at=(date_trunc('day',now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta')-interval '1 hour',ended_at=(date_trunc('day',now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta')-interval '45 minutes' WHERE staff_id=$1`,[people.lc.id]);
 assert.equal((await call('lc','')).daily.used,0);
 const next=(await call('lc','/start','POST',{type_id:type.id})).permission;
 await assert.rejects(call('lc','/start','POST',{type_id:type.id}),/Jatah izin harian/);
 await call('lc','/'+next.id+'/end','POST',{});
});

test('managers can remove completed histories permanently while daily allowance remains used',async()=>{
 const type=(await call('lc2','')).types[0];
 await call('captain','/rules','PUT',{role:'CS LC',max_concurrent:2,max_minutes:15,max_daily:10});
 const active=(await call('lc2','/start','POST',{type_id:type.id})).permission;
 await assert.rejects(call('lc2','/history'),/Akses khusus/);
 await assert.rejects(call('lc2','/history/'+active.id,'DELETE',{confirm:true}),/Akses khusus/);
 await assert.rejects(call('line','/history/'+active.id,'DELETE',{confirm:true}),/masih aktif/);
 assert(!(await call('line','/history')).rows.some(r=>r.id===active.id));
 await call('lc2','/'+active.id+'/end','POST',{});
 const used=(await call('lc2','')).daily.used;
 assert((await call('line','/history')).rows.some(r=>r.id===active.id));
 await assert.rejects(call('line','/history/'+active.id,'DELETE',{confirm:false}),/konfirmasi/);
 assert.equal((await call('line','/history/'+active.id,'DELETE',{confirm:true})).deleted,1);
 assert(!(await call('lc2','')).history.some(r=>r.id===active.id));
 assert(!(await call('line','/history')).rows.some(r=>r.id===active.id));
 assert.equal((await call('lc2','')).daily.used,used);
 await assert.rejects(call('line','/history/'+active.id,'DELETE',{confirm:true}),/tidak ditemukan/);
 await call('captain','/rules','PUT',{role:'CS LC',max_concurrent:2,max_minutes:15,max_daily:used});
 await assert.rejects(call('lc2','/start','POST',{type_id:type.id}),/Jatah izin harian/);
});

test('bulk cleanup deletes only completed permissions started before cutoff',async()=>{
 const type=(await call('b','')).types[0];
 const old=crypto.randomUUID(),active=crypto.randomUUID();
 await db.query("INSERT INTO staff_permissions(id,staff_id,staff_name,role,type_id,type_name,max_minutes,started_at,ended_at,ended_by,ended_by_name) VALUES($1,$2,'b','KASIR',$3,$4,15,'2019-01-01T00:00:00Z','2019-01-01T00:10:00Z',$2,'b')",[old,people.b.id,type.id,type.name]);
 await db.query("INSERT INTO staff_permissions(id,staff_id,staff_name,role,type_id,type_name,max_minutes,started_at) VALUES($1,$2,'b','KASIR',$3,$4,15,'2019-01-01T00:00:00Z')",[active,people.b.id,type.id,type.name]);
 const request=async(path,method='GET',body)=>{const res=await api(new Request('https://dashboard.test/api'+path,{method,headers:{Origin:'https://dashboard.test',Cookie:'__Host-wdbos='+people.captain.token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}),{},sql);return res.json();};
 const before='2020-01-01',inventory=await request('/data-management?before='+before);
 const scope=inventory.scopes.find(r=>r.id==='permissions');assert.equal(scope.eligible,1);
 assert.equal((await request('/data-management/permissions','DELETE',{before,expected:1,confirm:true})).deleted,1);
 assert(!(await call('captain','/history')).rows.some(r=>r.id===old));
 assert((await call('b','')).active.some(r=>r.id===active));
 await call('captain','/'+active+'/end','POST',{});
});

test('Control Center persists all new menu switches, protects manager-only roles, and active return remains available',async()=>{
 await db.query('INSERT INTO app_setup(singleton) VALUES(true) ON CONFLICT DO NOTHING');
 const req=async(who,path,method='GET',body)=>{
  const response=await api(new Request('https://dashboard.test/api'+path,{method,headers:{Origin:'https://dashboard.test',Cookie:'__Host-wdbos='+people[who].token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}),{},sql);
  return response.json();
 };
 await assert.rejects(req('b','/menu-visibility','PUT',{role:'KASIR',menu:'permission',enabled:false}),/Control Center/);
 for(const menu of ['permission','permission-management','background']){
  const role=menu==='permission'?'KASIR':'CS LINE';
  await req('captain','/menu-visibility','PUT',{role,menu,enabled:false});
  assert.equal((await req('line','/state')).menuVisibility[role+':'+menu],false);
 }
 for(const menu of ['permission-management','background'])await assert.rejects(req('captain','/menu-visibility','PUT',{role:'KASIR',menu,enabled:true}),/khusus/);
 const type=(await call('b','')).types[0];
 await call('captain','/rules','PUT',{role:'KASIR',max_concurrent:2,max_minutes:15,max_daily:0});
 await req('captain','/menu-visibility','PUT',{role:'KASIR',menu:'permission',enabled:true});
 const p=(await call('b','/start','POST',{type_id:type.id})).permission;
 await req('captain','/menu-visibility','PUT',{role:'KASIR',menu:'permission',enabled:false});
 const active=await req('b','/state');
 assert.equal(active.ownPermissionActive,true);assert.equal(active.menuVisibility['KASIR:permission'],false);
 await call('b','/'+p.id+'/end','POST',{});
 assert.equal((await req('b','/state')).ownPermissionActive,false);
});
