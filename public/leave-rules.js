import {isCurrentAttendance} from './attendance-rules.js';
// Periode cuti mencakup tanggal mulai dan selesai, berdasarkan tanggal WIB.
export const dateKey = value => value instanceof Date ? value.toISOString().slice(0,10) : String(value).slice(0,10);
export function validLeaveDates(start,end) {
 const valid=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
 return valid(start)&&valid(end)&&start<=end;
}
export function isOnLeave(leaves,staffId,day){return leaves.some(l=>l.staff_id===staffId&&!l.cancelled_at&&dateKey(l.start_date)<=day&&dateKey(l.end_date)>=day);}
export function leaveStatus(leave,day){return leave.cancelled_at?'cancelled':dateKey(leave.start_date)>day?'upcoming':dateKey(leave.end_date)<day?'ended':'active';}
export function rosterStats(staff,attendance,leaves,day,shifts=null,now=new Date()){
 const active=staff.filter(s=>s.active),onLeave=active.filter(s=>isOnLeave(leaves,s.id,day));
 const working=active.filter(s=>!isOnLeave(leaves,s.id,day));
 const present=working.filter(s=>attendance.some(a=>a.staff_id===s.id&&(shifts?isCurrentAttendance(a,shifts.find(shift=>shift.id===a.shift_id),now):attendanceDay(a)===day)));
 return {total:active.length,onLeave:onLeave.length,scheduled:working.length,present:present.length,absent:working.length-present.length,percentage:working.length?Math.round(present.length/working.length*100):0};
}

// Dashboard uses the calendar day of Clock In in WIB; work_date remains the shift's reporting date.
export function attendanceDay(row){return row.clock_in?new Date(row.clock_in).toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'}):dateKey(row.work_date);}

// The end date is inclusive: staff return the following WIB calendar day.
export function returningTomorrow(leaves,staffId,day){
 const next=new Date(day+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+1);
 return isOnLeave(leaves,staffId,day)&&!isOnLeave(leaves,staffId,next.toISOString().slice(0,10));
}
