# CleanSink-ийн брэндийн дуу. 120 bpm, 1 такт = 2с. Бодит хөгжмийн дээж (MuseScore General, MIT) + бутлагчийн бодит чимээ.
# Хэрэглэх: python3 duu.py <гаралтын хавтас> [a b c]
#   Хэрэгтэй: apt install fluidsynth musescore-general-soundfont ; pip install numpy scipy mido
# Бүтэц (34с): 0–3 орох · 3–11 бадаг · 11–19 дахилт · 19–27 тоолох хэсэг · 27–31 дахилт (төгсгөлийн карт 27.0) · 31 цохилт
import sys, os, subprocess, tempfile, numpy as np, mido
from scipy.signal import butter, sosfilt, fftconvolve
SR=48000; T=34.0; SF='/usr/share/sounds/sf3/MuseScore_General_Full.sf3'
HERE=os.path.dirname(os.path.abspath(__file__)); SRC=HERE+'/../../../media/source/bodit-turshilt-hd-73s.mp4'
rng=np.random.default_rng(3)
C,G,Am,F=[(48,[60,64,67]),(43,[59,62,67]),(45,[60,64,69]),(41,[60,65,69])]
# такт бүрийн акорд; 0-р такт t=-1с-ээс эхэлнэ
CH=[C,G, C,Am,F,G, C,G,Am,F, F,G,Am,G, C,G, C]
V=[0,.5,1,1.5,2,2.5,3]                       # 7 үе
def seq(p,on=V,last=.9): return [(o,(on[i+1]-o if i+1<len(on) else last),m) for i,(o,m) in enumerate(zip(on,p))]
HOOK=lambda a,b,c,d:[(0,.5,a),(.5,1.4,b),(2,.5,c),(2.5,1.4,d)]
MEL={2:seq([64,64,67,69,67,64,67]),3:seq([69,69,67,64,62,64,64]),4:seq([69,69,72,72,69,67,69]),5:seq([67,67,69,67,64,62,62]),
 6:HOOK(72,76,72,79),7:seq([74,74,76,74,71,69,67]),8:HOOK(72,76,72,79),9:seq([76,76,74,72,69,72,72]),
 10:[(0,.9,72),(1,.5,74),(1.5,.5,74),(2,.5,76),(2.5,1.2,76)],11:seq([74,74,76,74,71,74,74]),
 12:seq([69,69,72,69,67,69,69]),13:seq([71,71,74,74,76,74,79]),
 14:HOOK(72,76,72,79),15:seq([79,79,81,79,74,74,76,74,71],[0,.5,1,1.5,2,2.5,3,3.25,3.5],.4),16:[(0,.5,79),(.5,2.2,84)]}
WORDS={2:'Хоолны үлдэгдэл гарлаа',3:'Хогийн саванд хийхээ боль',4:'Угаалтууртаа хийгээд л',5:'Усаа нээгээд товчоо дар',6:'CleanSink! CleanSink!',7:'Гал тогоо минь гялалзана',8:'CleanSink! CleanSink!',9:'Гэр орон минь цэлмэнэ',10:'Нэг, хоёр, гурав!',11:'Бутлаад устай урсгана',12:'Арав хүртэл тоолоод үз',13:'Аль хэдийн хоосон боллоо',14:'CleanSink! CleanSink!',15:'Цэвэр, эрүүл орчныг бэлэглэнэ',16:'CleanSink!'}
def sec(b): return 'in' if b<2 else 'v' if b<6 else 'c' if b<10 else 'b' if b<14 else 'c' if b<16 else 'end'
def T0(b,beat): return -1+2*b+beat*.5
class Tr:
    def __init__(s,prog,drum=False): s.n=[]; s.prog=prog; s.drum=drum
    def add(s,b,beat,d,m,v,hum=.007):
        t=T0(b,beat)+rng.normal(0,hum)
        if T0(b,beat)<-.01: return
        s.n.append((max(0,t),d*.5,m,int(np.clip(v+rng.normal(0,4),1,127))))
    def render(s):
        ev=[]
        for t,d,m,v in s.n: ev+=[(t,1,m,v),(t+d,0,m,0)]
        ev.sort(key=lambda e:(e[0],e[1]))
        mf=mido.MidiFile(ticks_per_beat=480); tr=mido.MidiTrack(); mf.tracks.append(tr); ch=9 if s.drum else 0
        tr.append(mido.Message('program_change',channel=ch,program=s.prog)); last=0
        for t,on,m,v in ev:
            k=round(t*960); tr.append(mido.Message('note_on' if on else 'note_off',channel=ch,note=m,velocity=v,time=k-last)); last=k
        with tempfile.TemporaryDirectory() as d:
            mf.save(d+'/a.mid')
            subprocess.run(['fluidsynth','-ni','-q','-R','0','-C','0','-g','0.6','-r',str(SR),'-O','float','-T','raw','-F',d+'/a.raw',SF,d+'/a.mid'],check=True,capture_output=True)
            x=np.fromfile(d+'/a.raw','<f4').reshape(-1,2).astype(float)
        n=int(SR*T); y=np.zeros((n,2)); y[:min(n,len(x))]=x[:n]; return y
