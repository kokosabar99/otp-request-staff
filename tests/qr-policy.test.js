import {test} from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {parseOtpUri,decodeQrPixels} from '../public/qr-import.js';
import {canSeeAccount,mayRequest} from '../public/otp-policy.js';
test('QR decoder reads a generated authenticator image and parser retains settings',()=>{
 const uri='otpauth://totp/Demo%3Afaisal?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Demo&algorithm=SHA256&digits=8&period=60';
 const qr=QRCode.create(uri),scale=4,margin=4,width=(qr.modules.size+2*margin)*scale,pixels=new Uint8ClampedArray(width*width*4).fill(255);
 for(let y=0;y<qr.modules.size;y++)for(let x=0;x<qr.modules.size;x++)if(qr.modules.get(y,x))for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){const at=(((y+margin)*scale+dy)*width+(x+margin)*scale+dx)*4;pixels[at]=pixels[at+1]=pixels[at+2]=0;}
 const decoded=decodeQrPixels(pixels,width,width,jsQR);assert.equal(decoded,uri);const result=parseOtpUri(decoded);assert.equal(result.label,'Demo:faisal');assert.equal(result.algorithm,'SHA-256');assert.equal(result.digits,8);assert.equal(result.period,60);
 assert.throws(()=>decodeQrPixels(new Uint8ClampedArray(100*100*4).fill(255),100,100,jsQR),/tidak terbaca/);
 assert.throws(()=>parseOtpUri('https://example.com'),/TOTP/);assert.throws(()=>parseOtpUri('otpauth://totp/Demo?secret=123456'),/Base32/);
});
test('role policy restricts staff to assigned/shared accounts and enforces Clock In',()=>{
 const owner={id:'a',role:'CS LC'},other={id:'b',role:'KASIR'},account={owner_id:'a'};
 assert(canSeeAccount(owner,account,{visibility:'owner'}));assert(!canSeeAccount(other,account,{visibility:'owner'}));assert(!canSeeAccount(other,account,{visibility:'all'}));assert(canSeeAccount(other,{owner_id:null,all_staff:true},{visibility:'all'}));assert(!canSeeAccount(other,{owner_id:null},{visibility:'all'}));
 for(const role of ['CS LINE','KAPTEN KASIR']){const manager={id:'m',role};assert(canSeeAccount(manager,account,{visibility:'owner'}));assert(mayRequest(manager,[]));}
 for(const role of ['CS LC','KASIR']){const user={id:'a',role};assert(!mayRequest(user,[]));assert(mayRequest(user,[{staff_id:'a',clock_in:new Date().toISOString(),clock_out:null}]));assert(!mayRequest(user,[{staff_id:'b',clock_in:new Date().toISOString(),clock_out:null}]));}
});
test('paste accepts clipboard image items and clipboard file fallback',async()=>{
 const {clipboardImage}=await import('../public/qr-import.js'),image={type:'image/png',name:'clipboard.png'};
 assert.equal(clipboardImage({items:[{type:'image/png',getAsFile:()=>image}]}),image);assert.equal(clipboardImage({items:[],files:[image]}),image);assert.equal(clipboardImage({items:[{type:'image/png',getAsFile:()=>null}],files:[image]}),image);assert.equal(clipboardImage({items:[{type:'text/plain'}]}),null);
});

test('manager-only categories deny even a matching non-manager owner',()=>{
 const account={owner_id:'staff'};
 for(const role of ['CS LC','KASIR'])assert(!canSeeAccount({id:'staff',role},account,{visibility:'managers'}));
 for(const role of ['CS LINE','KAPTEN KASIR'])assert(canSeeAccount({id:'manager',role},account,{visibility:'managers'}));
});
