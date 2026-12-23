import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {versionFrontend} from '../scripts/version-frontend.mjs';

test('frontend version changes when any dependency changes, including nested lazy imports',async()=>{
 const root=await mkdtemp(join(tmpdir(),'otp-release-')),source=join(root,'public'),dist=join(root,'dist');
 try{
  await mkdir(source,{recursive:true});await mkdir(join(source,'vendor'));await mkdir(dist);
  await writeFile(join(source,'index.html'),'<link rel="stylesheet" href="/glass.css?v=old"><script type="module" src="/app.js?v=old"></script>');
  await writeFile(join(source,'app.js'),"import './theme-music.js'; import('./vendor/qr.js')");
  await writeFile(join(source,'glass.css'),'body{color:white}');
  await writeFile(join(source,'theme-music.js'),'export const song=1;');
  await writeFile(join(source,'vendor','qr.js'),'export const qr=1;');
  const rev=await versionFrontend(source,dist);
  const html=await readFile(join(dist,'index.html'),'utf8');
  assert(html.includes('/release/'+rev+'/app.js'));
  assert(html.includes('/release/'+rev+'/glass.css'));
  assert.equal(await readFile(join(dist,'release',rev,'theme-music.js'),'utf8'),'export const song=1;');
  assert.equal(await versionFrontend(source,dist),rev);
  await writeFile(join(source,'theme-music.js'),'export const song=2;');
  const next=await versionFrontend(source,dist);assert.notEqual(next,rev);
  await writeFile(join(source,'vendor','qr.js'),'export const qr=2;');
  assert.notEqual(await versionFrontend(source,dist),next);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('real app release contains music, all JS imports, QR vendor, and updated CSS',async()=>{
 const root=await mkdtemp(join(tmpdir(),'otp-build-'));
 try{
  const rev=await versionFrontend('public',root),html=await readFile(join(root,'index.html'),'utf8'),release=join(root,'release',rev);
  assert.match(html,/\/release\/[a-f0-9]{16}\/app\.js/);
  assert((await readFile(join(release,'app.js'),'utf8')).includes('themeMusicButton()'));
  assert((await readFile(join(release,'theme-music.js'),'utf8')).includes('createThemeMusic'));
  assert((await readFile(join(release,'glass.css'),'utf8')).includes('theme-music-btn'));
  await readFile(join(release,'vendor','qrcode.js'));await readFile(join(release,'vendor','jsQR.js'));
  const headers=await readFile('public/_headers','utf8');assert.match(headers,/\n\/\n  Cache-Control: no-cache/);
 }finally{await rm(root,{recursive:true,force:true});}
});
