#!/usr/bin/env bash
# Зураг, бичлэг, хөгжмийг repo-оос бэлтгэнэ (jpg, mp4, m4a, wav нь git-д орохгүй).
set -euo pipefail
cd "$(dirname "$0")"; P=../../../public/img; S=../../../media/source/ashiglah-zaavar-27s.mp4; A=assets
E="-an -c:v libx264 -crf 17 -preset veryfast -g 15 -pix_fmt yuv420p"; UP="scale=960:960:flags=lanczos,unsharp=5:5:0.5"
ffmpeg -v error -y -i $P/before.jpg -q:v 2 $A/omno.jpg
ffmpeg -v error -y -i $P/after.jpg -q:v 2 $A/odoo.jpg
ffmpeg -v error -y -i $P/family.jpg -vf "crop=782:941:0:0,scale=1080:-2:flags=lanczos" -q:v 2 $A/ger-bul.jpg
# crop нь эх хадмалыг (доод 50px) тайрна
ffmpeg -v error -y -ss 5.0 -t 4.05 -i $S -vf "crop=490:490:340:0,fps=30,$UP" $E $A/a1.mp4
ffmpeg -v error -y -ss 3.05 -t 1.0 -i $S -vf "crop=490:490:200:0,setpts=2*(PTS-STARTPTS),minterpolate=fps=30:mi_mode=mci,$UP,tpad=stop_mode=clone:stop_duration=1" -t 2.05 $E $A/a2.mp4
ffmpeg -v error -y -i ../../../media/images/under-sink-product.jpg -vf "crop=970:1061:27:240,scale=1080:-2:flags=lanczos" -q:v 2 $A/door.jpg
ffmpeg -v error -y -ss 20.7 -t 2.05 -i $S -vf "crop=490:490:420:0,setpts=2*(PTS-STARTPTS),minterpolate=fps=30:mi_mode=mci,$UP,tpad=stop_mode=clone:stop_duration=1" -t 4.05 $E $A/a4.mp4
python3 hugjim.py
ffmpeg -v error -y -i $A/hugjim.wav -af "loudnorm=I=-15:TP=-1.5" -ar 48000 -c:a aac -b:a 192k $A/hugjim.m4a; rm $A/hugjim.wav
