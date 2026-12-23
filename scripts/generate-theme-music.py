"""Fresh festive arrangements for OTP Request.

Uses system FluidSynth + TimGM6mb General MIDI soundfont (not distributed with
this project). Requires libfluidsynth, a compatible GM soundfont, NumPy, ffmpeg.
Set OTP_SOUNDFONT to use a different local GM soundfont. The traditional
Jingle Bells (James Lord Pierpont, 1857) and Auld Lang Syne melodies are public
domain; all other melodies and all arrangements here are original.
"""
from pathlib import Path
import ctypes as C
import ctypes.util
import os
import numpy as np
import subprocess
import tempfile
import wave

RATE=32000
DEST=Path(__file__).resolve().parent.parent/'public/assets/music'
DEST.mkdir(parents=True,exist_ok=True)
FONT=os.environ.get('OTP_SOUNDFONT','/usr/share/sounds/sf2/TimGM6mb.sf2')
lib=C.CDLL(ctypes.util.find_library('fluidsynth') or 'libfluidsynth.so.3')
P=C.c_void_p
I=C.c_int
D=C.c_double
S=C.c_char_p
def bind(name,args,ret=I):
 f=getattr(lib,name);f.argtypes=args;f.restype=ret;return f
new_settings=bind('new_fluid_settings',[],P)
setnum=bind('fluid_settings_setnum',[P,S,D])
new_synth=bind('new_fluid_synth',[P],P)
sfload=bind('fluid_synth_sfload',[P,S,I])
select=bind('fluid_synth_program_select',[P,I,I,I,I])
noteon=bind('fluid_synth_noteon',[P,I,I,I])
noteoff=bind('fluid_synth_noteoff',[P,I,I])
cc=bind('fluid_synth_cc',[P,I,I,I])
write=bind('fluid_synth_write_s16',[P,I,P,I,I,P,I,I])
delete_synth=bind('delete_fluid_synth',[P],None)
delete_settings=bind('delete_fluid_settings',[P],None)

# Every list contains one measure with (pitch, beats); bare pitches = one beat.
def bars(*rows):
 return [[(x,1) if isinstance(x,int) else x for x in row] for row in rows]
jingle=bars(
 [76,76,(76,2)],[76,76,(76,2)],[76,79,72,74],[(76,4)],
 [77,77,77,77],[77,76,76,(76,.5),(76,.5)],[76,74,74,76],[(74,2),(79,2)],
 [76,76,(76,2)],[76,76,(76,2)],[76,79,72,74],[(76,4)],
 [77,77,77,77],[77,76,76,(76,.5),(76,.5)],[79,79,77,74],[(72,4)])
auld=bars(
 [(72,1.5),(72,.5),72,76],[(74,1.5),(72,.5),74,76],[(72,1.5),(72,.5),76,79],[(81,3),81],
 [(79,1.5),(76,.5),76,72],[(74,1.5),(72,.5),74,76],[(72,1.5),(69,.5),69,67],[(72,3),67],
 [(81,1.5),(79,.5),76,76],[(72,1.5),(74,.5),72,74],[(81,1.5),(79,.5),76,76],[(79,3),81],
 [(79,1.5),(76,.5),76,72],[(74,1.5),(72,.5),74,76],[(72,1.5),(69,.5),69,67],[(72,3),67])
imlek=bars(
 [74,(76,.5),(78,.5),81,78],[76,(74,.5),(71,.5),74,76],[(78,.5),(81,.5),83,81,78],[76,74,(69,2)],
 [74,76,(78,.5),(81,.5),86],[83,81,78,76],[74,71,74,78],[(76,2),74,0],
 [86,(83,.5),(81,.5),78,81],[83,81,78,76],[74,76,78,81],[(83,2),81,78],
 [81,83,86,88],[86,83,81,78],[(76,.5),(78,.5),81,76,74],[(74,4)])
eid=bars(
 [74,(76,.5),(77,.5),81,77],[76,74,(70,.5),(74,.5),77],[79,(77,.5),(76,.5),74,76],[73,76,(81,2)],
 [82,81,(77,.5),(76,.5),74],[77,74,70,74],[76,79,81,79],[76,73,(74,2)],
 [(81,.5),(82,.5),84,82,81],[77,81,(82,.5),(81,.5),77],[79,81,84,79],[76,73,(81,2)],
 [86,(84,.5),(82,.5),81,77],[82,81,77,74],[76,79,(77,.5),(76,.5),73],[(74,4)])
