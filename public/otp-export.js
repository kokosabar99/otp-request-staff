export const exportEscape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function buildOtpAuthUri(account,secret){
 const issuer=String(account.issuer||''),label=issuer?issuer+':'+account.label:account.label;
 const uri=new URL('otpauth://totp/'+encodeURIComponent(label));
 uri.searchParams.set('secret',String(secret).toUpperCase().replace(/[\s=\-]/g,''));
 if(issuer)uri.searchParams.set('issuer',issuer);
 uri.searchParams.set('algorithm',(account.algorithm||'SHA-1').replace('-',''));
 uri.searchParams.set('digits',String(account.digits||6));uri.searchParams.set('period',String(account.period||30));
 return uri.toString();
}
export function svgImageUrl(svg){return 'data:image/svg+xml;base64,'+btoa(Array.from(new TextEncoder().encode(svg),b=>String.fromCharCode(b)).join(''));}
export function qrExportDocument(entries,{demo=false,migration=false}={}){
 const instruction=migration?'Google Authenticator: pilih Transfer kode → Impor kode, lalu pindai semua QR batch secara berurutan.':'Pindai setiap QR melalui menu tambah akun di aplikasi authenticator.';
 return `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>OTP Request — Ekspor QR</title><style>body{font:15px system-ui,sans-serif;color:#203330;background:#f6f5f1;margin:0;padding:24px}main{max-width:${migration?'640':'1100'}px;margin:auto}h1{font-size:25px}.note{color:#725321}section{display:grid;grid-template-columns:${migration?'1fr':'repeat(auto-fit,minmax(280px,1fr))'};gap:20px}article{background:#fff;border:1px solid #ddd7c8;border-radius:16px;padding:20px;text-align:center;break-inside:avoid}h2{font-size:17px;overflow-wrap:anywhere}p{overflow-wrap:anywhere}.qr{width:${migration?'350':'320'}px;max-width:100%;margin:16px auto;background:#fff}.qr img{display:block;width:100%;height:auto;image-rendering:pixelated}ul{text-align:left;max-width:550px;margin:12px auto}a{color:#725321}@media print{body{background:#fff;padding:0}article{break-after:page}a{display:none}}</style><main><h1>OTP Request — ${migration?'Transfer Google Authenticator':'Ekspor QR'}${demo?' · DATA CONTOH':''}</h1><p class="note">QR berisi kunci 2FA. Simpan file ini secara pribadi. ${instruction}${demo?' Semua QR di file demo menggunakan secret contoh.':''}</p><section>${entries.map(e=>`<article><h2>${exportEscape(e.label)}</h2><p>${exportEscape(e.owner_name||'')}</p><div class="qr"><img src="${e.png||svgImageUrl(e.svg)}" alt="QR ${exportEscape(e.label)}"></div>${e.accountNames?'<ul>'+e.accountNames.map(name=>'<li>'+exportEscape(name)+'</li>').join(''):'<p>'+exportEscape(e.issuer||'Authenticator')+' · '+exportEscape(e.digits||6)+' digit · '+exportEscape(e.period||30)+' detik</p>'}</article>`).join('')}</section></main></html>`;
}
