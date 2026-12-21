// PostgreSQL adapter untuk Supabase via Cloudflare Workers.
// Menggunakan 'postgres' (native ESM) yang kompatibel dengan Cloudflare Workers.
import postgresjs from 'postgres';

export function postgresConfig(connectionString,ca){
 const url=new URL(connectionString);
 if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname||!url.username)
  throw new Error('Invalid PostgreSQL connection configuration');
 return {connectionString,ca};
}

export function createPostgres(connectionString,{ca}={}){
 const sslOpts=ca?{rejectUnauthorized:true,ca:ca.replace(/\\n/g,'\n')}:true;
 const sql=postgresjs(connectionString,{
  ssl:sslOpts,
  max:1,
  connect_timeout:10,
  idle_timeout:0,
  // Jangan parse DATE -- pertahankan YYYY-MM-DD untuk WIB
  types:{date:{to:1082,from:[1082],serialize:v=>v,parse:v=>v}},
 });
 const owner=Symbol('postgres-query');
 const execute=async(q,params=[])=>{
  // postgres.js menggunakan tagged template literals tapi kita butuh $1,$2 style
  // Gunakan unsafe() untuk raw query dengan parameters
  const result=await sql.unsafe(q,params);
  return result;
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
  const beginOpts=[];
  if(options.isolationLevel){
   const levels2={'Read Committed':'READ COMMITTED','Repeatable Read':'REPEATABLE READ','Serializable':'SERIALIZABLE','Read Uncommitted':'READ UNCOMMITTED'};
   if(!Object.hasOwn(levels2,options.isolationLevel))throw new Error('Invalid isolation level');
   beginOpts.push('ISOLATION LEVEL '+levels2[options.isolationLevel]);
  }
  if(options.readOnly!==undefined)beginOpts.push(options.readOnly?'READ ONLY':'READ WRITE');
  if(options.deferrable!==undefined)beginOpts.push(options.deferrable?'DEFERRABLE':'NOT DEFERRABLE');
  const beginSQL=beginOpts.length?`BEGIN ${beginOpts.join(', ')}`:'BEGIN';
  const results=await sql.begin(async tx=>{
   const txResults=[];
   for(const {q,params} of queries){
    const r=await tx.unsafe(q,params);
    txResults.push(r);
   }
   return txResults;
  });
  return results;
 };
 return {query,transaction,async close(){
  await sql.end({timeout:1});
 }};
}
