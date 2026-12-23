# Дулаан төгөлдөр хуурын хөгжим, 30с, 80 BPM, D мажор. Claude үүсгэсэн (эрхийн асуудалгүй). Гаралт: assets/hugjim.wav
import numpy as np, os
from scipy.signal import fftconvolve, butter, sosfilt
from scipy.io import wavfile
SR=48000; D=30; n=SR*D; L=np.zeros(n+SR*4); Rr=L.copy(); wet=np.zeros(n+SR*4); B=60/80; rng=np.random.RandomState(1)
f=lambda m:440*2**((m-69)/12)
def add(x,t,pan=0,g=1,w=.4):
    i=int(max(t,0)*SR); x=x[:len(L)-i]*g; L[i:i+len(x)]+=x*np.sqrt(.5-pan/2); Rr[i:i+len(x)]+=x*np.sqrt(.5+pan/2); wet[i:i+len(x)]+=x*w
def piano(m,v=1,d=3.2):
    t=np.arange(int(d*SR))/SR; o=0; F=f(m)
    for k in range(1,9):
        fk=F*k*np.sqrt(1+.0004*k*k)
        if fk<9000: o=o+np.sin(2*np.pi*fk*t+k)*(v**(1+.25*k))*k**-1.55*np.exp(-t*(1.0+.55*k+m/90))
    h=sosfilt(butter(2,900,fs=SR,output='sos'),rng.randn(len(t)))*np.exp(-t*90)*.12*v
    return (o+h)*np.minimum(t/.006,1)*np.minimum((d-t)/.2,1)
def pad(m,d):
    t=np.arange(int(d*SR))/SR; o=sum(np.sin(2*np.pi*f(m)*r*t+p)/k for r,p,k in((1,0,1),(1.003,1,1),(.997,2,1),(2,0,5)))
    return o*np.minimum(t/1.1,1)*np.minimum((d-t)/1.1,1)
C=[(38,[62,66,69]),(45,[61,64,69]),(47,[62,66,71]),(43,[62,67,71]),(38,[62,66,69]),(45,[61,64,69]),(47,[62,66,71]),(43,[62,67,71]),(45,[61,64,69]),(38,[62,66,69])]
mel=[(0,78,1),(2,76,.8),(3,74,.7),(4,76,1),(7,73,.6),(8,74,.9),(10,78,.9),(12,79,1),(14,78,.7),(15,74,.7),(16,81,1),(18,78,.8),(19,76,.7),(20,76,1),(22,73,.7),(24,78,1),(26,81,.9),(27,78,.7),(28,83,1),(30,81,.9),(31,79,.8),(32,81,1),(34,79,.7),(35,76,.7),(36,78,1),(38,86,.6)]
for b,(r,ch) in enumerate(C):
    t0=b*4*B; g=.62+.38*min(b/5,1)
    add(piano(r,.8,4),t0,-.1,.5*g); add(piano(r+12,.7,3.5),t0+2*B,-.1,.28*g)
    for j,x in enumerate([0,1,2,1,0,2,1,2] if b<9 else [0,1,2]): add(piano(ch[x],.55+.1*(j%4==0)),t0+j*B/2+rng.rand()*.008,-.25+.2*x,.23*g,.5)
    for m in ch: add(pad(m,4*B+1.1),t0-.0,0,.022*g,.8)
    if b>=3 and b<9:
        for j in range(4):
            t=np.arange(int(.09*SR))/SR; add(sosfilt(butter(2,6500,'high',fs=SR,output='sos'),rng.randn(len(t)))*np.exp(-t*60),t0+(j+.5)*B,.35,.03,.2)
        t=np.arange(int(.35*SR))/SR
        for j in (0,2): add(np.sin(2*np.pi*(48*t-2.2*np.exp(-t*30)))*np.exp(-t*11),t0+j*B,0,.2,.05)
for q,m,v in mel: add(piano(m,.75*v,3),q*B,.15,.36,.6)
for j,m in enumerate([74,78,81,86,90]): add(piano(m,.5,3),22.5+j*.07,.3,.16,.9)
ir=rng.randn(int(2.4*SR),2)*np.exp(-np.arange(int(2.4*SR))/SR*2.6)[:,None]; ir=sosfilt(butter(1,[250,5000],'band',fs=SR,output='sos'),ir,axis=0); ir/=np.sqrt((ir**2).sum(0))
o=np.stack([L+.45*fftconvolve(wet,ir[:,0])[:len(L)],Rr+.45*fftconvolve(wet,ir[:,1])[:len(L)]],1)[:n]
o[-int(1.6*SR):]*=np.linspace(1,0,int(1.6*SR))[:,None]**1.3
o=np.tanh(o/np.abs(o).max()*1.5); o*=.8/np.abs(o).max()
wavfile.write(os.path.join(os.path.dirname(os.path.abspath(__file__)),'assets/hugjim.wav'),SR,(o*32767).astype(np.int16))
