const enc = new TextEncoder();
export const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
export const unb64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
export async function sha(text) { return b64(await crypto.subtle.digest('SHA-256', enc.encode(text))); }
export function randomToken() { return b64(crypto.getRandomValues(new Uint8Array(32))); }
export async function equal(a,b) {
 const [x,y]=await Promise.all([sha(a),sha(b)]); let diff=0;
 for(let i=0;i<x.length;i++) diff |= x.charCodeAt(i)^y.charCodeAt(i); return diff===0;
}
export async function passwordHash(password, salt = b64(crypto.getRandomValues(new Uint8Array(16)))) {
 const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:unb64(salt),iterations:100000},key,256);
 return `pbkdf2$100000$${salt}$${b64(bits)}`;
}
export async function passwordCheck(password,hash) {
 const parts=hash.split('$');
 if(parts.length===4&&parts[0]==='pbkdf2h'&&parts[1]==='100000'&&/^[0-9a-f]{32}$/i.test(parts[2])&&/^[0-9a-f]{64}$/i.test(parts[3])){
  const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  for(const salt of [Uint8Array.from(parts[2].match(/../g),h=>parseInt(h,16)),enc.encode(parts[2])]){const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:100000},key,256));const hex=[...bits].map(b=>b.toString(16).padStart(2,'0')).join('');if(await equal(hex,parts[3].toLowerCase()))return true;}return false;
 }
 if(parts.length!==4 || parts[0]!=='pbkdf2' || parts[1]!=='100000') return false;
 return equal(await passwordHash(password,parts[2]),hash);
}
export function decode32(text) {
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; const s=text.toUpperCase().replace(/\s|=|-/g,'');
 if(!s || /[^A-Z2-7]/.test(s)) throw new Error('Secret harus berupa Base32 yang valid.');
 let value=0,bits=0,out=[];for(const c of s){value=(value<<5)|alphabet.indexOf(c);bits+=5;if(bits>=8){bits-=8;out.push((value>>>bits)&255);}}
 if(out.length<10) throw new Error('Secret OTP terlalu pendek.');return new Uint8Array(out);
}
async function aesKey(secret,usage){return crypto.subtle.importKey('raw',unb64(secret),'AES-GCM',false,[usage]);}
export async function encrypt(text,secret){const iv=crypto.getRandomValues(new Uint8Array(12));return b64(iv)+'.'+b64(await crypto.subtle.encrypt({name:'AES-GCM',iv},await aesKey(secret,'encrypt'),enc.encode(text)));}
export async function decrypt(text,secret){const [iv,cipher]=text.split('.');return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv)},await aesKey(secret,'decrypt'),unb64(cipher)));}
export async function totp(secret,{time=Date.now(),period=30,digits=6,algorithm='SHA-1'}={}){
 const counter=BigInt(Math.floor(time/1000/period));const bytes=new Uint8Array(8);new DataView(bytes.buffer).setBigUint64(0,counter);
 const key=await crypto.subtle.importKey('raw',decode32(secret),{name:'HMAC',hash:algorithm},false,['sign']);
 const mac=new Uint8Array(await crypto.subtle.sign('HMAC',key,bytes));const o=mac.at(-1)&15;
 const n=((mac[o]&127)<<24)|(mac[o+1]<<16)|(mac[o+2]<<8)|mac[o+3];return String(n%10**digits).padStart(digits,'0');
}
export {shiftWindow} from '../public/attendance-rules.js';
export function isLegacySecret(value){return value.startsWith('legacyhex$');}
export async function decryptStoredSecret(value,env){
 if(!isLegacySecret(value))return decrypt(value,env.OTP_ENCRYPTION_KEY);
 if(!env.LEGACY_OTP_ENCRYPTION_KEY)throw Object.assign(new Error('OTP lama belum aktif: kunci enkripsi aplikasi sebelumnya diperlukan.'),{status:503});
 const [ivHex,cipherHex]=value.slice('legacyhex$'.length).split('.'),fromHex=s=>Uint8Array.from(s.match(/../g)||[],h=>parseInt(h,16));
 if(!/^[0-9a-f]+$/i.test(ivHex||'')||!/^[0-9a-f]+$/i.test(cipherHex||''))throw Error('Format OTP lama tidak valid.');
 const raw=env.LEGACY_OTP_ENCRYPTION_KEY,candidates=[];
 if(/^[0-9a-f]{64}$/i.test(raw))candidates.push(fromHex(raw));
 try{const bytes=unb64(raw);if(bytes.length===32)candidates.push(bytes);}catch{}
 candidates.push(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(raw))));
 for(const bytes of candidates){try{const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt']);return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:fromHex(ivHex)},key,fromHex(cipherHex)));}catch{}}
 throw Object.assign(new Error('Kunci enkripsi OTP lama tidak cocok. Periksa konfigurasi aplikasi sebelumnya.'),{status:503});
}
