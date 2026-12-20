export function parseOtpUri(value){
 let uri;try{uri=new URL(value.trim());}catch{throw new Error('URI authenticator tidak valid.');}
 if(uri.protocol!=='otpauth:'||uri.hostname!=='totp')throw new Error('QR ini bukan QR akun TOTP yang didukung.');
 const secret=(uri.searchParams.get('secret')||'').replace(/\s/g,'').toUpperCase();if(!/^[A-Z2-7]+=*$/.test(secret))throw new Error('QR tidak memiliki kunci rahasia Base32 yang valid.');
 const raw=(uri.searchParams.get('algorithm')||'SHA1').toUpperCase().replace('-','');const algorithm={'SHA1':'SHA-1','SHA256':'SHA-256','SHA512':'SHA-512'}[raw];
 const digits=+(uri.searchParams.get('digits')||6),period=+(uri.searchParams.get('period')||30);
 if(!algorithm||![6,8].includes(digits)||!Number.isInteger(period)||period<15||period>120)throw new Error('Parameter authenticator tidak didukung.');
 let label;try{label=decodeURIComponent(uri.pathname.slice(1));}catch{throw new Error('Nama di dalam QR tidak valid.');}
 return {label:label||'Akun OTP',issuer:uri.searchParams.get('issuer')||'',secret,algorithm,digits,period};
}
export function decodeQrPixels(pixels,width,height,decoder){const code=decoder(pixels,width,height,{inversionAttempts:'attemptBoth'});if(!code?.data)throw new Error('QR tidak terbaca. Gunakan gambar yang jelas atau masukkan kunci 2FA manual.');return code.data;}
export async function readQrFile(file){
 if(!file||!file.type.startsWith('image/'))throw new Error('Pilih atau tempel gambar QR.');if(file.size>5*1024*1024)throw new Error('Ukuran gambar maksimal 5 MB.');
 const bitmap=await createImageBitmap(file);try{
  if(bitmap.width*bitmap.height>16000000)throw new Error('Resolusi gambar terlalu besar. Potong area QR terlebih dahulu.');
  if('BarcodeDetector'in globalThis){try{const codes=await new BarcodeDetector({formats:['qr_code']}).detect(bitmap);if(codes[0]?.rawValue)return codes[0].rawValue;}catch{}}
  if(!globalThis.jsQR)await import('./vendor/jsQR.js');
  const scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);const image=ctx.getImageData(0,0,canvas.width,canvas.height);
  return decodeQrPixels(image.data,image.width,image.height,globalThis.jsQR);
 }finally{bitmap.close();}
}
export function clipboardImage(data){
 const item=Array.from(data?.items||[]).find(item=>item.type?.startsWith('image/'));
 return item?.getAsFile?.()||Array.from(data?.files||[]).find(file=>file.type?.startsWith('image/'))||null;
}
export async function readQrFrame(video){
 if(!video.videoWidth||!video.videoHeight)return null;
 if(!globalThis.jsQR)await import('./vendor/jsQR.js');
 const scale=Math.min(1,960/video.videoWidth),canvas=document.createElement('canvas');canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(video,0,0,canvas.width,canvas.height);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);return globalThis.jsQR(pixels.data,canvas.width,canvas.height,{inversionAttempts:'attemptBoth'})?.data||null;
}
