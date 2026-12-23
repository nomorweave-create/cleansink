#!/usr/bin/env bash
# Зураг, хөгжмийг repo-оос бэлтгэнэ (jpg, m4a нь git-д орохгүй). Гуравдагч этгээдийн бичлэг ашиглаагүй.
set -euo pipefail
cd "$(dirname "$0")"; P=../../../public/img; A=assets
ffmpeg -v error -y -i $P/before.jpg -vf "crop=720:788:460:0,scale=1188:-2:flags=lanczos,unsharp=5:5:0.4" -q:v 2 $A/omno.jpg
ffmpeg -v error -y -i $P/after.jpg -vf "crop=720:788:405:0,scale=1188:-2:flags=lanczos,unsharp=5:5:0.4" -q:v 2 $A/odoo.jpg
# Хөгжмийн 8с-ээс эхэлнэ: 28.0-ийн цохилт төгсгөлийн карт (20.0с) дээр таарна
ffmpeg -v error -y -ss 8 -i ../../../media/final/shine-jil-20-khyamdral-36s.mp4 -vn -af "afade=t=in:d=0.05" -c:a aac -b:a 192k $A/hugjim.m4a
