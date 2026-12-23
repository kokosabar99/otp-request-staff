"""Render original, loopable seasonal instrumental arrangements into compact MP3s.
Requires Python 3, numpy and ffmpeg; not needed during Cloudflare builds.
"""
from pathlib import Path
import numpy as np
import subprocess
import tempfile
import wave

RATE=32000
DEST=Path(__file__).resolve().parent.parent/'public/assets/music'
DEST.mkdir(parents=True,exist_ok=True)
rng=np.random.default_rng(2312)

# Eight two-beat melody phrases; each number is a MIDI pitch, zero is a rest.
# Each arrangement and harmony were written for this project.
themes={
 'christmas':(96,[60,57,53,55,60,57,53,55],
  [[76,79,81,79],[76,72,74,76],[77,81,84,81],[79,74,71,0],
   [76,79,84,83],[81,76,74,72],[77,76,74,69],[71,74,72,0]],'bell'),
 'new-year':(120,[60,55,57,53,60,55,57,55],
  [[72,76,79,84],[83,79,74,79],[81,84,88,84],[81,77,79,0],
   [84,79,76,79],[83,86,83,79],[81,84,81,76],[74,79,84,0]],'sparkle'),
 'lunar-new-year':(108,[62,59,55,57,62,59,55,57],
  [[74,76,78,81],[83,81,78,76],[74,71,74,79],[76,78,81,0],
   [86,83,81,78],[76,78,81,83],[79,76,74,71],[76,81,74,0]],'pluck'),
 'eid':(100,[62,58,60,57,62,58,60,57],
  [[74,76,77,81],[82,81,77,74],[76,79,81,79],[73,76,81,0],
   [77,76,74,69],[70,74,77,82],[79,77,76,72],[73,76,74,0]],'oud'),
 'independence':(112,[60,55,53,60,57,53,55,60],
  [[72,76,79,79],[74,79,83,79],[77,81,84,81],[76,79,84,0],
   [81,84,88,84],[81,77,72,77],[74,79,83,86],[84,79,72,0]],'brass'),
 'classic':(76,[60,57,53,55,64,57,53,55],
  [[72,0,76,79],[76,0,72,0],[69,72,77,0],[74,0,71,0],
   [76,79,83,0],[72,0,69,76],[77,72,69,0],[71,74,72,0]],'piano')
}
minor={57,59,62,64}
def tone(pitch,seconds,kind):
 n=max(1,int(seconds*RATE));t=np.arange(n)/RATE
 f=440*2**((pitch-69)/12);p=2*np.pi*f*t
 atk=.015;dec=.9
 if kind=='bell':
  z=np.sin(p)+.35*np.sin(2.01*p)+.19*np.sin(3.99*p)+.08*np.sin(6.02*p);dec=4.2;atk=.004
 elif kind=='sparkle':
  z=np.sin(p)+.35*np.sin(2*p)+.14*np.sin(3*p)+.08*np.sin(5.03*p);dec=2.7;atk=.012
 elif kind in ('pluck','oud'):
  z=np.sin(p)+.36*np.sin(2*p)+.26*np.sin(3*p)+.16*np.sin(4*p)+.08*np.sin(6*p);dec=5.1;atk=.006
  z+=.12*np.sin(p*1.003);z*=1+.05*np.sin(t*30)
 elif kind=='flute':
  p+=.38*np.sin(2*np.pi*5.3*t);z=np.sin(p)+.16*np.sin(2*p)+.04*np.sin(3*p);dec=.25;atk=.065
 elif kind=='brass':
  p+=.10*np.sin(2*np.pi*4.5*t);z=np.sin(p)+.45*np.sin(2*p)+.24*np.sin(3*p)+.13*np.sin(4*p);dec=.7;atk=.045
 elif kind=='pad':
  z=.7*np.sin(p)+.24*np.sin(2*p)+.09*np.sin(3*p)+.15*np.sin(p*1.003);dec=.3;atk=.13
 elif kind=='bass':
  z=np.sin(p)+.18*np.sin(2*p);dec=1.25;atk=.025
 else:
  z=np.sin(p)+.25*np.sin(2*p)+.10*np.sin(3.01*p);dec=2.9;atk=.009
 env=np.minimum(t/atk,1)*np.exp(-dec*t)*np.minimum((seconds-t)/.09,1)
 return z*env

