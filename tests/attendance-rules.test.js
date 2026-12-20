import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shiftWindow,shiftTime,wibTime,attendanceLateMinutes,attendanceCycleDay,isCurrentAttendance} from '../public/attendance-rules.js';
test('starting minute is ON TIME through second 59.999; next minute is late regardless of old tolerance',()=>{
 for(const [start,end] of [['07:45','19:45'],['19:45','07:45'],['10:12','18:00']]){
  const shift={start_time:start,end_time:end,tolerance:180};
  for(const second of ['00.000','59.000','59.999'])assert.equal(shiftWindow(shift,new Date(`2026-11-16T${start}:${second}+07:00`)).late,0);
  const next=new Date(`2026-11-16T${start}:00+07:00`);next.setMinutes(next.getMinutes()+1);assert.equal(shiftWindow(shift,next).late,1);
  assert.equal(shiftWindow(shift,new Date(next.getTime()-1)).late,0);
 }
 const shift={start_time:'19:45',end_time:'07:45',tolerance:15},night=shiftWindow(shift,new Date('2026-11-17T03:00:00+07:00'));assert.equal(night.date,'2026-11-16');assert(night.late>0);
 assert.equal(attendanceLateMinutes({clock_in:'2026-11-16T07:46:00+07:00',late_minutes:0},{start_time:'07:45',end_time:'19:45',tolerance:15}),1);
});
test('all displayed times include seconds and use colons in WIB',()=>{
 assert.equal(shiftTime('07:45'),'07:45:00');assert.equal(shiftTime('19:45:00'),'19:45:00');assert.equal(wibTime('2026-11-16T08:25:28Z'),'15:25:28');assert.equal(wibTime('2026-11-16T17:00:00Z'),'00:00:00');
});

test('night dashboard resets at noon WIB while morning resets at midnight',()=>{
 const night={start_time:'19:45',end_time:'07:45'},morning={start_time:'07:45',end_time:'19:45'};
 const n={clock_in:'2026-11-01T19:45:00+07:00',work_date:'2026-11-01'};
 for(const time of ['2026-11-01T23:59:59+07:00','2026-11-02T00:00:00+07:00','2026-11-02T07:45:00+07:00','2026-11-02T11:59:59+07:00']){
  assert(isCurrentAttendance(n,night,new Date(time)));assert.equal(attendanceCycleDay(night,new Date(time)),'2026-11-01');
 }
 assert(!isCurrentAttendance(n,night,new Date('2026-11-02T12:00:00+07:00')));
 assert.equal(attendanceCycleDay(night,new Date('2026-11-02T12:00:00+07:00')),'2026-11-02');
 const m={clock_in:'2026-11-01T07:45:00+07:00'};
 assert(isCurrentAttendance(m,morning,new Date('2026-11-01T23:59:59+07:00')));
 assert(!isCurrentAttendance(m,morning,new Date('2026-11-02T00:00:00+07:00')));
 const late={clock_in:'2026-11-02T02:00:00+07:00'};
 assert(isCurrentAttendance(late,night,new Date('2026-11-02T07:45:00+07:00')));
 assert.equal(shiftWindow(night,new Date('2026-11-02T07:45:00+07:00')).date,'2026-11-01');
 assert.equal(attendanceCycleDay(night,new Date('2027-01-01T00:00:00+07:00')),'2026-12-31');
});