march=bars(
 [(72,.5),(76,.5),79,79,84],[83,79,74,79],[77,(81,.5),(84,.5),81,77],[76,79,(84,2)],
 [81,84,88,84],[81,77,72,77],[74,79,83,86],[(84,3),79],
 [84,(84,.5),(83,.5),81,79],[77,81,84,86],[88,86,(84,.5),(83,.5),81],[79,76,(72,2)],
 [81,(84,.5),(88,.5),86,84],[81,77,84,81],[79,83,86,88],[(84,4)])
classic=bars(
 [72,76,79,83],[81,76,72,76],[69,72,76,77],[74,71,79,0],
 [76,79,83,79],[72,76,81,84],[81,77,72,69],[71,74,(72,2)],
 [84,83,79,76],[81,79,76,72],[77,76,72,69],[74,79,83,0],
 [76,79,84,83],[81,76,72,76],[77,74,71,67],[(72,4)])
# GM program numbers are zero-based. Chords: root MIDI, quality.
CMA=(60,'maj'); FMA=(53,'maj'); GMA=(55,'maj'); G7=(55,'7'); AM=(57,'min'); DM=(62,'min')
D=(62,'maj'); B=(59,'min'); G=(55,'maj'); A=(57,'maj'); BB=(58,'maj')
THEMES={
 'christmas':(138,jingle,[CMA,CMA,CMA,CMA,FMA,CMA,G7,G7,CMA,CMA,CMA,CMA,FMA,CMA,G7,CMA],(9,56,1,33,48),'christmas'),
 'new-year':(126,auld,[CMA,GMA,CMA,FMA,CMA,GMA,AM,CMA,FMA,CMA,FMA,GMA,CMA,GMA,AM,CMA],(56,11,1,34,49),'party'),
 'lunar-new-year':(144,imlek,[D,B,G,A,D,B,G,A,D,B,G,A,D,B,G,D],(107,73,106,33,48),'lunar'),
 'eid':(132,eid,[DM,BB,(60,'maj'),A,DM,BB,(60,'maj'),A,DM,BB,(60,'maj'),A,DM,BB,A,DM],(24,75,104,32,48),'eid'),
 'independence':(134,march,[CMA,GMA,FMA,CMA,AM,FMA,G7,CMA,AM,FMA,G7,CMA,AM,FMA,G7,CMA],(56,60,61,58,48),'march'),
 'classic':(112,classic,[CMA,AM,FMA,G7,(64,'min'),AM,FMA,G7,CMA,AM,FMA,G7,(64,'min'),AM,FMA,CMA],(0,11,26,33,4),'jazz')
}

