#!/usr/bin/env bash
# B hook-ийг ./.b/ дотор үүсгэнэ (бусад бүх зүйл A-тай ижил, зөвхөн hook-ийг туршина).
set -euo pipefail
cd "$(dirname "$0")"; rm -rf .b; mkdir .b; cp -r assets hyperframes.json .b/
python3 - <<'P'
import re
h=open("index.html").read()
h,n=re.subn(r"<!--HOOK-->.*?<!--/HOOK-->",'Хогийн уут тань<br>дахиад л гоожив уу?<br><span id="h3" class="g">Нэг товч л дараарай</span>',h,flags=re.S); assert n==1
open(".b/index.html","w").write(h)
P
