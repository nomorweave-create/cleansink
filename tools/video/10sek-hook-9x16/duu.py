# Дуу: numpy-аар үүсгэсэн (эрхийн асуудалгүй). 10с: хүлээлт -> товшилт 1.95 -> мотор 2.3-5.6 -> цэвэр 5.7 -> карт 6.6
import numpy as np, wave
SR=48000; T=10.0; n=int(SR*T); X=np.zeros(n+SR*4); rng=np.random.default_rng(3)
f=lambda m:440*2**((m-69)/12)
def add(x,t,g): i=int(t*SR); X[i:i+len(x)]+=x*g
def tt(d): return np.arange(int(SR*d))/SR
def lp(x,k): return np.convolve(x,np.ones(k)/k,"same")
def kick(): t=tt(.32); return np.sin(2*np.pi*(46*t+6*(1-np.exp(-26*t))))*np.exp(-11*t)*np.minimum(1,(.32-t)/.05)
def tick(): t=tt(.04); return np.diff(rng.standard_normal(len(t)),prepend=0)*np.exp(-120*t)
def clap(): t=tt(.16); return np.diff(rng.standard_normal(len(t)),prepend=0)*np.exp(-28*t)
def note(m,d=2.2): t=tt(d); return sum(a*np.sin(2*np.pi*f(m)*k*t)*np.exp(-t*(1.8+k)) for k,a in [(1,1),(2,.4),(3,.2),(4,.08)])*np.minimum(1,t/.004)*np.minimum(1,(d-t)/.1)
def bass(m,d=.45): t=tt(d); return (np.sin(2*np.pi*f(m)*t)+.35*np.sin(4*np.pi*f(m)*t))*np.exp(-3*t)*np.minimum(1,t/.006)*np.minimum(1,(d-t)/.05)
# хүлээлт: цохилт + цагны чимээ
add(kick(),0,.8); add(bass(33,1.2),0,.45); add(note(57),0,.18); add(note(60),0,.14)
for k in range(1,7): add(tick(),k*.25,.16)
add(kick(),1.0,.5)
# товч: хоёр давхар товшилт
for d,g in((1.95,.9),(2.03,.5)): t=tt(.05); add((np.sin(2*np.pi*2100*t)+rng.standard_normal(len(t))*.6)*np.exp(-130*t),d,g)
# мотор + ус
t=tt(3.5); e=np.minimum(1,t/.35)*np.minimum(1,(3.5-t)/.5); fr=95+75*np.minimum(1,t/.5); ph=2*np.pi*np.cumsum(fr)/SR
m=sum(np.sin(ph*k)/k for k in range(1,8)); nz=rng.standard_normal(len(t)); w=lp(nz,6)-lp(nz,60)
add(e*(.07*m*(1+.25*np.sin(2*np.pi*23*t))+.20*w),2.2,1)
# хэмнэл 2.3-аас (120 bpm)
for k in range(15):
    t0=2.3+k*.5
    if t0<9: add(kick(),t0,.55); add(tick(),t0+.25,.10)
    if t0<9 and k%2: add(clap(),t0,.05)
for k,r in enumerate([33,33,33,36,29,29,31,31,36,36,36,36,36]): add(bass(r),2.3+k*.5,.38)
# цэвэр болсон мөч, дараа нь карт
for i,m in enumerate((72,76,79,84)): add(note(m),5.7+i*.07,.13)
for m in (48,60,64,67,72,76): add(note(m,3.2),6.65,.15)
for m in (79,84,88): add(note(m),7.9,.08)
x=X[:n]; t=np.arange(n)/SR; x*=np.minimum(1,(T-t)/.8); x=np.tanh(x*1.3); x*=.8/np.abs(x).max()
W=wave.open("assets/duu.wav","wb"); W.setnchannels(2); W.setsampwidth(2); W.setframerate(SR); W.writeframes((np.stack([x,x],1)*32767).astype("<i2").tobytes())
