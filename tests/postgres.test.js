import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createPostgres,postgresConfig} from '../server/postgres.js';
import {schemaClient} from '../server/db-schema.js';
import {api} from '../server/worker.js';

const url='postgresql://postgres:test-only@db.example.com:5432/postgres?sslmode=disable';
test('Supabase adapter requires TLS even for a copied URL without secure flags and preserves SQL DATE',()=>{
 const config=postgresConfig(url);
 assert.equal(config.ssl.rejectUnauthorized,true);
 assert(!config.connectionString.includes('sslmode=disable'));
 assert.equal(config.types.getTypeParser(1082)('2026-12-22'),'2026-12-22');
 assert.throws(()=>postgresConfig('https://example.com'));
});

test('Supabase adapter executes lazy parameterized queries, transaction modes and rollback, and closes the connection',async()=>{
 const calls=[];
 class MockClient extends EventEmitter{
  async connect(){calls.push('connect');}
  async end(){calls.push('close');}
  async query(q,p){calls.push([q,p]);if(q==='BAD')throw Object.assign(new Error('test failure'),{code:'23505'});return {rows:[{q}]};}
 }
 const db=createPostgres(url,{ClientClass:MockClient});
 const sql=schemaClient(db,'otp_dashboard');
 const first=sql.query('SELECT * FROM staff WHERE id=$1',['test']);
 assert.deepEqual(calls,[]);
 const results=await sql.transaction([first,sql.query('SELECT * FROM shifts')],{isolationLevel:'Serializable',readOnly:true});
 assert.equal(results.length,2);
 assert.deepEqual(calls.slice(0,5),['connect',['BEGIN ISOLATION LEVEL SERIALIZABLE, READ ONLY',undefined],['SELECT * FROM "otp_dashboard".staff WHERE id=$1',['test']],['SELECT * FROM "otp_dashboard".shifts',[]],['COMMIT',undefined]]);
 await assert.rejects(sql.transaction([sql.query('BAD')]),{code:'23505'});
 assert.deepEqual(calls.at(-1),['ROLLBACK',undefined]);
 assert.deepEqual(await sql.query('SELECT 1'),[{q:'SELECT 1'}]);
 await db.close();
 assert.equal(calls.at(-1),'close');
});

test('Supabase SQL creates private schema and supports setup/login/state with the production query adapter',async()=>{
 const pgdb=new PGlite();
 class LocalClient extends EventEmitter{
  async connect(){}
  async end(){}
  query(q,p=[]){return pgdb.query(q,p);}
 }
 const db=createPostgres(url,{ClientClass:LocalClient});
 try{
  const migration=await readFile(new URL('../deploy-supabase.sql',import.meta.url),'utf8');
  await pgdb.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
  await pgdb.exec(migration);
  await pgdb.exec(migration); // safe rerun
  const schemas=await pgdb.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'otp_dashboard'");
  assert.equal(schemas.rows[0].n,18);
  const {rows:[permissions]}=await pgdb.query("SELECT has_schema_privilege('anon','otp_dashboard','USAGE') AS anon, has_schema_privilege('authenticated','otp_dashboard','USAGE') AS authenticated");
  assert.deepEqual(permissions,{anon:false,authenticated:false});
  const sql=schemaClient(db,'otp_dashboard');
  const env={SETUP_TOKEN:'setup-test-token'};
  const call=(path,body,cookie)=>api(new Request('https://dashboard.test/api'+path,{method:body?'POST':'GET',headers:{Origin:'https://dashboard.test',...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined}),env,sql);
  assert.equal((await call('/setup',{token:env.SETUP_TOKEN,name:'Test Admin',username:'testadmin',password:'test-password'})).status,200);
  const r=await call('/login',{username:'testadmin',password:'test-password'});
  assert.equal(r.status,200);
  const state=await call('/state',null,r.headers.get('Set-Cookie').split(';')[0]);
  assert.equal(state.status,200);
  assert.equal((await state.json()).staff.length,1);
  const cookie=r.headers.get('Set-Cookie').split(';')[0];
  const req=(path,method='GET',body)=>api(new Request('https://dashboard.test/api'+path,{method,headers:{Origin:'https://dashboard.test',Cookie:cookie,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}),env,sql);
  await req('/whitelist','POST',{name:'Qualified Archive',role:'KASIR'});
  const [w]=await sql.query("SELECT id FROM whitelist WHERE name='Qualified Archive'");
  await req('/whitelist/'+w.id+'/register','POST',{username:'qualified-archive',password:'1'});
  const [st]=await sql.query("SELECT id FROM staff WHERE username='qualified-archive'");
  await req('/whitelist/'+w.id,'DELETE',{});
  const removed=await(await req('/state')).json();
  assert(!removed.staff.some(s=>s.id===st.id));assert(removed.archivedStaff.some(s=>s.id===st.id));
  await sql.query("INSERT INTO sessions VALUES('expired-test',$1,'2020-01-01')",[st.id]);
  const inventory=await(await req('/data-management?before=2020-01-02')).json();
 assert.deepEqual(inventory.scopes.map(s=>s.id),['requests','recap','leaves','permissions','audit']);
 assert.deepEqual(inventory.inventory,[]);
 await assert.rejects(req('/data-management/sessions','DELETE',{expected:1,confirm:true}),e=>e.status===404);
 assert.equal((await sql.query("SELECT token_hash FROM sessions WHERE token_hash='expired-test'")).length,1);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO2+F9kAAAAASUVORK5CYII=','base64');
  const upload=()=>api(new Request('https://dashboard.test/api/background/upload',{method:'POST',headers:{Origin:'https://dashboard.test',Cookie:cookie,'Content-Type':'image/png'},body:png}),env,sql);
  const firstMedia=(await(await upload()).json()).background;
  const secondMedia=(await(await upload()).json()).background;
  assert.notEqual(firstMedia.mediaId,secondMedia.mediaId);
  assert.equal(secondMedia.revision,200);
  const bytes=await req('/background/media/'+secondMedia.mediaId);
  assert.deepEqual(Buffer.from(await bytes.arrayBuffer()),png);
  const adjusted=(await(await req('/background','PUT',{opacity:15,brightness:75})).json()).background;
  assert.equal(adjusted.revision,300);assert.equal(adjusted.mediaId,secondMedia.mediaId);
  assert.equal((await(await req('/background','DELETE',{})).json()).background.mediaId,null);


 }finally{await db.close();await pgdb.close();}
});
