import {Buffer} from 'node:buffer';
const MAX=5*1024*1024;
const presets=new Set(['classic','christmas','new-year','lunar-new-year','eid','independence','custom']);
const defaults={revision:0,mediaId:null,mimeType:null,fileName:null,byteSize:0,opacity:65,brightness:85,preset:'classic'};
const columns=`revision,media_id AS "mediaId",mime_type AS "mimeType",file_name AS "fileName",byte_size AS "byteSize",opacity,brightness,COALESCE(theme_preset,CASE WHEN media_id IS NULL THEN 'classic' ELSE 'custom' END) AS preset`;
export const backgroundMetaSQL=`(SELECT to_jsonb(bg) FROM (SELECT ${columns} FROM dashboard_background WHERE singleton) bg)`;
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const json=background=>Response.json({background:background||defaults},{headers:{'Cache-Control':'no-store'}});
const settings=(opacity,brightness)=>{
 if(!Number.isInteger(opacity)||opacity<0||opacity>100||!Number.isInteger(brightness)||brightness<25||brightness>120)fail('Opacity 0–100% dan kecerahan 25–120%.');
 return [opacity,brightness];
};
const matches=(b,offset,signature)=>signature.every((n,i)=>b[offset+i]===n);
const ascii=(b,start,s)=>matches(b,start,Array.from(s,c=>c.charCodeAt(0)));
const signatures={
 'image/jpeg':b=>matches(b,0,[255,216,255]),
 'image/png':b=>matches(b,0,[137,80,78,71,13,10,26,10]),
 'image/gif':b=>ascii(b,0,'GIF87a')||ascii(b,0,'GIF89a'),
 'image/webp':b=>ascii(b,0,'RIFF')&&ascii(b,8,'WEBP'),
 'video/mp4':b=>ascii(b,4,'ftyp'),
 'video/webm':b=>matches(b,0,[26,69,223,163])&&Buffer.from(b.subarray(0,256)).includes('webm')
};
async function readFile(request){
 const mime=(request.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase();
 if(!Object.hasOwn(signatures,mime))fail('Format file tidak didukung. Gunakan JPEG, PNG, GIF, WebP, MP4 atau WebM.',415);
 if(Number(request.headers.get('Content-Length'))>MAX)fail('Ukuran background maksimal 5 MB.',413);
 const reader=request.body?.getReader();if(!reader)fail('Pilih file background.');
 const parts=[];let total=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX){await reader.cancel();fail('Ukuran background maksimal 5 MB.',413);}parts.push(value);}}finally{reader.releaseLock();}
 const bytes=Buffer.concat(parts,total);
 if(!total||!signatures[mime](bytes))fail('Isi file tidak sesuai format media.',415);
 let name='background';try{name=decodeURIComponent(request.headers.get('X-Background-Name')||'background');}catch{}
 name=name.replace(/[\x00-\x1f\x7f/\\]/g,'_').slice(0,120)||'background';
 return {mime,name,bytes,total};
}
function rangeOf(header,size){
 const match=/^bytes=(\d*)-(\d*)$/.exec(header||'');if(!match||(!match[1]&&!match[2]))return null;
 let start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2])),end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start)return null;
 return [start,end];
}
export async function handleBackground(request,sql,user,admin,b){
 const {pathname:p}=new URL(request.url),m=request.method;
 const query=(q,a=[])=>sql.query(q,a);
 const read=async()=> (await query(`SELECT ${columns} FROM dashboard_background WHERE singleton`))[0]||defaults;
 const audit=action=>sql.query('INSERT INTO audit_log(id,staff_id,action) VALUES($1,$2,$3)',[crypto.randomUUID(),user.id,action]);
 if(p==='/api/background'&&m==='GET')return json(await read());
 if(p==='/api/background/upload'&&m==='POST'){
  admin();
  const [opacity,brightness]=settings(Number(request.headers.get('X-Background-Opacity')??65),Number(request.headers.get('X-Background-Brightness')??85));
  const {mime,name,bytes,total}=await readFile(request);
  const [result]=await sql.transaction([sql.query(`INSERT INTO dashboard_background(singleton,media_id,mime_type,file_name,byte_size,media_data,opacity,brightness,theme_preset)
    VALUES(true,$1,$2,$3,$4,$5,$6,$7,'custom') ON CONFLICT(singleton) DO UPDATE SET revision=dashboard_background.revision+1,media_id=EXCLUDED.media_id,mime_type=EXCLUDED.mime_type,file_name=EXCLUDED.file_name,byte_size=EXCLUDED.byte_size,media_data=EXCLUDED.media_data,opacity=EXCLUDED.opacity,brightness=EXCLUDED.brightness,theme_preset='custom' RETURNING ${columns}`,[crypto.randomUUID(),mime,name,total,bytes,opacity,brightness]),audit('background.upload')]);
  return json(result[0]);
 }
 if(p==='/api/background'&&(m==='PUT'||m==='DELETE')){
  admin();
  const [opacity,brightness]=m==='DELETE'?[65,85]:settings(b.opacity,b.brightness);
  const preset=m==='DELETE'?'classic':b.preset??null;
  if(preset!==null&&!presets.has(preset))fail('Tema background tidak valid.');
  if(preset==='custom'&&!(await read()).mediaId)fail('Pilih file background kustom terlebih dahulu.');
  const clear=m==='DELETE'?',media_id=NULL,mime_type=NULL,file_name=NULL,byte_size=0,media_data=NULL':'';
  const [result]=await sql.transaction([sql.query(`INSERT INTO dashboard_background(singleton,opacity,brightness,theme_preset) VALUES(true,$1,$2,$3)
   ON CONFLICT(singleton) DO UPDATE SET revision=dashboard_background.revision+1,opacity=EXCLUDED.opacity,brightness=EXCLUDED.brightness,theme_preset=COALESCE(EXCLUDED.theme_preset,dashboard_background.theme_preset)${clear} RETURNING ${columns}`,[opacity,brightness,preset]),audit(m==='DELETE'?'background.reset':'background.settings')]);
  return json(result[0]);
 }
 const id=/^\/api\/background\/media\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(p)?.[1];
 if(id&&['GET','HEAD'].includes(m)){
  const meta=await read();if(meta.mediaId!==id)fail('Background tidak tersedia.',404);
  const size=meta.byteSize,etag='"'+id+'"';
  const headers={'Content-Type':meta.mimeType,'Cache-Control':'private, max-age=31536000, immutable','ETag':etag,'Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff','Content-Disposition':'inline','Vary':'Cookie'};
  if(request.headers.get('If-None-Match')===etag)return new Response(null,{status:304,headers});
  let range=request.headers.get('Range');if(request.headers.has('If-Range')&&request.headers.get('If-Range')!==etag)range=null;
  const bounds=range?rangeOf(range,size):[0,size-1];if(!bounds)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size,'Cache-Control':'no-store'}});
  const [start,end]=bounds,length=end-start+1;
  headers['Content-Length']=String(length);if(range)headers['Content-Range']=`bytes ${start}-${end}/${size}`;
  if(m==='HEAD')return new Response(null,{status:range?206:200,headers});
  const [row]=await query('SELECT substring(media_data FROM $2::integer FOR $3::integer) AS bytes FROM dashboard_background WHERE singleton AND media_id=$1',[id,start+1,length]);
  if(!row)fail('Background telah diganti.',404);
  return new Response(new Uint8Array(row.bytes),{status:range?206:200,headers});
 }
 fail('Endpoint tidak ditemukan.',404);
}
