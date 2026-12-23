// Public static tracks; no credentials, database queries, or audio downloads by default.
const tracks=Object.freeze({
 christmas:'christmas','new-year':'new-year','lunar-new-year':'lunar-new-year',
 eid:'eid',independence:'independence',classic:'classic',custom:'classic'
});
export function createThemeMusic({storage,makeAudio=()=>new Audio(),onChange=()=>{},foreground=true}={}){
 let user=null,track=null,player=null,wanted=false,status='off',attempt=0;
 let visible=!!foreground;
 const key=()=>`otp-theme-music:v1:${user}`;
 const snapshot=()=>({active:status==='playing'||status==='starting',status,wanted,track});
 const notify=()=>onChange(snapshot());
 const save=()=>{try{storage?.setItem(key(),wanted?'1':'0');}catch{}};
 function pause(release=false){
  attempt++;status='off';
  if(player){
   try{player.pause();if(release){player.removeAttribute('src');player.load();}}catch{}
   if(release)player=null;
  }
 }
 function play(){
  if(!user||!wanted||!track||!visible){if(user&&wanted){status='paused';notify();}return;}
  const token=++attempt;
  status='starting';notify();
  try{
   if(!player){player=makeAudio();player.loop=true;player.preload='none';try{player.volume=.23;}catch{}}
   const path=`/assets/music/${track}.mp3?v=2`;
   if(player.getAttribute('src')!==path)player.src=path;
   const current=player;
   const reflects=()=>token===attempt&&current===player&&wanted&&visible;
   current.onerror=()=>{if(reflects()){status='unavailable';notify();}};
   // Invoke synchronously from the click handler to support mobile user-gesture policies.
   Promise.resolve(player.play()).then(()=>{
    if(reflects()){status='playing';notify();}
   }).catch(error=>{
    if(reflects()){status=error?.name==='NotAllowedError'?'blocked':'unavailable';notify();}
   });
  }catch{if(token===attempt){status='unavailable';notify();}}
 }
 function setContext(userId,preset){
  const nextUser=userId==null?null:String(userId),nextTrack=tracks[preset]||'classic';
  if(nextUser!==user){
   pause(true);user=nextUser;track=nextUser?nextTrack:null;wanted=false;
   if(user){try{wanted=storage?.getItem(key())==='1';}catch{}}
   if(wanted)play();else notify();
   return;
  }
  if(!user||track===nextTrack)return;
  pause();track=nextTrack;
  if(wanted)play();else notify();
 }
 function toggle(){
  if(!user)return;
  if(status==='playing'||status==='starting'||status==='paused'){
   wanted=false;save();pause();notify();
  }else{
   wanted=true;save();play();
  }
 }
 function setForeground(active){
  const next=!!active;
  if(next===visible)return;
  visible=next;
  if(!visible){
   pause();status=user&&wanted?'paused':'off';notify();
  }else if(user&&wanted)play();
 }
 return {setContext,toggle,setForeground,snapshot};
}
