import {test} from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import BrowserQRCode from '../public/vendor/qrcode.js';
import jsQR from 'jsqr';
import {buildOtpAuthUri,qrExportDocument} from '../public/otp-export.js';
import {parseOtpUri,decodeQrPixels} from '../public/qr-import.js';
const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
test('export URI survives QR scan with issuer, secret, algorithm, digits and period intact',async()=>{
 for(const algorithm of ['SHA-1','SHA-256','SHA-512']){
  const uri=buildOtpAuthUri({label:'Faisal / Akun + 1',issuer:'OTP & Team',algorithm,digits:8,period:60},secret);
  const qr=QRCode.create(uri),scale=5,margin=4,width=(qr.modules.size+8)*scale,pixels=new Uint8ClampedArray(width*width*4).fill(255);
  for(let y=0;y<qr.modules.size;y++)for(let x=0;x<qr.modules.size;x++)if(qr.modules.get(y,x))for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){const i=(((y+margin)*scale+dy)*width+(x+margin)*scale+dx)*4;pixels[i]=pixels[i+1]=pixels[i+2]=0;}
  const parsed=parseOtpUri(decodeQrPixels(pixels,width,width,jsQR));assert.equal(parsed.secret,secret);assert.equal(parsed.algorithm,algorithm);assert.equal(parsed.digits,8);assert.equal(parsed.period,60);assert.equal(parsed.label,'OTP & Team:Faisal / Akun + 1');
  const svg=await BrowserQRCode.toString(uri,{type:'svg',margin:4,width:280});assert(svg.startsWith('<svg'));assert(!svg.includes('<script'));
 }
});
test('downloaded QR document is self contained and escapes account labels',()=>{
 const html=qrExportDocument([{label:'<script>alert(1)</script>',owner_name:'A & B',svg:'<svg></svg>',period:30,digits:6}]);assert(html.includes('&lt;script&gt;'));assert(!html.includes('<script>'));assert(html.includes('A &amp; B'));assert(!html.includes('<svg'));assert(html.includes('data:image/svg+xml;base64,'));assert(!html.includes('src="http'));assert(!html.includes('fetch('));
});
