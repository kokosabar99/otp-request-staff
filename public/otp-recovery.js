import {parseOtpUri,readQrFile} from './qr-import.js';

const unescapeHtml=s=>s.replace(/&(amp|lt|gt|quot|#39);/g,(_,v)=>({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'"}[v]));
const norm=v=>String(v??'').trim().normalize('NFKC').toLowerCase();
export {matchRecoveryAccounts} from './otp-recovery-match.js';
// The old dashboard exports a standalone HTML file containing one embedded PNG per account.
// Never render the document, execute its scripts, fetch its URLs, or upload its HTML.
export function recoveryImages(html){
 if(typeof html!=='string'||html.length>25*1024*1024)throw Error('File ekspor maksimal 25 MB.');
 if(!html.includes('OTP Request')||html.includes('DATA CONTOH'))throw Error('Pilih file ekspor asli dari dashboard OTP Request.');
 const articles=[...html.matchAll(/<article>([\s\S]*?)<\/article>/gi)];
 if(!articles.length||articles.length>200)throw Error('File harus memuat 1–200 QR standar.');
 return articles.map(([,article])=>{
  const header=article.match(/^\s*<h2>([^<>]*)<\/h2>\s*<p>([^<>]*)<\/p>/i);
  const images=[...article.matchAll(/<img\s+src="data:image\/png;base64,([A-Za-z0-9+/=]+)"\s+alt="[^"]*"\s*\/?\s*>/gi)];
  if(!header||images.length!==1||images[0][1].length>2*1024*1024)throw Error('Format file tidak sesuai. Gunakan QR standar (1 akun / QR), bukan Transfer Google Authenticator.');
  const bytes=Uint8Array.from(atob(images[0][1]),c=>c.charCodeAt(0));
  if(bytes.length<8||![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))throw Error('Gambar QR bukan PNG valid.');
  return {label:unescapeHtml(header[1]),owner_name:unescapeHtml(header[2]),blob:new Blob([bytes],{type:'image/png'})};
 });
}
export async function readRecoveryFile(file,{progress=()=>{},cancelled=()=>false,reader=readQrFile}={}){
 if(!file||file.size>25*1024*1024)throw Error('Pilih file HTML ekspor, maksimal 25 MB.');
 const images=recoveryImages(await file.text()),entries=[];
 for(let i=0;i<images.length;i++){
  if(cancelled())throw Error('Pemulihan dibatalkan.');
  const image=images[i],entry=parseOtpUri(await reader(image.blob));
  if(entry.issuer&&entry.label.startsWith(entry.issuer+':'))entry.label=entry.label.slice(entry.issuer.length+1);
  if(norm(entry.label)!==norm(image.label))throw Error('Nama akun pada salah satu QR tidak cocok dengan file ekspor.');
  entries.push({...entry,owner_name:image.owner_name});
  progress(i+1,images.length);
 }
 return entries;
}