def drum(seconds,kind):
 t=np.arange(int(seconds*RATE))/RATE
 noise=rng.uniform(-1,1,len(t));soft=np.convolve(noise,np.ones(8)/8,mode='same')
 if kind=='kick':return np.sin(2*np.pi*(53*t+3.4*(1-np.exp(-t*38))))*np.exp(-t*14)
 if kind=='snare':return (.72*soft+.22*np.sin(2*np.pi*175*t))*np.exp(-t*19)
 if kind=='gong':return (.55*np.sin(2*np.pi*116*t)+.25*np.sin(2*np.pi*173*t)+.15*np.sin(2*np.pi*241*t))*np.exp(-t*2)
 if kind=='firework':return (.62*soft+.15*noise)*np.exp(-t*3.7)*np.minimum(t/.025,1)
 return (noise-soft)*np.exp(-t*36)*.38

def render(name,bpm,roots,melody,lead):
 beat=60/bpm;bar=4*beat;length=round(8*bar*RATE)
 out=np.zeros(length)
 def add(z,time,gain):
  # Circular placement for natural reverb tails at the loop boundary.
  indices=(np.arange(len(z))+round(time*RATE))%length
  np.add.at(out,indices,z*gain)
 def note(p,time,sec,kind,gain):
  if p:add(tone(p,sec,kind),time,gain)
 for b,(root,phrase) in enumerate(zip(roots,melody)):
  start=b*bar
  third=3 if root in minor else 4
  if name=='eid':third=3 if root==62 else 4
  chord=[root,root+third,root+7]
  if name=='lunar-new-year':chord=[root,root+7,root+12]
  for p in chord:note(p-12,start,bar*.99,'pad',.045)
  for i in range(4):
   p=chord[i%len(chord)]
   note(p,start+(i+.5)*beat,.58*beat,'piano' if name!='eid' else 'oud',.065)
   note(phrase[i],start+i*beat,beat*(1.5 if lead in ('bell','piano') else .93),lead,.16)
   if phrase[i] and name in ('eid','lunar-new-year') and i%2==0:
    note(phrase[i]-12,start+(i+.5)*beat,beat*.45,'flute',.067)
   note(root-24 if i%2==0 else root-17,start+i*beat,beat*.9,'bass',.095)
  if name=='christmas':
   for i in range(8):add(drum(.12,'shaker'),start+i*beat/2,.065 if i%2==0 else .04)
   note(root+24,start,beat,'bell',.047)
  elif name=='new-year':
   for i in range(4):add(drum(.3,'kick'),start+i*beat,.092)
   for i in [1,3]:add(drum(.21,'snare'),start+i*beat,.095)
   if b in [0,3,7]:add(drum(.95,'firework'),start+beat*2.7,.10)
  elif name=='lunar-new-year':
   if b in [0,4,7]:add(drum(1.5,'gong'),start,.12)
   for i in [0,2,3.5]:add(drum(.23,'kick'),start+i*beat,.065)
  elif name=='eid':
   for i in [0,1.5,2.5,3]:add(drum(.23,'kick' if i in [0,2.5] else 'snare'),start+i*beat,.078)
  elif name=='independence':
   for i in range(4):
    add(drum(.25,'kick' if i%2==0 else 'snare'),start+i*beat,.11)
    add(drum(.12,'snare'),start+(i+.5)*beat,.043)
   for p in chord:note(p+12,start,beat*.75,'brass',.04)
 # Short circular room reflections; conservative peak and no clicks at the seam.
 out=out+.17*np.roll(out,int(.085*RATE))+.1*np.roll(out,int(.163*RATE))
 out=np.tanh(out*1.7);out*=.74/max(.74,np.max(np.abs(out)))
 pcm=np.round(out*32767).astype('<i2').tobytes()
 with tempfile.TemporaryDirectory() as temp:
  wav=Path(temp)/'track.wav'
  with wave.open(str(wav),'wb') as f:
   f.setnchannels(1);f.setsampwidth(2);f.setframerate(RATE);f.writeframes(pcm)
  subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),'-c:a','libmp3lame','-b:a','40k','-ar','32000','-ac','1','-map_metadata','-1',str(DEST/(name+'.mp3'))],check=True)

if __name__=='__main__':
 for name,data in themes.items():render(name,*data)
