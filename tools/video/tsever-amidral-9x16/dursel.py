# Сайтын зургуудыг гүнтэй, хөдөлгөөнтэй кадр болгоно (ус, хоол, хоолой урсана). Гаралт: assets/dursel.mp4 (22.9с)
import cv2, numpy as np, subprocess, sys, os
from multiprocessing import Pool
cv2.setNumThreads(1)
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../..')
FPS,W,H,END=30,1080,1920,22.9
CREAM=np.array([238,244,247],np.float32) # BGR #f7f4ee
S=2
def load(p):
    im=cv2.imread(os.path.join(R,p)); im=cv2.resize(im,None,fx=S,fy=S,interpolation=cv2.INTER_LANCZOS4)
    b=cv2.GaussianBlur(im,(0,0),2.2); return np.clip(cv2.addWeighted(im,1.45,b,-.45,0),0,255).astype(np.uint8)
def lines_mask(shape,polys,blur):
    m=np.zeros(shape[:2],np.uint8); f=np.zeros(shape[:2]+(2,),np.float32)
    for pts,w in polys:
        for a,b in zip(pts[:-1],pts[1:]):
            a=np.array(a,float)*S;b=np.array(b,float)*S;d=(b-a)/np.linalg.norm(b-a)
            t=np.zeros_like(m);cv2.line(t,tuple(a.astype(int)),tuple(b.astype(int)),255,int(w*S));f[t>0]=d;m|=t
    f=cv2.GaussianBlur(f,(0,0),6); return cv2.GaussianBlur(m,(0,0),blur).astype(np.float32)/255,f
