#!/usr/bin/env bash
# 10 секундийн зардаг reel: кадр, дууг repo-оос бэлтгэнэ. Дараа нь: hf render -o a.mp4 ; b.sh нь B hook-ийг үүсгэнэ.
set -euo pipefail
cd "$(dirname "$0")"; S=../../../media/source; A=assets
E="-an -c:v libx264 -crf 15 -preset veryfast -g 15 -pix_fmt yuv420p"; SC="scale=1080:1920:flags=lanczos,setsar=1,unsharp=5:5:0.6"
B="crop=405:720:350:0"   # хөх хувин, логоны тэмдгийг хасна
# 1) Дүүрэн угаалтуур
ffmpeg -v error -y -ss 14.4 -t 1.6 -i $S/bodit-turshilt-hd-73s.mp4 -vf "$B,fps=30,$SC" $E $A/v1.mp4 &
# 2) Товч дарна
ffmpeg -v error -y -ss 3.2 -t 0.95 -i $S/ashiglah-zaavar-27s.mp4 -vf "crop=278:494:331:0,fps=30,$SC,tpad=stop_mode=clone:stop_duration=1" -t 1.2 $E $A/v2.mp4 &
# 3) Дотор нь бутална (логогүй, хуучин дугааргүй хэсэг)
ffmpeg -v error -y -ss 32.6 -t 1.8 -i $S/inside-closeup-vertical-62s.mp4 -vf "crop=855:1520:112:300,fps=30,$SC" $E $A/v3.mp4 &
# 4) Угаалтуур хоосорно (~22 дахин хурдасгасан), X1/X2 тэмдэгтэй хэсгийг алгасна
ffmpeg -v error -y -ss 15 -t 51 -i $S/bodit-turshilt-hd-73s.mp4 -vf "select='not(between(t,41.7,43.6)+between(t,45.7,47.9))',$B,setpts=N/30/TB/22,fps=30,$SC,tpad=stop_mode=clone:stop_duration=3" -t 3.4 $E $A/v4.mp4 &
python3 duu.py &
wait
ffmpeg -v error -y -i $A/duu.wav -af "loudnorm=I=-15:TP=-1.5" -ar 48000 -c:a aac -b:a 192k $A/duu.m4a; rm $A/duu.wav
