# Хөгжим: numpy-аар үүсгэсэн (эрхийн асуудалгүй). 120 bpm, 34с; 26.0с-д төгсгөлийн картын цохилт.
import numpy as np, wave
SR=48000; T=34.0; n=int(SR*T); L=np.zeros(n+SR*4); R=np.zeros(n+SR*4); rng=np.random.default_rng(7)
f=lambda m:440*2**((m-69)/12)
def add(x,t,g,pan=0.0):
    i=int(t*SR); L[i:i+len(x)]+=x*g*np.sqrt((1-pan)/2); R[i:i+len(x)]+=x*g*np.sqrt((1+pan)/2)
def piano(m,d=2.6):
    t=np.arange(int(SR*d))/SR; w=f(m)
    x=sum(a*np.sin(2*np.pi*w*k*(1+.0003*k*k)*t)*np.exp(-t*(1.6+.9*k)) for k,a in [(1,1),(2,.45),(3,.22),(4,.1),(5,.05)])
    return x*np.minimum(1,t/.004)*np.minimum(1,(d-t)/.1)
def bell(m,d=1.8):
    t=np.arange(int(SR*d))/SR; w=f(m)
    return (np.sin(2*np.pi*w*t)*np.exp(-3*t)+.3*np.sin(2*np.pi*w*3.0*t)*np.exp(-8*t))*np.minimum(1,t/.003)*np.minimum(1,(d-t)/.1)
def pad(ms,d):
    t=np.arange(int(SR*d))/SR; e=np.minimum(1,t/.5)*np.minimum(1,(d-t)/.5)
    return e*sum(np.sin(2*np.pi*f(m)*(1+s)*t+p)+.25*np.sin(4*np.pi*f(m)*(1+s)*t) for m in ms for s,p in [(-.0015,0),(.0015,1)])/len(ms)
def bass(m,d=.9):
    t=np.arange(int(SR*d))/SR; return (np.sin(2*np.pi*f(m)*t)+.3*np.sin(4*np.pi*f(m)*t))*np.exp(-2.2*t)*np.minimum(1,t/.008)*np.minimum(1,(d-t)/.05)
def kick():
    t=np.arange(int(SR*.3))/SR; return np.sin(2*np.pi*(48*t+5*(1-np.exp(-28*t))))*np.exp(-13*t)*np.minimum(1,(.3-t)/.05)
def shak(d=.06):
    x=rng.standard_normal(int(SR*d)); x=np.diff(x,prepend=0); t=np.arange(len(x))/SR; return x*np.exp(-55*t)
def clap():
    x=np.diff(rng.standard_normal(int(SR*.16)),prepend=0); t=np.arange(len(x))/SR; return x*np.exp(-28*t)
# F – C – Dm – Bb, акорд бүр 2с
ch=[(41,[60,65,69]),(36,[60,64,67]),(38,[62,65,69]),(34,[58,62,65])]
arp=[0,1,2,1,2,1,0,1]; mel=[77,None,None,79,81,None,79,None, 76,None,None,77,79,None,None,None, 81,None,None,79,77,None,74,None, 74,None,77,None,74,None,72,None]
for b in range(16):
    t0=b*2.0; r,c=ch[b%4]
    if b==13: r,c=ch[0]
    if b>13: r,c=ch[3] if b==14 else ch[0]
    add(pad(c,2.4),t0,.05)
    for k in range(8):
        add(piano(c[arp[k]]+(12 if k%4==3 else 0)),t0+k*.25+rng.uniform(0,.006),.13*(1 if k%2==0 else .75),-.3+.6*(k%3)/2)
    if b>=2:
        for k in (0,3,4): add(bass(r),t0+k*.5*(1 if k!=3 else .5) if k!=4 else t0+1.0,.2)
        for k in range(4): add(kick(),t0+k*.5,.30)
        for k in range(8): add(shak(),t0+k*.25,.035 if k%2 else .02,.35)
    if b>=4:
        for k in (1,3): add(clap(),t0+k*.5,.035,-.1)
    if b>=2:
        for k in range(8):
            m=mel[(b%4)*8+k]
            if m: add(bell(m),t0+k*.25,.07,.25)
for m in (53,60,65,69,72,77): add(piano(m,4),26.0,.16)          # картын цохилт
for m in (53,60,65,69,72,77): add(piano(m,4),30.0,.10)          # төгсгөл
x=np.stack([L,R],1)
for d,g in ((.09,.18),(.17,.12),(.29,.08)):                      # богино цуурай
    k=int(d*SR); y=np.zeros_like(x); y[k:]=x[:-k,::-1]*g; x=x+y
x=x[:n]; t=np.arange(n)/SR; x*=np.minimum(1,(T-t)/1.2)[:,None]; x=np.tanh(x*1.6); x*=.8/np.abs(x).max()
w=wave.open("assets/hugjim.wav","wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype("<i2").tobytes())