def filt(x,lo=None,hi=None):
    if lo: x=sosfilt(butter(2,lo,'hp',fs=SR,output='sos'),x,axis=0)
    if hi: x=sosfilt(butter(2,hi,'lp',fs=SR,output='sos'),x,axis=0)
    return x
def reverb(x,sec_=1.1,seed=1):
    r=np.random.default_rng(seed); n=int(SR*sec_); t=np.arange(n)/SR
    ir=r.standard_normal((n,2))*np.exp(-6.9*t/sec_)[:,None]; ir=filt(ir,250,6000); ir[:int(.012*SR)]=0; ir/=np.sqrt((ir**2).sum(0))
    return np.stack([fftconvolve(x[:,i],ir[:,i])[:len(x)] for i in (0,1)],1)
def rms(x): 
    a=np.abs(x).max(1); m=a>.02*a.max(); return np.sqrt((x[m]**2).mean())
def mel_track(prog,oct=0,v=100,bars=None,doubled=False):
    t=Tr(prog)
    for b,ns in MEL.items():
        if bars and b not in bars: continue
        for o,d,m in ns: t.add(b,o,d*.93,m+oct,v+(10 if o in(0,2) else 0),.004)
    return t
def strum(t,b,beat,notes,v,d,up=False,sp=.011):
    for i,m in enumerate(notes[::-1] if up else notes): 
        if T0(b,beat)>=0: t.n.append((T0(b,beat)+i*sp+rng.uniform(0,.004),d*.5,m,int(np.clip(v-i*2+rng.normal(0,5),1,127))))
