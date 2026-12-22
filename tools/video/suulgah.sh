#!/usr/bin/env bash
# CleanSink видео хэрэгсэл суулгах. Шинэ машин бүрт нэг удаа: bash tools/video/suulgah.sh
# Хувилбаруудыг шалгаж түгжсэн (2026-12-22). Шинэчлэхдээ эхлээд загвараа рендерлэж шалга.
set -euo pipefail
HF_VERSION=0.10.60
HF_COMMIT=a782cf23fbfeb443b8caa7e871dd917193ef921c
VU_COMMIT=43cfc566833548093455c9d4a46bd69913b7e552
DEST="${CLEANSINK_VIDEO_HOME:-$HOME/.cleansink-video}"
mkdir -p "$DEST" "$HOME/.claude/skills"

command -v ffmpeg >/dev/null || { echo "ffmpeg алга: sudo apt-get install -y ffmpeg"; exit 1; }
node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=19)?0:1)' || { echo "Node.js 22.19+ хэрэгтэй"; exit 1; }

# 1) HyperFrames CLI
[ -f "$DEST/package.json" ] || echo '{"name":"cleansink-video","private":true}' > "$DEST/package.json"
(cd "$DEST" && npm i --no-audit --no-fund --silent "hyperframes@$HF_VERSION")

# 2) Скиллүүд (зөвхөн хэрэгтэй хавтсыг, түгжсэн commit-оос)
fetch() { # url commit dir [sparse path]
  [ "$(git -C "$3" rev-parse HEAD 2>/dev/null)" = "$2" ] && return
  git init -q "$3"
  git -C "$3" config remote.origin.url "$1"
  [ -n "${4:-}" ] && git -C "$3" sparse-checkout set "$4"
  GIT_LFS_SKIP_SMUDGE=1 git -C "$3" fetch -q --depth 1 --filter=blob:none "$1" "$2"
  GIT_LFS_SKIP_SMUDGE=1 git -C "$3" checkout -q FETCH_HEAD
}
fetch https://github.com/heygen-com/hyperframes "$HF_COMMIT" "$DEST/hyperframes-src" skills
fetch https://github.com/browser-use/video-use "$VU_COMMIT" "$DEST/video-use"
for s in hyperframes hyperframes-cli hyperframes-registry media-use reverse-any-video style-sampling; do
  ln -sfn "$DEST/hyperframes-src/skills/$s" "$HOME/.claude/skills/$s"
done
ln -sfn "$DEST/video-use" "$HOME/.claude/skills/video-use"

# video-use-ийн Python сангууд
[ -x "$DEST/venv/bin/python" ] || python3 -m venv "$DEST/venv"
"$DEST/venv/bin/pip" install -q --disable-pip-version-check requests librosa matplotlib pillow numpy

# 3) Ажиллуулах товчлол: телеметр, автомат шинэчлэл унтраалттай
cat > "$DEST/hf" <<EOF
#!/usr/bin/env bash
export HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 HYPERFRAMES_SKIP_SKILLS=1 HYPERFRAMES_NO_UPDATE_CHECK=1
exec "$DEST/node_modules/.bin/hyperframes" "\$@"
EOF
chmod +x "$DEST/hf"
"$DEST/hf" doctor --json | grep -m1 renderReady
echo "Бэлэн. Ажиллуулах: $DEST/hf <check|snapshot|render>"
