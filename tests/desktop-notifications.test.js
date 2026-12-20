import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequestNotifier} from '../public/desktop-notifications.js';
const pending=(id,extra={})=>({id,staff_id:'staff',account_id:'otp',status:'pending',expires_at:new Date(60000).toISOString(),...extra});
function harness(permission='granted'){
 const shown=[],timers=new Map(),storage=new Map();let id=0,clicked=0;
 class FakeNotification{static permission=permission;static async requestPermission(){return this.permission;}constructor(title,options){Object.assign(this,{title,options,closed:false});shown.push(this);}close(){this.closed=true;this.onclose?.();}}
 const notifier=createRequestNotifier({NotificationClass:FakeNotification,schedule(fn,delay){const key=++id;timers.set(key,{fn,delay});return key;},cancel(key){timers.delete(key);},now:()=>1000,onClick(){clicked++;},storage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
 const snapshot=requests=>({user:{id:'manager',role:'CS LINE'},staff:[{id:'staff',name:'Raka'}],accounts:[{id:'otp',label:'Admin Raka',secret:'NEVER EXPOSE'}],requests});
 return {notifier,shown,timers,snapshot,get clicked(){return clicked;}};
}
test('new pending IDs notify even when queue count stays equal, repeated polls do not notify twice; close after 10 seconds',()=>{
 const h=harness();h.notifier.sync(h.snapshot([pending('old')]));assert.equal(h.shown.length,0);
 h.notifier.sync(h.snapshot([pending('old',{status:'approved'}),pending('new')]));assert.equal(h.shown.length,1);assert(h.shown[0].title.includes('Raka'));assert(h.shown[0].options.body.includes('Admin Raka'));assert(!JSON.stringify(h.shown).includes('NEVER EXPOSE'));
 h.notifier.sync(h.snapshot([pending('new')]));assert.equal(h.shown.length,1);const timer=[...h.timers.values()][0];assert.equal(timer.delay,10000);timer.fn();assert(h.shown[0].closed);
});
test('manual close clears its timer; clicking notification closes it and opens dashboard',()=>{
 const h=harness();h.notifier.sync(h.snapshot([]));h.notifier.sync(h.snapshot([pending('one')]));h.shown[0].close();assert.equal(h.timers.size,0);
 h.notifier.sync(h.snapshot([pending('two')]));h.shown[1].onclick();assert(h.shown[1].closed);assert.equal(h.clicked,1);assert.equal(h.timers.size,0);
});
test('simultaneous requests notify once each, roles and denied permission cannot generate notifications',()=>{
 const h=harness();h.notifier.sync(h.snapshot([]));h.notifier.sync(h.snapshot([pending('one'),pending('two'),pending('hidden',{requester_hidden_at:'now'}),pending('expired',{expires_at:new Date(0).toISOString()})]));assert.equal(h.shown.length,3);
 h.notifier.sync({...h.snapshot([pending('three')]),user:{id:'staff',role:'KASIR'}});assert.equal(h.shown.length,3);assert(h.shown.every(n=>n.closed));
 const denied=harness('denied');denied.notifier.sync(denied.snapshot([]));denied.notifier.sync(denied.snapshot([pending('new')]));assert.equal(denied.shown.length,0);
});
test('permission enable gives a test notification that also closes at 10 seconds',async()=>{
 const h=harness();assert.equal(await h.notifier.enable(),'granted');assert.equal(h.shown.length,1);const timer=[...h.timers.values()][0];assert.equal(timer.delay,10000);timer.fn();assert(h.shown[0].closed);
 const h2=harness('denied');assert.equal(await h2.notifier.enable(),'denied');assert.equal(h2.shown.length,0);
});