def render(name,bpm,melody,harmony,programs,style):
 beat=60/bpm
 duration=4*len(melody)*beat
 events=[]
 def add(ch,pitch,start,dur,vel):
  if pitch<=0:return
  st=max(0,round(start*beat*RATE));en=max(st+1,round((start+dur)*beat*RATE))
  events.append((st,1,ch,pitch,vel));events.append((en,0,ch,pitch,0))
 def hit(p,start,vel=65):add(9,p,start,.09,vel)
 for b,(phrase,(root,q)) in enumerate(zip(melody,harmony)):
  t=b*4;third=3 if q=='min' else 4
  chord=[root,root+third,root+7]
  if q=='7':chord.append(root+10)
  # Melody with syncopation, a second instrument, and answering notes.
  at=t
  for i,(pitch,beats) in enumerate(phrase):
   if pitch:
    add(0,pitch,at,beats*.88,92 if i==0 else 83)
    if style in ('christmas','march','party') and (b>=8 or i==0):
     add(1,pitch-12,at,beats*.80,53 if style=='christmas' else 67)
    elif style in ('lunar','eid','jazz') and (i%2==0 or b>=8):
     add(1,pitch if style=='eid' else pitch-12,at+.04,beats*.72,58)
   at+=beats
  # Warm backing, moving acoustic bass and rhythmic piano/string chords.
  for p in chord[:3]:add(4,p-12,t,3.8,40 if style!='march' else 48)
  for i in range(4):
   bass=root-24 if i%2==0 else root-17
   add(3,bass,t+i,.82,76 if i%2==0 else 64)
  for i,off in enumerate([.5,1.5,2.5,3.5]):
   for p in chord:
    add(2,p,t+off,.34 if style!='jazz' else .43,48 if i%2==0 else 57)
  # Subtle lead fills and rhythmic percussion vary between celebrations.
  if style=='christmas':
   for i in range(8):hit(54,t+i*.5,56 if i%2==0 else 38)
   for i in [0,2]:hit(36,t+i,70)
   for i in [1,3]:hit(38,t+i,56)
   if b%4==3:hit(53,t+3.5,58)
  elif style=='party':
   for i in range(4):hit(36,t+i,84);hit(42,t+i+.5,55)
   for i in [1,3]:hit(39,t+i,85);hit(38,t+i,65)
   if b in [0,4,8,12,15]:hit(49,t,74);add(2,root+24,t,1,70)
  elif style=='lunar':
   for off,vel in [(0,95),(1.5,70),(2,88),(3,74),(3.5,65)]:hit(41,t+off,vel)
   for off in [.5,1,2.5,3.75]:hit(56,t+off,65)
   if b%4==0:hit(49,t,88)
  elif style=='eid':
   for off,p,vel in [(0,64,84),(.75,63,58),(1.5,62,73),(2,64,81),(2.75,63,56),(3.25,62,72),(3.5,54,62)]:hit(p,t+off,vel)
   if b%4==3:hit(54,t+3.75,72)
  elif style=='march':
   for i in range(4):
    hit(36 if i%2==0 else 38,t+i,90 if i%2==0 else 80)
    hit(40,t+i+.5,54)
   if b%4==3:
    for off in [3.25,3.5,3.75]:hit(38,t+off,75)
    hit(49,t,78)
  else:
   hit(36,t,62);hit(36,t+2,57);hit(37,t+1,49);hit(37,t+3,49)
   for i in range(8):hit(42,t+i*.5,34 if i%2 else 45)
 # Render a stereo instrumental with FluidSynth using licensed local GM samples.
 settings=new_settings();setnum(settings,b'synth.sample-rate',RATE);setnum(settings,b'synth.gain',.65)
 synth=new_synth(settings)
 try:
  sf=sfload(synth,os.fsencode(FONT),1)
  if sf<0:raise RuntimeError('Cannot load GM soundfont: '+FONT)
  for ch,program in enumerate(programs):
   if select(synth,ch,sf,0,program)<0:raise RuntimeError(f'GM program {program} unavailable')
   cc(synth,ch,7,[110,88,89,98,82][ch]);cc(synth,ch,10,[64,84,41,64,58][ch])
  select(synth,9,sf,128,0);cc(synth,9,7,94)
  frames=round(duration*RATE);out=np.zeros((frames,2),np.int16)
  at=0
  def block(end):
   nonlocal at
   end=min(end,frames)
   if end<=at:return
   buf=out[at:end];addr=C.c_void_p(buf.ctypes.data)
   write(synth,end-at,addr,0,2,addr,1,2);at=end
  for pos,on,ch,p,v in sorted(events):
   block(pos)
   if pos>=frames:break
   if on:noteon(synth,ch,p,v)
   else:noteoff(synth,ch,p)
  block(frames)
 finally:
  delete_synth(synth);delete_settings(settings)
 mono=out.astype(np.float64).mean(axis=1)/32768
 # New-year sparkles: small, quiet crackling bursts, behind the band.
 if style=='party':
  rng=np.random.default_rng(2027)
  for bar in [0,4,8,12,15]:
   pos=int((bar*4+3.0)*beat*RATE);length=min(int(.65*RATE),len(mono)-pos)
   if length<=0:continue
   t=np.arange(length)/RATE;noise=rng.normal(0,1,length)
   filtered=np.convolve(noise,np.ones(6)/6,mode='same')
   mono[pos:pos+length]+=.025*filtered*np.minimum(t/.02,1)*np.exp(-5*t)
 # Smooth first and last 25ms to avoid clicks on autoplay loops.
 ramp=int(.025*RATE)
 mono[:ramp]*=np.linspace(0,1,ramp);mono[-ramp:]*=np.linspace(1,0,ramp)
 mono=np.tanh(mono*1.35);mono*=.83/max(.001,np.max(np.abs(mono)))
 pcm=np.round(mono*32767).astype('<i2').tobytes()
 with tempfile.TemporaryDirectory() as temp:
  wav=Path(temp)/'track.wav'
  with wave.open(str(wav),'wb') as f:
   f.setnchannels(1);f.setsampwidth(2);f.setframerate(RATE);f.writeframes(pcm)
  subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),'-c:a','libmp3lame','-b:a','48k','-ar','32000','-ac','1','-map_metadata','-1',str(DEST/(name+'.mp3'))],check=True)
 print(f'{name}: {duration:.1f}s, {(DEST/(name+".mp3")).stat().st_size} bytes',flush=True)

if __name__=='__main__':
 for name,data in THEMES.items():render(name,*data)