def sfx():
    raw=subprocess.run(['ffmpeg','-v','error','-ss','20','-t','30','-i',SRC,'-vn','-ac','2','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout
    g=filt(np.frombuffer(raw,'<f4').reshape(-1,2).astype(float),180,7500); g/=rms(g); y=np.zeros((int(SR*T),2))
    def put(t0,d,a0,a1,off):
        n=int(d*SR); e=np.linspace(a0,a1,n)*np.minimum(1,np.arange(n)/600)*np.minimum(1,(n-np.arange(n))/1500); i=int(t0*SR); y[i:i+n]+=g[int(off*SR):int(off*SR)+n]*e[:,None]
    put(0,1.0,.3,1.0,1)                                  # орохдоо асна
    for k in range(3): put(T0(10,[0,1,2][k]),.16,1,.6,3+k) # нэг, хоёр, гурав
    put(T0(11,0),2.0,.7,.9,8)
    for k in range(4): put(T0(12,k+.5),.14,.6,.4,12+k)
    put(T0(13,0),1.75,.3,1.3,16)                          # өсөлт
    return y
KICK,SN,CL,HH,OH,CR,TAM,SH,STK=36,38,39,42,46,49,54,70,37
def drums(style):
    t=Tr(0,True)
    for b in range(1,17):
        s=sec(b)
        if b==16: t.add(b,0,1,KICK,115); t.add(b,.5,1,KICK,120); t.add(b,.5,3,CR,105); t.add(b,.5,1,SN,95); continue
        if b in(6,14): t.add(b,0,3,CR,95)
        full=s=='c'
        if style=='a':
            for k in (0,2) if not full else (0,1.5,2): t.add(b,k,.5,KICK,92)
            for k in (1,3): t.add(b,k,.3,CL,88); full and t.add(b,k,.3,SN,72)
            for k in range(8): t.add(b,k/2,.2,TAM if full else SH,(70 if k%2 else 48))
        elif style=='b':
            for k in (0,.75,2,2.5) if full else (0,2): t.add(b,k,.5,KICK,100)
            for k in (1,3): t.add(b,k,.3,SN if full else STK,86)
            for k in range(16 if full else 8): t.add(b,k/(4 if full else 2),.1,HH,50+(18 if k%4==2 else 0))
        else:
            for k in (0,1.5,2.5) if s!='c' else (0,.75,1.5,2.5): t.add(b,k,.4,KICK,102)
            for k in (1,3): t.add(b,k,.3,SN,98); full and t.add(b,k,.3,CL,70)
            for k in (1.75,2.25): t.add(b,k,.2,SN,34)
            for k in range(16): t.add(b,k/4,.1,HH,[72,34,56,38][k%4])
            t.add(b,3.5,.3,OH,62)
        if b in(5,9,13):
            for i,k in enumerate(np.arange(2.5 if b!=13 else 2,4,.25)): t.add(b,k,.2,[SN,48,45,41][int(i*4/8)%4],70+i*6)
    return t
def ver(st):
    S=[]                                                  # (дуу, түвшин dB, pan, цуурай)
    def add(tr,db,pan=0,rv=.12,hp=None): S.append((tr.render() if isinstance(tr,Tr) else tr,db,pan,rv,hp))
    bass=Tr({'a':32,'b':33,'c':36}[st])
    for b in range(2,17):
        r=CH[b][0]-12
        r=r if r>=28 else r+12
        if b==16: bass.add(b,0,.4,r,100); bass.add(b,.5,3,r,110); continue
        if st=='c': pat=[(0,.4,0),(.75,.2,12),(1.5,.4,0),(2,.3,7),(2.5,.3,12),(3,.3,10 if 0 else 7),(3.5,.4,0)]
        elif st=='b': pat=[(0,.9,0),(1.5,.4,0),(2,.9,7),(3,.8,0)]
        else: pat=[(0,.9,0),(1.5,.4,7),(2,.9,0),(3,.4,7),(3.5,.4,12)]
        for o,d,i in pat: bass.add(b,o,d,r+i,98)
    if st=='a':
        uk=Tr(24); gt=Tr(25); pn=Tr(0); gl=Tr(9)
        for b in range(0,17):
            r,c=CH[b]; hi=sorted(c)+[min(c)+12]
            if b==16: strum(uk,b,0,hi,100,.4); strum(uk,b,.5,hi+[84],112,5); strum(gt,b,.5,[r]+c,100,5); continue
            for o,u,v in [(0,0,96),(1,0,82),(1.5,1,70),(2.5,1,78),(3,0,86),(3.5,1,68)]: strum(uk,b,o,[m+0 for m in hi],v,.55,u)
            if sec(b)=='c':
                for o in(0,2): strum(gt,b,o,[r]+c,88,1.8,sp=.016)
                for o in(1.5,3.5): [pn.add(b,o,.3,m+12,74) for m in c]
        for o,m in [(0,79),(.5,76),(1,79),(2,84)]: gl.add(1,o,.8,m,90)
        add(uk,-17,-.45); add(gt,-20,.5); add(pn,-22,.25)
        add(mel_track(9,12,84,range(2,10)),-23,.3,.25)
        add(gl,-20,.2,.25)
        add(mel_track(73,0,102,[2,3,4,5,10,11,12,13]),-12.5,.05,.2)      # лимбэ
        add(mel_track(78,0,104,[6,7,8,9,14,15,16]),-13,0,.22)   # исгэрээ
        add(mel_track(73,0,90,[6,7,8,9,14,15,16]),-18,-.2,.2)
    if st=='b':
        ko=Tr(107); sh=Tr(106); stg=Tr(48); tk=Tr(116)
        for b in range(0,17):
            r,c=CH[b]
            if b==16: strum(ko,b,.5,[60,64,67,72,76,79,84],100,5,sp=.03); [stg.add(b,.5,4,m,90) for m in c]; tk.add(b,.5,2,45,115); continue
            ar=[c[0],c[1],c[2],c[0]+12,c[2],c[1],c[2],c[0]+12]
            for k,m in enumerate(ar): ko.add(b,k/2,1.2,m+(12 if sec(b)=='c' else 0),86-(k%2)*16)
            if sec(b) in('c','b'):
                for k in (0,.75,1.5,2,2.75,3.5): sh.add(b,k,.4,r+12,88-(10 if k%1 else 0))
            if sec(b) in('c','b'): [stg.add(b,0,3.95,m,76) for m in c]
            if b in(0,1,6,8,10,12,14): tk.add(b,0,2,45,110)
            if b==1: [tk.add(b,2+i*.25,.4,48,60+i*7) for i in range(8)]
        add(ko,-17,-.35,.2); add(sh,-19,.4); add(stg,-23,0,.3); add(tk,-20,0,.25)
        add(mel_track(110,0,100),-13,.05,.22)                   # хуур
        add(mel_track(42,-12,92,[6,7,8,9,14,15,16]),-18,-.15,.2)
        add(mel_track(73,12,84,[6,7,8,9,14,15,16]),-21,.3,.28)  # лимбэ
    if st=='c':
        rh=Tr(4); mg=Tr(28); br=Tr(61); og=Tr(17)
        for b in range(0,17):
            r,c=CH[b]
            if b==16: [rh.add(b,o,d,m,100) for o,d in((0,.4),(.5,4)) for m in c+[c[0]+12]]; [br.add(b,o,d,m,112) for o,d in((0,.35),(.5,2.5)) for m in c+[c[0]+12]]; continue
            for o,d in((0,.7),(1.5,.4),(2.5,.9)): [rh.add(b,o,d,m,82) for m in c+[c[0]+(10 if b in(3,8,12) else 14 if 0 else 12)]]
            for k in range(16): 
                if k%4!=0: mg.add(b,k/4,.16,c[k%3]+12,66+(16 if k%4==2 else 0))
            if sec(b)=='c': 
                for o in (1.0,1.75,3.5) if b%2==0 else (3.0,3.5): [br.add(b,o,.35,m,104) for m in c+[c[0]+12]]
            if b in(1,13): [br.add(b,3+i*.5,.35,m+i*2,96) for i in(0,1) for m in(67,71,74)]
        add(rh,-18,-.3); add(mg,-23,.5); add(br,-18.5,.15,.18)
        add(mel_track(66,0,104,[2,3,4,5,10,11,12,13]),-13,0,.18)  # саксофон
        add(mel_track(56,0,104,[6,7,8,9,14,15,16]),-13.5,0,.18)     # бүрээ
        add(mel_track(66,-12,96,[6,7,8,9,14,15,16]),-18,.1,.15)
    add(bass,-16,0,.02); add(drums(st),{'a':-17,'b':-16.5,'c':-15.5}[st],0,.08)
    add(sfx(),-24,0,.05)
    def mix(parts,lead_down=0):
        dry=np.zeros((int(SR*T),2)); wet=dry.copy()
        for x,db,pan,rv,hp in parts:
            y=x/(rms(x)+1e-9)*10**(db/20); y=y*[np.sqrt(1-max(0,pan)),np.sqrt(1+min(0,pan))]
            dry+=y; wet+=y*rv*2
        m=filt(dry+reverb(wet),32)
        lv=np.interp(np.arange(len(m))/SR,[0,2.9,3,10.9,11,18.9,19,23,26.9,27,34],[.8,.85,.72,.76,1.08,1.08,.74,.78,.98,1.12,1.12]); m*=lv[:,None]
        t=np.arange(len(m))/SR; return m*np.minimum(1,(T-t)/.8)[:,None]
    return S,mix
def write(x,p,lufs=-15):
    raw=x.astype('<f4').tobytes(); inp=['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','-']
    comp='acompressor=threshold=-16dB:ratio=1.8:attack=15:release=160:knee=4'
    import re
    o=subprocess.run(['ffmpeg','-hide_banner',*inp[3:],'-af',comp+',ebur128','-f','null','-'],input=raw,capture_output=True).stderr.decode()
    g=lufs-float(re.findall(r'I:\s+(-?[\d.]+) LUFS',o)[-1])
    subprocess.run(inp+['-af',f'{comp},volume={g}dB,alimiter=limit=0.8:level=0:attack=3:release=60','-ar',str(SR),'-c:a','pcm_s16le',p],input=raw,check=True)
if __name__=='__main__':
    out=sys.argv[1]; os.makedirs(out,exist_ok=True)
    for st in sys.argv[2:] or 'abc':
        S,mix=ver(st); write(mix(S),f'{out}/{st}.wav')
        # дуулахад зориулсан хувилбар: аялгууг авсан
        n={'a':[4,5,6],'b':[4,5,6],'c':[3,4,5]}[st]
        if st=='a': n=[3,5,6,7]
        write(mix([p for i,p in enumerate(S) if i not in n]),f'{out}/{st}-dagaldah.wav')