fam=load('public/img/family.jpg'); wom=load('public/img/after.jpg'); dev=load('media/images/under-sink-product.jpg')
PAD=260 # зургийн дээд ирмэгт үсний зураас гарахаас сэргийлж шүүгээний өнгөөр сунгана
r0=wom[2:6].mean(0); lum=cv2.GaussianBlur(r0.mean(1,keepdims=True).T.astype(np.float32),(41,1),0)[0]; xs=np.arange(len(r0)); ok=(lum>150)|(xs<900*S)|(xs>1180*S)
r0=np.stack([np.interp(xs,xs[ok],r0[ok,c]) for c in range(3)],1)
wpad=np.repeat(r0[None],PAD,0).astype(np.uint8)
def ext(im): return np.vstack([wpad,im])
wm,wf=lines_mask(wom.shape,[([(473,425),(508,712)],22),([(572,600),(545,705)],34)],5)
dm,df=lines_mask(dev.shape,[([(418,180),(418,415)],22),([(418,545),(422,690)],110)],7)
hs=cv2.cvtColor(dev,cv2.COLOR_BGR2HSV)[...,1].astype(np.float32); sm=cv2.GaussianBlur(cv2.dilate((hs>70).astype(np.float32),np.ones((25,25))),(0,0),8)
sm[:470*S]=1; dm*=sm # зөвхөн өнгөт хоол хөдөлнө, тавцан, цагираг хөдлөхгүй
pm,pf=lines_mask(dev.shape,[([(612,925),(640,925),(652,960),(640,1010),(642,1085),(668,1130),(735,1150)],30)],4)
def flow(im,m,f,t,amp,per):
    ys,xs=np.where(m>.004); y0,y1,x0,x1=ys.min(),ys.max()+1,xs.min(),xs.max()+1
    gx,gy=np.meshgrid(np.arange(x0,x1,dtype=np.float32),np.arange(y0,y1,dtype=np.float32)); fr=f[y0:y1,x0:x1]
    acc=0
    for k in (0,.5):
        p=(t/per+k)%1; w=1-abs(2*p-1); d=(p-.5)*amp*S
        acc=acc+w*cv2.remap(im,gx-fr[...,0]*d,gy-fr[...,1]*d,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    o=im.copy(); a=m[y0:y1,x0:x1,None]; o[y0:y1,x0:x1]=np.clip(im[y0:y1,x0:x1]*(1-a)+acc*a,0,255); return o
XX,YY=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32))
def cam(im,cx,cy,h,top=0,par=0.,pc=.55):
    """cx,cy: төв (эх зургийн px), h: 1920-д багтах өндөр; top: доош шилжилт; par: ойрын хэсэг илүү томрох"""
    k=h/H; near=np.clip((YY/H-.35)/.65,0,1); z=1-par*near
    x=cx+(XX-W/2)*k*z; y=cy+((YY-top)-H*pc)*k*z+(pc-.5)*h
    return cv2.remap(im,x*S,y*S,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
def fade(f,a,b,s=1.):
    al=np.clip((b-YY)/(b-a),0,1); al=(al*al*(3-2*al)*s)[...,None]; return f*(1-al)+CREAM*al
def sun(f,t,s=1.):
    """Зөөлөн нарны туяа, гэрлийн тоос"""
    c=np.exp(-(((XX-(-60+60*t))/620)**2+((YY-560)/900)**2))
    g=f+c[...,None]*np.array([60,105,130],np.float32)*.34*s
    r=np.random.RandomState(4); d=np.zeros((H//4,W//4),np.float32)
    for i in range(26):
        x=(r.rand()*W+t*(8+r.rand()*18))%W; y=(700+r.rand()*1150-t*(10+r.rand()*22)); q=.5+.5*np.sin(t*1.3+i)
        cv2.circle(d,(int(x*4),int(y*4)),int((3+r.rand()*6)*4),float(q*.55),-1,cv2.LINE_AA,4)
    d=cv2.resize(cv2.GaussianBlur(d,(0,0),1.2),(W,H)); return g+d[...,None]*np.array([150,205,230],np.float32)*.5*s
e=lambda x:(lambda p:p*p*(3-2*p))(min(max(x,0),1))
def s1(t): p=t/4.9; return sun(fade(cam(fam,350+8*p,470,941-50*p,190,.05*p),470,650),t)
def s2(t):
    p=e((t-.5)/3.4); f=cam(ext(flow(wom,wm,wf,t,34,.5)),880-118*p,394+PAD/S,1138-24*p,374,.0); return sun(fade(f,590,700),t,.45)
def s3(t):
    p=e(t/4.6); im=flow(flow(dev,dm,df,t,60,.62),pm,pf,t,44,.8)
    f=cam(im,490+8*p,716+10*p,1480-60*p,270+10*p,0); return fade(f,600,700)
def s4(t): p=e(t/4.6); return sun(fade(cam(fam,418+34*p,694,560+30*p,420,.0),690,790),t+2,.7)
def s5(t): p=t/4.9; return sun(fade(cam(fam,375-12*p,440+20*p,700+150*p,330,.0),480,650),t+5)
SH=[(0,s1),(4.5,s2),(9,s3),(13.5,s4),(18,s5)]; X=.3
def frame(i):
    t=i/FPS; k=max(j for j,(a,_) in enumerate(SH) if t>=a); a,fn=SH[k]; f=fn(t-a)
    if k and t-a<X: q=e((t-a)/X); f=SH[k-1][1](t-SH[k-1][0])*(1-q)+f*q
    return np.clip(f,0,255).astype(np.uint8)
if __name__=='__main__':
    if len(sys.argv)>1:
        T=[float(x) for x in sys.argv[2:]]; cv2.imwrite(sys.argv[1],np.hstack([cv2.resize(frame(int(t*FPS)),(360,640),interpolation=cv2.INTER_AREA) for t in T])); sys.exit()
    o=os.path.join(os.path.dirname(os.path.abspath(__file__)),'assets/dursel.mp4')
    P=subprocess.Popen(f'ffmpeg -v error -y -f rawvideo -pix_fmt bgr24 -s {W}x{H} -r {FPS} -i - -c:v libx264 -crf 14 -preset fast -g 15 -pix_fmt yuv420p'.split()+[o],stdin=subprocess.PIPE)
    with Pool() as p:
        for f in p.imap(frame,range(int(END*FPS)),4): P.stdin.write(f.tobytes())
    P.stdin.close(); P.wait()
