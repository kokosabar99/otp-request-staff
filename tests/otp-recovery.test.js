import {test} from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import {buildOtpAuthUri,qrExportDocument} from '../public/otp-export.js';
import {recoveryImages,readRecoveryFile,matchRecoveryAccounts} from '../public/otp-recovery.js';

test('old standard QR HTML can be safely read without executing HTML or loading external URLs',async()=>{
 const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',account={label:'Example <account> & safe',owner_name:'Staff & Co',issuer:'Example',algorithm:'SHA-256',digits:8,period:45};
 const uri=buildOtpAuthUri(account,secret),png=await QRCode.toDataURL(uri);
 const html=qrExportDocument([{...account,png}]);
 const items=recoveryImages(html);
 assert.equal(items.length,1);assert.equal(items[0].label,account.label);assert.equal(items[0].owner_name,account.owner_name);
 let read=0;
 const rows=await readRecoveryFile(new Blob([html],{type:'text/html'}),{reader:async b=>{assert.equal(b.type,'image/png');read++;return uri;}});
 assert.equal(read,1);assert.equal(rows[0].secret,secret);assert.equal(rows[0].period,45);assert.equal(rows[0].label,account.label);
 assert.throws(()=>recoveryImages(html.replace(png,'https://example.invalid/qr.png')),/Format file/);
 assert.throws(()=>recoveryImages(qrExportDocument([{...account,png}],{demo:true})),/asli/);
});
test('recovery matches duplicate account names by owner, blocks ambiguous and duplicate entries',()=>{
 const a={label:'same',issuer:'same',owner_name:'One',algorithm:'SHA-1',digits:6,period:30},b={...a,owner_name:'Two'};
 const accounts=[{...a,id:'one'},{...b,id:'two'}];
 assert.deepEqual(matchRecoveryAccounts([a,b],accounts).map(x=>[x.id,x.status]),[['one','matched'],['two','matched']]);
 assert.equal(matchRecoveryAccounts([a,a],accounts)[0].status,'duplicate');
 assert.equal(matchRecoveryAccounts([a],[...accounts,{...a,id:'three'}])[0].status,'ambiguous');
 assert.equal(matchRecoveryAccounts([{...a,owner_name:'Other'}],accounts)[0].status,'missing');
});
