#!/usr/bin/env bash
# Хямдралгүй (2,800,000₮, хувааж төлөх) хувилбарыг ./.engiin/ дотор үүсгэнэ. 2027.01.01-ний дараа үүнийг ашиглана.
set -euo pipefail
cd "$(dirname "$0")"; D=.engiin; rm -rf "$D"; mkdir "$D"; cp -r assets hyperframes.json "$D/"
python3 - <<'P'
import re
h=open("index.html").read()
new='''<div id="k1" class="c" style="top:376px">CleanSink хүнсний хаягдал бутлагч</div>
    <div id="k3" class="c">2,800,000₮</div>
    <div id="k4" class="c">Хувааж төлж болно</div>'''
h,n=re.subn(r"<!--UNE-->.*?<!--/UNE-->",lambda m:new,h,flags=re.S); assert n==1
h,n=re.subn(r'  tl\.fromTo\("#strike".*\n',"",h); assert n==1
open(".engiin/index.html","w").write(h)
P
