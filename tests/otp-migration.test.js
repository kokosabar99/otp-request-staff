import {test} from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import BrowserQRCode from '../public/vendor/qrcode.js';
import jsQR from 'jsqr';
import pngjs from 'pngjs';
import {buildOtpAuthUri,qrExportDocument} from '../public/otp-export.js';
import {buildMigrationBatches} from '../public/otp-migration.js';
import {decode32} from '../server/security.js';
const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const entries=n=>Array.from({length:n},(_,i)=>({label:'Staff '+(i+1),uri:buildOtpAuthUri({label:'Staff '+(i+1),issuer:'WDBOS',algorithm:['SHA-1','SHA-256','SHA-512'][i%3],digits:i%2?8:6,period:30},i%2?'JBSWY3DPEHPK3PXP':secret)}));
// Independent generic protobuf wire reader: does not call the production encoder.
function fields(buffer){let offset=0;const result=new Map();function readVarint(){let value=0,multiplier=1;for(let i=0;i<10;i++){if(offset>=buffer.length)throw Error('Truncated varint');const byte=buffer[offset++];value+=(byte&127)*multiplier;if(!(byte&128))return value;multiplier*=128;}throw Error('Invalid varint');}
 while(offset<buffer.length){const tag=readVarint(),number=Math.floor(tag/8),wire=tag%8;let value;if(wire===0)value=readVarint();else if(wire===2){const length=readVarint();assert(offset+length<=buffer.length);value=buffer.slice(offset,offset+length);offset+=length;}else throw Error('Unexpected wire type');if(!result.has(number))result.set(number,[]);result.get(number).push(value);}return result;}
const decode=uri=>{const url=new URL(uri);assert.equal(url.protocol,'otpauth-migration:');assert.equal(url.hostname,'offline');return fields(Buffer.from(url.searchParams.get('data'),'base64'));};
test('one Google transfer QR contains 10 accounts and PNG scanner recovers the complete protobuf payload',async()=>{
 const source=entries(10),batches=buildMigrationBatches(source,{batchId:123456});assert.equal(batches.length,1);assert.equal(batches[0].count,10);
 const options={errorCorrectionLevel:'M',margin:4,scale:6},png=await QRCode.toDataURL(batches[0].uri,options),image=pngjs.PNG.sync.read(Buffer.from(png.split(',')[1],'base64'));
 const scanned=jsQR(new Uint8ClampedArray(image.data),image.width,image.height);assert(scanned);assert.equal(scanned.data,batches[0].uri);
 const payload=decode(scanned.data);assert.equal(payload.get(1).length,10);assert.equal(payload.get(2)[0],1);assert.equal(payload.get(3)[0],1);assert.equal(payload.get(4)[0],0);assert.equal(payload.get(5)[0],123456);
 for(const [i,bytes]of payload.get(1).entries()){const item=fields(bytes),uri=new URL(source[i].uri);assert.deepEqual(Buffer.from(item.get(1)[0]),Buffer.from(decode32(uri.searchParams.get('secret'))));assert.equal(new TextDecoder().decode(item.get(2)[0]),'WDBOS:Staff '+(i+1));assert.equal(new TextDecoder().decode(item.get(3)[0]),'WDBOS');assert.equal(item.get(4)[0],i%3+1);assert.equal(item.get(5)[0],i%2?2:1);assert.equal(item.get(6)[0],2);}
 const svg=await BrowserQRCode.toString(batches[0].uri,{...options,type:'svg'});assert.equal(svg,await QRCode.toString(batches[0].uri,{...options,type:'svg'}));
 const html=qrExportDocument([{...batches[0],svg,png}],{migration:true});assert(html.includes('data:image/png;base64,'));assert(!html.includes('<svg'));assert(html.includes('Impor kode'));assert(html.includes('Staff 10'));
});
test('20 accounts split as 10+10 with shared batch ID, total count and consecutive indices',()=>{
 const batches=buildMigrationBatches(entries(20),{batchId:98765});assert.deepEqual(batches.map(b=>b.count),[10,10]);
 for(let i=0;i<2;i++){const payload=decode(batches[i].uri);assert.equal(payload.get(3)[0],2);assert.equal(payload.get(4)[0],i);assert.equal(payload.get(5)[0],98765);assert.equal(payload.get(1).length,10);}
 const other=buildMigrationBatches(entries(11),{batchId:888});assert.deepEqual(other.map(b=>b.count),[10,1]);
});
test('large payloads split without loss and non-30-second periods are rejected rather than silently changed',()=>{
 const source=entries(10).map((e,i)=>({...e,label:'Long '+i,uri:buildOtpAuthUri({label:'A'.repeat(120)+i,issuer:'B'.repeat(120),period:30},secret)}));
 const batches=buildMigrationBatches(source,{batchId:55});assert(batches.length>1);assert(batches.every(b=>b.uri.length<=2000&&b.count<=10));assert.equal(batches.reduce((n,b)=>n+decode(b.uri).get(1).length,0),10);
 assert.throws(()=>buildMigrationBatches([{label:'Custom period',uri:buildOtpAuthUri({label:'Custom period',period:60},secret)}]),/60 detik/);assert.throws(()=>buildMigrationBatches([]),/Pilih/);
});
test('migration import reads all names and secrets for one QR and repeated batch parts',async()=>{
 const {decodeMigrationUri}=await import('../public/otp-migration.js'),source=entries(20),batches=buildMigrationBatches(source,{batchId:77});
 const restored=batches.map(b=>decodeMigrationUri(b.uri));assert.deepEqual(restored.map(b=>b.batchIndex),[0,1]);assert(restored.every(b=>b.batchSize===2&&b.batchId===77));
 const accounts=restored.flatMap(b=>b.accounts);assert.equal(accounts.length,20);for(let i=0;i<20;i++){const uri=new URL(source[i].uri);assert.equal(accounts[i].label,source[i].label);assert.equal(accounts[i].secret,uri.searchParams.get('secret'));assert.equal(accounts[i].period,30);}
 assert.throws(()=>decodeMigrationUri('otpauth-migration://offline?data=%%%'),/Base64/);assert.throws(()=>decodeMigrationUri('otpauth-migration://offline?data=CAE='),/jumlah|tidak/);
});
