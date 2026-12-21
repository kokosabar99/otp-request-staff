import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import pngjs from 'pngjs';
test('PWA manifest has valid app scope and correctly sized PNG icons including Apple touch icon',async()=>{
 const root=new URL('../public/',import.meta.url),manifest=JSON.parse(await readFile(new URL('manifest.webmanifest',root),'utf8'));assert.equal(manifest.display,'standalone');assert.equal(manifest.start_url,'/');assert.equal(manifest.scope,'/');assert.equal(manifest.name,'OTP Request');
 for(const icon of manifest.icons){const image=pngjs.PNG.sync.read(await readFile(new URL(icon.src.slice(1),root)));assert.equal(icon.sizes,image.width+'x'+image.height);assert.equal(image.width,image.height);assert.equal(icon.type,'image/png');}
 const apple=pngjs.PNG.sync.read(await readFile(new URL('icons/apple-touch-icon.png',root)));assert.equal(apple.width,180);
 const html=await readFile(new URL('index.html',root),'utf8');assert(html.includes('viewport-fit=cover'));assert(!html.includes('user-scalable=no'));assert(html.includes('apple-touch-icon'));assert(html.includes('mobile.css'));
});
test('service worker bypasses APIs and exports and only serves generic offline content after navigation failure',async()=>{
 const listeners={},requests=[],cached=[];const ctx=vm.createContext({URL,self:{location:{origin:'https://otp.test'},addEventListener:(type,fn)=>listeners[type]=fn},fetch:request=>{requests.push(request);return Promise.reject(new Error('offline'));},caches:{match:async path=>{cached.push(path);return 'GENERIC OFFLINE PAGE';}}});
 vm.runInContext(await readFile(new URL('../public/sw.js',import.meta.url),'utf8'),ctx);
 for(const [url,method] of [['/api/state','GET'],['/api/accounts/export','POST'],['/api/accounts/live-codes','GET'],['/api/accounts/import','POST'],['/private-qr-export.png','GET']]){let responded=false;listeners.fetch({request:{url:'https://otp.test'+url,method,mode:'cors'},respondWith(){responded=true;}});assert.equal(responded,false);}
 let result;listeners.fetch({request:{url:'https://otp.test/',method:'GET',mode:'navigate'},respondWith(promise){result=promise;}});assert.equal(await result,'GENERIC OFFLINE PAGE');assert.deepEqual(cached,['/offline.html']);assert.equal(requests.length,1);
});
