#!/usr/bin/env bash
# Хөдөлгөөнт дүрс, хөгжмийг repo-гийн зургаас үүсгэнэ (mp4, m4a нь git-д орохгүй). ~1.5 минут.
set -euo pipefail
cd "$(dirname "$0")"; V="${CLEANSINK_VIDEO_HOME:-$HOME/.cleansink-video}/venv"
"$V/bin/pip" install -q --disable-pip-version-check opencv-python-headless scipy
"$V/bin/python" dursel.py
"$V/bin/python" hugjim.py
ffmpeg -v error -y -i assets/hugjim.wav -af loudnorm=I=-15:TP=-1.5:LRA=9 -ar 48000 -c:a aac -b:a 192k assets/hugjim.m4a
rm assets/hugjim.wav
