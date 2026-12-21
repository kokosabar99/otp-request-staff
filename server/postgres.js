// PostgreSQL adapter untuk Supabase.
// Menggunakan @neondatabase/serverless agar kompatibel dengan Cloudflare Workers
// (koneksi via WebSocket, tidak butuh TCP socket).
// API-nya identik dengan pg sehingga kode worker.js tidak perlu diubah.
import {Client, types, neon, neonConfig} from '@neondatabase/serverless';

// Aktifkan WebSocket untuk koneksi dari Cloudflare Workers
// (otomatis dideteksi di environment Workers)
const resultTypes={
 getTypeParser(oid,format='text'){
  // DATE adalah nilai kalender; pertahankan YYYY-MM-DD untuk WIB.
  if(oid===1082&&format==='text')return value=>value;
  return types.getTypeParser(oid,format);
 }
};

export function postgresConfig(connectionString,ca){
 const url=new URL(connectionString);
 if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname||!url.username)
  throw new Error('Invalid PostgreSQL connection configuration');
 // Pastikan TLS aktif dan hapus parameter TLS manual agar tidak conflict.
 for(const key of ['ssl','sslmode','sslcert','sslkey','sslrootcert','sslnegotiation'])
  url.searchParams.delete(key);
 return {
  connectionString:url.toString(),
  ssl:{rejectUnauthorized:true,...(ca?{ca:ca.replace(/\\n/g,'\n')}: {})},
  types:resultTypes,
  connectionTimeoutMillis:10000
 };
}

export function createPostgres(connectionString, {ClientClass=Client,ca}={}){
 const client=new ClientClass(postgresConfig(connectionString,ca));
 let connection,closed=false;
 const owner=Symbol('postgres-query');
 // Handle idle socket failures without an unhandled EventEmitter error.
 if(typeof client.on==='function')client.on('error',()=>{});
 const connect=()=>{
  if(closed)throw new Error('Database connection closed');
  return connection??=client.connect();
 };
 const execute=async(q,params)=>{
  await connect();
  return (await client.query(q,params)).rows;
 };
 const query=(q,params=[])=>{
  let promise;
  return {
   [owner]:true,q,params,
   then(resolve,reject){return (promise??=execute(q,params)).then(resolve,reject);}
  };
 };
 const transaction=async(queries,options={})=>{
  if(!Array.isArray(queries)||queries.some(q=>!q?.[owner]))
   throw new TypeError('Transaction requires queries from the same database client');
  const levels={'Read Committed':'READ COMMITTED','Repeatable Read':'REPEATABLE READ','Serializable':'SERIALIZABLE','Read Uncommitted':'READ UNCOMMITTED'};
  const modes=[];
  if(options.isolationLevel){
   if(!Object.hasOwn(levels,options.isolationLevel))throw new Error('Invalid isolation level');
   modes.push('ISOLATION LEVEL '+levels[options.isolationLevel]);
  }
  if(options.readOnly!==undefined)modes.push(options.readOnly?'READ ONLY':'READ WRITE');
  if(options.deferrable!==undefined)modes.push(options.deferrable?'DEFERRABLE':'NOT DEFERRABLE');
  await connect();
  await client.query('BEGIN'+(modes.length?' '+modes.join(', '):''));
  try{
   const results=[];
   for(const {q,params} of queries)results.push((await client.query(q,params)).rows);
   await client.query('COMMIT');
   return results;
  }catch(error){
   try{await client.query('ROLLBACK');}catch{/* preserve original database error */}
   throw error;
  }
 };
 return {query,transaction,async close(){
  if(closed)return;
  closed=true;
  if(connection){
   try{await connection;}catch{/* driver may already have closed */}
   if(typeof client.end==='function')await client.end();
  }
 }};
}
