#!/usr/bin/env bash
# Эх бичлэг, зураг, хөгжмийг media/-аас бэлтгэнэ (mp4, m4a, jpg нь git-д орохгүй).
set -euo pipefail
cd "$(dirname "$0")"; M=../../../media; A=assets
E="-an -c:v libx264 -crf 18 -preset veryfast -g 15 -pix_fmt yuv420p"
ffmpeg -v error -y -i ../../../public/img/before.jpg -vf "crop=443:788:440:0,scale=1188:2112:flags=lanczos" -q:v 2 $A/hog.jpg
# Угаалтуур: баруун тал, «Practical Stopper» шошгыг crop-оор хассан
ffmpeg -v error -y -ss 9.1 -t 3.6 -i $M/source/hd-multi-grinding-23s.mp4 -vf "crop=404:720:560:0,scale=1080:1920:flags=lanczos,unsharp=5:5:0.5,fps=30" $E $A/ugaaltuur.mp4
# 3D: crop нь лого, доод хуучин дугаар, арилгасан мөрийг тайрна
ffmpeg -v error -y -ss 25.05 -t 3.8 -i $M/source/inside-closeup-vertical-62s.mp4 -vf "crop=660:1172:210:308,scale=1080:1920:flags=lanczos,fps=30" $E $A/butlalt.mp4
ffmpeg -v error -y -ss 42.3 -t 4 -i $M/source/inside-closeup-vertical-62s.mp4 -vf "crop=660:1172:210:308,scale=1080:1920:flags=lanczos,fps=30" $E $A/ursgal.mp4
ffmpeg -v error -y -i $M/final/shine-jil-20-khyamdral-36s.mp4 -vn -c:a copy $A/hugjim.m4a
