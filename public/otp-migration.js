// Google Authenticator migration wire schema (protobuf):
// Payload: repeated OtpParameters=1, version=2, batch_size=3, batch_index=4, batch_id=5.
// OtpParameters: secret=1, name=2, issuer=3, algorithm=4, digits=5, type=6, counter=7.
// Schema reference: https://github.com/qistoph/otp_export/blob/master/OtpMigration.proto
const utf8=new TextEncoder();
const join=parts=>Uint8Array.from(parts.flatMap(p=>Array.from(p)));
function varint(value){const out=[];do{let byte=value&127;value=Math.floor(value/128);out.push(byte|(value?128:0));}while(value);return out;}
const integer=(field,value)=>Uint8Array.from([...varint(field*8),...varint(value)]);
const bytes=(field,value)=>Uint8Array.from([...varint(field*8+2),...varint(value.length),...value]);
function base32(value){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',text=value.toUpperCase().replace(/[\s=\-]/g,'');
 if(!text||/[^A-Z2-7]/.test(text))throw new Error('Kunci Base32 tidak valid.');
 let buffer=0,bits=0;const out=[];for(const char of text){buffer=(buffer<<5)|alphabet.indexOf(char);bits+=5;if(bits>=8){bits-=8;out.push((buffer>>>bits)&255);}}if(out.length<10)throw new Error('Kunci 2FA terlalu pendek.');return Uint8Array.from(out);
}
function otpParameters(entry){
 const uri=new URL(entry.uri);if(uri.protocol!=='otpauth:'||uri.hostname!=='totp')throw new Error('Hanya akun TOTP yang bisa ditransfer.');
 const period=Number(uri.searchParams.get('period')||30);if(period!==30)throw new Error(`Akun ${entry.label} memakai periode ${period} detik. Pilih format QR satu akun agar periode tetap sesuai.`);
 const algorithm={SHA1:1,SHA256:2,SHA512:3}[(uri.searchParams.get('algorithm')||'SHA1').replace('-','').toUpperCase()],digits={6:1,8:2}[Number(uri.searchParams.get('digits')||6)];
 if(!algorithm||!digits)throw new Error('Parameter OTP tidak didukung format transfer.');
 return join([bytes(1,base32(uri.searchParams.get('secret')||'')),bytes(2,utf8.encode(decodeURIComponent(uri.pathname.slice(1)))),bytes(3,utf8.encode(uri.searchParams.get('issuer')||'')),integer(4,algorithm),integer(5,digits),integer(6,2)]);
}
function migrationUri(group,total,index,batchId){
 const payload=join([...group.map(e=>bytes(1,e.encoded)),integer(2,1),integer(3,total),integer(4,index),integer(5,batchId)]);
 const encoded=btoa(Array.from(payload,byte=>String.fromCharCode(byte)).join(''));
 return 'otpauth-migration://offline?data='+encodeURIComponent(encoded);
}
export function buildMigrationBatches(entries,{maxAccounts=10,maxUriLength=2000,batchId}={}){
 if(!entries.length)throw new Error('Pilih akun OTP terlebih dahulu.');
 if(!Number.isInteger(maxAccounts)||maxAccounts<1||maxAccounts>10)throw new Error('Maksimal 10 akun per QR.');
 if(batchId===undefined)batchId=(crypto.getRandomValues(new Uint32Array(1))[0]&0x7fffffff)||1;
 if(!Number.isInteger(batchId)||batchId<1||batchId>0x7fffffff)throw new Error('ID batch tidak valid.');
 const prepared=entries.map(entry=>({entry,encoded:otpParameters(entry)})),groups=[];
 for(let i=0;i<prepared.length;i+=maxAccounts)groups.push(prepared.slice(i,i+maxAccounts));
 // Split dense payloads so every QR remains within a conservative byte capacity.
 for(let i=0;i<groups.length;i++){
  if(migrationUri(groups[i],groups.length,i,batchId).length<=maxUriLength)continue;
  if(groups[i].length===1)throw new Error('Data akun terlalu besar untuk QR. Pendekkan nama akun lalu coba lagi.');
  const group=groups[i],half=Math.ceil(group.length/2);groups.splice(i,1,group.slice(0,half),group.slice(half));i=-1;
 }
 return groups.map((group,index)=>({label:`QR Transfer ${index+1} dari ${groups.length}`,owner_name:`${group.length} akun`,issuer:'Google Authenticator',period:30,migration:true,count:group.length,accountNames:group.map(e=>e.entry.label),uri:migrationUri(group,groups.length,index,batchId)}));
}
function readFields(data){
 let pos=0;const fields=new Map();const read=()=>{let value=0,scale=1;for(let i=0;i<10;i++){if(pos>=data.length)throw Error('Data QR transfer terpotong.');const b=data[pos++];value+=(b&127)*scale;if(!Number.isSafeInteger(value))throw Error('Angka payload tidak valid.');if(!(b&128))return value;scale*=128;}throw Error('Payload transfer tidak valid.');};
 while(pos<data.length){const tag=read(),field=Math.floor(tag/8),wire=tag%8;let value;if(!field)throw Error('Field transfer tidak valid.');if(wire===0)value=read();else if(wire===2){const size=read();if(pos+size>data.length)throw Error('Panjang payload tidak valid.');value=data.slice(pos,pos+size);pos+=size;}else if(wire===1||wire===5){pos+=wire===1?8:4;if(pos>data.length)throw Error('Payload transfer terpotong.');continue;}else throw Error('Wire transfer tidak didukung.');if(!fields.has(field))fields.set(field,[]);fields.get(field).push(value);}return fields;
}
function encodeBase32(data){const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let value=0,bits=0,text='';for(const b of data){value=(value<<8)|b;bits+=8;while(bits>=5){bits-=5;text+=alphabet[(value>>>bits)&31];}}if(bits)text+=alphabet[(value<<(5-bits))&31];return text;}
export function decodeMigrationUri(value){
 const uri=new URL(value);if(uri.protocol!=='otpauth-migration:'||uri.hostname!=='offline')throw Error('QR transfer tidak valid.');
 const raw=uri.searchParams.get('data');if(!raw||raw.length>50000)throw Error('Payload QR transfer kosong atau terlalu besar.');let data;try{data=Uint8Array.from(atob(raw.replace(/ /g,'+')),c=>c.charCodeAt(0));}catch{throw Error('Data Base64 QR tidak valid.');}
 const fields=readFields(data),get=(field,fallback)=>fields.get(field)?.[0]??fallback,params=fields.get(1)||[];
 const version=get(2,1),batchSize=get(3,1)||1,batchIndex=get(4,0),batchId=get(5,0);if(version!==1||batchSize>100||batchSize<1||batchIndex>=batchSize||!params.length||params.length>50)throw Error('Versi atau jumlah akun transfer tidak didukung.');
 const text=new TextDecoder('utf-8',{fatal:true});const accounts=params.map(bytes=>{if(!(bytes instanceof Uint8Array))throw Error('Akun transfer tidak valid.');const f=readFields(bytes),get=(n,d)=>f.get(n)?.[0]??d,secret=get(1,new Uint8Array()),issuer=text.decode(get(3,new Uint8Array()));let label=text.decode(get(2,new Uint8Array()));const algorithm={1:'SHA-1',2:'SHA-256',3:'SHA-512'}[get(4,0)],digits={1:6,2:8}[get(5,0)];if(get(6,0)!==2||!algorithm||!digits||secret.length<10||secret.length>320)throw Error('QR harus berisi akun TOTP dengan parameter yang didukung.');if(issuer&&label.startsWith(issuer+':'))label=label.slice(issuer.length+1);return {label:label||'Akun OTP',issuer,secret:encodeBase32(secret),algorithm,digits,period:30};});
 return {accounts,batchSize,batchIndex,batchId};
}
