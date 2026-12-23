#!/usr/bin/env bash
# Бичлэг, зураг, хөгжмийг repo-оос бэлтгэнэ (mp4, jpg, m4a, wav нь git-д орохгүй).
# Дараа нь: hf render -o a.mp4 (шинэ жилийн 20%); engiin.sh нь 2,800,000₮-ийн хувилбарыг үүсгэнэ.
set -euo pipefail
cd "$(dirname "$0")"; S=../../../media/source; A=assets
E="-an -c:v libx264 -crf 16 -preset veryfast -g 15 -pix_fmt yuv420p"; SC="scale=1080:864:flags=lanczos,setsar=1"
# Дүүрэн угаалтуур хоосорно (~14 дахин хурдасгасан; эхийн X1, X2 тэмдэгтэй хэсгийг алгасна)
ffmpeg -v error -y -ss 11 -t 56 -i $S/bodit-turshilt-hd-73s.mp4 -vf "select='not(between(t,45.7,47.6)+between(t,49.7,51.9))',crop=900:720:190:0,setpts=N/30/TB/14,fps=30,$SC,tpad=stop_mode=clone:stop_duration=2" -t 4.6 $E $A/v1.mp4 &
ffmpeg -v error -y -ss 4.9 -t 3.6 -i $S/ashiglah-zaavar-27s.mp4 -vf "crop=612:490:290:0,fps=30,$SC,unsharp=5:5:0.5" -t 3.6 $E $A/v2.mp4 &
ffmpeg -v error -y -ss 3.05 -t 1.0 -i $S/ashiglah-zaavar-27s.mp4 -vf "crop=612:490:150:0,setpts=2*(PTS-STARTPTS),minterpolate=fps=30:mi_mode=mci,$SC,unsharp=5:5:0.5,tpad=stop_mode=clone:stop_duration=1" -t 2.6 $E $A/v3.mp4 &
ffmpeg -v error -y -ss 12 -t 4 -i $S/3d-under-sink-inside-22s.mp4 -vf "crop=900:720:190:0,setpts=1.15*(PTS-STARTPTS),fps=30,$SC" -t 4.6 $E $A/v4.mp4 &
wait
ffmpeg -v error -y -ss 17.6 -t 3.1 -i $S/3d-under-sink-inside-22s.mp4 -vf "crop=900:720:270:0,fps=30,$SC" -t 3.1 $E $A/v5.mp4 &
ffmpeg -v error -y -ss 36 -t 4.1 -i $S/sieve-weigh-full-47s.mp4 -vf "crop=1195:956:360:50,fps=30,$SC" -t 4.1 $E $A/v6.mp4 &
ffmpeg -v error -y -i ../../../public/img/after.jpg -vf "crop=985:788:415:0,scale=1200:960:flags=lanczos" -q:v 2 $A/ger.jpg &
python3 hugjim.py &
wait
ffmpeg -v error -y -i $A/hugjim.wav -af "loudnorm=I=-15:TP=-1.5" -ar 48000 -c:a aac -b:a 192k $A/hugjim.m4a; rm $A/hugjim.wav
