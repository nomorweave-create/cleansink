# CleanSink — Claude-д зориулсан заавар

Эзэн: А. Ариунжаргал (Ари). Үргэлж монголоор, товч хариул.

Эхлээд унш: `docs/PROJECT.md` (бизнес, систем), `docs/ORG.md` (хэлтсүүд, өглөөний тайлан), `media/README.md` (бичлэг, зураг), `marketing/README.md` (маркетинг, бичлэгийн захиалга).

## Дүрэм
- Сайт, эзний аппын өөрчлөлтийг энэ repo-д хийж `main` руу push хий → Cloudflare автоматаар tsever-hub.com-ыг шинэчилнэ. Push: `git -c push.negotiate=true push origin main`. Commit: `-c user.name="CleanSink" -c user.email="noreply@tsever-hub.com"`.
- Push хийхээсээ өмнө `npx wrangler dev`-ээр орон нутагт туршиж, утас (390px) ба компьютер дээр хэрхэн харагдахыг шалга.
- Нууц түлхүүр, токен, нууц үг, картын мэдээллийг хэзээ ч бүү асуу, бүү хадгал. Зөвхөн Cloudflare Variables and Secrets-д, Ари өөрөө оруулна.
- Регистрийн дугаарыг нийтийн сайтад хэзээ ч бүү гарга.
- Загвар: хар хөх #0f2440, алтан #c9a46a, цэвэрхэн, гоёмсог. Хашгирсан улаан, хэт том бичиг үгүй.
- Бичлэг хийхийн өмнө `tools/video/README.md`-г уншиж `bash tools/video/suulgah.sh` ажиллуул (HyperFrames, video-use).
- Бичлэг: `media/` доторхыг ашигла; Арийн дуу + хадмалтай; FB-д 9:16.
- Ари шинэ шийдвэр гаргах, мэдээлэл өгөх бүрд `docs/PROJECT.md`-г шинэчилж push хий.
