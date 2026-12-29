# Дуулсан хувилбар: ACE-Step 1.5 XL turbo (MIT, арилжаанд болно). Загвар: huggingface.co/ACE-Music/acestep-v15-xl-turbo-diffusers -> /tmp/w/m/ace
# pip: torch diffusers transformers accelerate soundfile. Ажиллуулах: mkdir g3; python duulakh.py a:cyr:mn:3:40 (загвар:бичиг:хэл:seed:сек), CPU дээр ~70с.
# Илгээсэн 3 хувилбар: a, b, c, бүгд seed 3. Дуудлагыг BuzzASR/mongolian-аар шалгасан.
import torch,sys,time,json,soundfile as sf
from diffusers import AceStepPipeline
torch.set_num_threads(4)
p=AceStepPipeline.from_pretrained('/tmp/w/m/ace',torch_dtype=torch.bfloat16)
p.vae.to(torch.float32)
_d=p.vae.decode; p.vae.decode=lambda z,*a,**k:_d(z.float(),*a,**k)
LY='''[Verse]
Хоолны үлдэгдэл гарлаа
Хогийн саванд хийхээ боль
Угаалтууртаа хийгээд л
Усаа нээгээд товчоо дар

[Chorus]
Клин Синк! Клин Синк!
Гал тогоо минь цэвэрхэн
Клин Синк! Клин Синк!
Гэр орон минь гэрэлтэй

[Outro]
Клин Синк!'''
RUS=LY.translate(str.maketrans('өүӨҮ','ёуОУ'))
LAT='''[Verse]
Hoolnii üldegdel garlaa
Hogiin savand hiihee boli
Ugaaltuurtaa hiigeed el
Usaa neegeed tovchoo dar

[Chorus]
Clean Sink! Clean Sink!
Gal togoo mini gyalalzana
Clean Sink! Clean Sink!
Ger oron mini tselmene

[Outro]
Clean Sink!'''
TX={'cyr':LY.replace('Клин Синк','Clean Sink'),'rus':RUS.replace('Клин Синк','Clean Sink'),'lat':LAT}
ST={'a':'cheerful acoustic pop jingle, bright female vocal, catchy singalong, ukulele, acoustic guitar, hand claps, whistle, warm live band, clean studio recording',
'b':'modern mongolian folk pop, warm female vocal, morin khuur fiddle, plucked zither, frame drum, uplifting, live band, clean studio recording',
'c':'funky feel-good pop jingle, energetic male and female vocal, brass section, slap bass, live drums, catchy hook, clean studio recording'}
for job in sys.argv[1:]:
    s,scr,lang,seed,dur=job.split(':'); t=time.time()
    o=p(prompt=ST[s],lyrics=TX[scr],audio_duration=float(dur),vocal_language=lang,bpm=112,timesignature='4',generator=torch.Generator().manual_seed(int(seed)))
    x=o.audios[0].float().cpu().numpy(); sf.write(f'g3/{s}-{scr}-{lang}-{seed}.wav',x.T/max(1,abs(x).max()),48000); print(job,x.shape,round(time.time()-t),'s',flush=True)
