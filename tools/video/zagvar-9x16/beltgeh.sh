#!/usr/bin/env bash
# Загварын бичлэг, хөгжмийг media/-аас бэлтгэнэ (mp4, m4a нь git-д орохгүй).
set -euo pipefail
cd "$(dirname "$0")"; M=../../../media; A=assets
E="-c:v libx264 -crf 19 -preset veryfast -g 15 -pix_fmt yuv420p"
# Hook: 9–59.5с-ийг 20 дахин хурдасгаж, хоосорсон угаалтуурыг бодит хурдаар. Crop нь лого ба шүүрний цонхыг тайрна.
ffmpeg -v error -y -ss 9 -t 50.5 -i $M/source/bodit-turshilt-hd-73s.mp4 -ss 63.5 -t 1.6 -i $M/source/bodit-turshilt-hd-73s.mp4 \
  -filter_complex "[0:v]crop=404:720:345:0,setpts=PTS/20,fps=30[a];[1:v]crop=404:720:345:0,setpts=PTS-STARTPTS,fps=30[b];[a][b]concat=n=2:v=1,scale=1080:1920:flags=lanczos,unsharp=5:5:0.6" -an $E $A/hook.mp4
# Бутлалт: crop нь дээд лого, доод ХУУЧИН дугаарыг (9114 5678) тайрна.
ffmpeg -v error -y -ss 25.2 -t 4.2 -i $M/source/inside-closeup-vertical-62s.mp4 -vf "crop=840:1494:120:308,scale=1080:1920:flags=lanczos,fps=30" -an $E $A/butlalt.mp4
ffmpeg -v error -y -t 13 -i $M/final/bni-onclokh-20s-hugjimtei.mp4 -vn -c:a aac -b:a 160k $A/hugjim.m4a
