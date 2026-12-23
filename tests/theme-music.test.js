import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createThemeMusic} from '../public/theme-music.js';
import {readFileSync,statSync} from 'node:fs';
function fixture(foreground=true){
 const values=new Map(),audio=[],events=[];let block=false;
 const controller=createThemeMusic({
  storage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},
  makeAudio:()=>{const a={src:'',plays:0,pauses:0,loop:false,getAttribute(){return this.src;},
   play(){this.plays++;return block?Promise.reject(Object.assign(new Error('Gesture required'),{name:'NotAllowedError'})):Promise.resolve();},
   pause(){this.pauses++;},removeAttribute(){this.src='';},load(){this.loaded=true;}};audio.push(a);return a;},
  onChange:s=>events.push(s),foreground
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
test('all six MP3s exist and stay under the lightweight 220KB budget each',()=>{
 for(const name of ['christmas','new-year','lunar-new-year','eid','independence','classic']){
  const file=new URL('../public/assets/music/'+name+'.mp3',import.meta.url);assert(statSync(file).size>10000&&statSync(file).size<220000);
 }
 const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(app,/icon\('bell'\).*?themeMusicButton\(\)/);
 assert.match(app,/themeMusic\.setContext\(state\?\.user\?\.id,preset\)/);
});

test('leaving the browser tab pauses immediately without disabling the preference; returning resumes once',async()=>{
 const {controller:c,audio,values}=fixture();
 c.setContext('a','christmas');c.toggle();await settle();
 assert.equal(c.snapshot().status,'playing');assert.match(audio[0].src,/christmas\.mp3\?v=2$/);
 c.setForeground(false);assert.equal(c.snapshot().status,'paused');assert.equal(audio[0].pauses,1);
 assert.equal(values.get('otp-theme-music:v1:a'),'1');
 c.setForeground(false);c.setContext('a','christmas');assert.equal(audio[0].plays,1);
 c.setForeground(true);await settle();assert.equal(audio[0].plays,2);assert.equal(c.snapshot().status,'playing');
 c.toggle();c.setForeground(false);c.setForeground(true);await settle();
 assert.equal(audio[0].plays,2);assert.equal(c.snapshot().status,'off');
});
test('hidden tab never downloads or starts music on login or scheduled theme changes',async()=>{
 const {controller:c,audio,values}=fixture(false);
 values.set('otp-theme-music:v1:a','1');c.setContext('a','christmas');
 assert.equal(audio.length,0);assert.equal(c.snapshot().status,'paused');
 c.setContext('a','eid');c.setContext('a','new-year');assert.equal(audio.length,0);
 c.setForeground(true);await settle();assert.equal(audio.length,1);assert.match(audio[0].src,/new-year/);
 c.setForeground(false);c.setContext('a','independence');assert.equal(audio[0].plays,1);
 c.setForeground(true);await settle();assert.match(audio[0].src,/independence/);
 c.setForeground(false);c.setContext(null,'classic');c.setForeground(true);assert.equal(c.snapshot().status,'off');
});
test('pending music promise cannot reactivate sound after tab loses focus',async()=>{
 let resolve,pauses=0;
 const c=createThemeMusic({makeAudio:()=>({src:'',getAttribute(){return this.src;},play(){return new Promise(r=>resolve=r)},pause(){pauses++}})});
 c.setContext('a','classic');c.toggle();c.setForeground(false);
 assert.equal(c.snapshot().status,'paused');assert.equal(pauses,1);
 resolve();await settle();assert.equal(c.snapshot().status,'paused');assert.equal(c.snapshot().active,false);
 const code=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(code,/document\.addEventListener\('visibilitychange',syncMusicForeground\)/);
 assert.match(code,/window\.addEventListener\('blur',\(\)=>themeMusic\.setForeground\(false\)\)/);
 assert.match(code,/window\.addEventListener\('focus',syncMusicForeground\)/);
 assert.match(code,/window\.addEventListener\('pagehide'/);
});
