export const shiftTime=value=>String(value||'00:00').slice(0,5)+':00';
export const wibTime=(value=new Date())=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(value));
export function shiftWindow(shift,now=new Date()){
 const local=new Date(now.getTime()+7*3600000),day=local.toISOString().slice(0,10);
 const minutes=local.getUTCHours()*60+local.getUTCMinutes(),parse=s=>Number(s.slice(0,2))*60+Number(s.slice(3,5));
 const start=parse(shift.start_time),end=parse(shift.end_time),overnight=end<=start;
 let date=day;if(overnight&&minutes<720)date=new Date(local.getTime()-86400000).toISOString().slice(0,10);
 const startAt=new Date(date+'T'+shiftTime(shift.start_time)+'+07:00');
 const endAt=new Date(startAt.getTime()+((end-start+1440)%1440||1440)*60000);
 // The full starting minute is ON TIME, including second 59.999.
 return {date,startAt,endAt,late:Math.max(0,Math.floor((now-startAt)/60000))};
}
export function attendanceLateMinutes(row,shift){return shift&&row.clock_in?shiftWindow(shift,new Date(row.clock_in)).late:Number(row.late_minutes)||0;}

export function attendanceCycleDay(shift,now=new Date()){
 const local=new Date(new Date(now).getTime()+7*3600000);
 if(shift&&shift.end_time<=shift.start_time&&local.getUTCHours()<12)local.setUTCDate(local.getUTCDate()-1);
 return local.toISOString().slice(0,10);
}
export function isCurrentAttendance(row,shift,now=new Date()){
 if(!shift)return false;
 const rowDay=row.clock_in?shiftWindow(shift,new Date(row.clock_in)).date:String(row.work_date).slice(0,10);
 return rowDay===attendanceCycleDay(shift,now)&&(!row.clock_in||new Date(row.clock_in)<=new Date(now));
}
