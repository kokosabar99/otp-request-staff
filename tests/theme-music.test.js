import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createThemeMusic} from '../public/theme-music.js';
import {readFileSync,statSync} from 'node:fs';
function fixture(){
 const values=new Map(),audio=[],events=[];let block=false;
 const controller=createThemeMusic({
  storage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},
  makeAudio:()=>{const a={src:'',plays:0,pauses:0,loop:false,getAttribute(){return this.src;},
   play(){this.plays++;return block?Promise.reject(Object.assign(new Error('Gesture required'),{name:'NotAllowedError'})):Promise.resolve();},
   pause(){this.pauses++;},removeAttribute(){this.src='';},load(){this.loaded=true;}};audio.push(a);return a;},
  onChange:s=>events.push(s)
 });
 return {controller,values,audio,events,block(v){block=v;}};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('all role preferences default to off; start only after click and preserve account preference',async()=>{
 const {controller:c,audio,values}=fixture();
 c.setContext('staff1','christmas');assert.equal(audio.length,0);assert.equal(c.snapshot().active,false);
 c.toggle();await settle();assert.equal(audio.length,1);assert.equal(audio[0].loop,true);assert.match(audio[0].src,/christmas.mp3/);assert.equal(c.snapshot().status,'playing');
 c.setContext('staff1','christmas');assert.equal(audio[0].plays,1);
 c.setContext('staff2','christmas');assert.equal(audio[0].src,'');assert.equal(c.snapshot().active,false);assert.equal(values.get('otp-theme-music:v1:staff1'),'1');
 c.setContext('staff1','eid');await settle();assert.match(audio[1].src,/eid.mp3/);
 c.toggle();assert.equal(c.snapshot().active,false);assert.equal(values.get('otp-theme-music:v1:staff1'),'0');
 c.setContext('staff1','new-year');assert.equal(audio[1].plays,1);
});
test('applied theme metadata changes switch enabled soundtrack, reuse one player and stop at logout',async()=>{
 const {controller:c,audio}=fixture();
 c.setContext('user','christmas');c.toggle();await settle();
 for(const preset of ['new-year','lunar-new-year','eid','independence','classic','custom']){
  c.setContext('user',preset);await settle();
  assert.match(audio[0].src,new RegExp('/'+(preset==='custom'?'classic':preset)+'\\.mp3'));
  assert.equal(c.snapshot().active,true);assert.equal(audio.length,1);
 }
 assert.equal(audio[0].plays,6);c.setContext(null,'classic');assert.equal(c.snapshot().active,false);assert.equal(audio[0].src,'');assert.equal(audio[0].loaded,true);
});
test('blocked autoplay can be retried by clicking and does not retry on every poll',async()=>{
 const f=fixture(),c=f.controller;
 f.values.set('otp-theme-music:v1:staff','1');f.block(true);c.setContext('staff','eid');await settle();
 assert.equal(c.snapshot().status,'blocked');assert.equal(c.snapshot().active,false);
 c.setContext('staff','eid');assert.equal(f.audio[0].plays,1);f.block(false);c.toggle();await settle();assert.equal(c.snapshot().status,'playing');
});
test('a late play resolution cannot reactivate disabled music',async()=>{
 let resolve;
 const c=createThemeMusic({makeAudio:()=>({src:'',getAttribute(){return this.src;},play(){return new Promise(r=>resolve=r)},pause(){}})});
 c.setContext('a','classic');c.toggle();c.toggle();resolve();await settle();assert.equal(c.snapshot().active,false);
});
test('all six MP3s exist and stay under the lightweight 150KB budget each',()=>{
 for(const name of ['christmas','new-year','lunar-new-year','eid','independence','classic']){
  const file=new URL('../public/assets/music/'+name+'.mp3',import.meta.url);assert(statSync(file).size>10000&&statSync(file).size<150000);
 }
 const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(app,/icon\('bell'\).*?themeMusicButton\(\)/);
 assert.match(app,/themeMusic\.setContext\(state\?\.user\?\.id,preset\)/);
});
