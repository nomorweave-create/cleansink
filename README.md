# CleanSink — tsever-hub.com

Cloudflare Worker (API) + Static Assets (сайт) + D1 (өгөгдлийн сан). Хүснэгтүүд анхны хүсэлтээр автоматаар үүснэ.

- `public/` — вэбсайт
- `src/worker.js` — чиглүүлэгч
- `src/api/order.js` — захиалга хүлээн авах, эзэнд Telegram мэдэгдэл
- `src/api/admin.js` — эзний апп-ын API (захиалга, төлбөр баталгаажуулах, тайлан)
- `src/api/paycallback.js` (/api/pay/:provider/callback) — ArdPay, QPay-ийн мэдэгдэл
- `src/payments.js` — төлбөрийн системүүдийн холболт
- `migrations/` — D1 хүснэгтүүд

## Нэг удаагийн тохиргоо (Cloudflare)
1. Workers & Pages → D1 → Create → `cleansink-db`; гарсан ID-г `wrangler.toml`-д тавина.
3. Settings → Variables and Secrets: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `ADMIN_TOKEN` (Secret).
4. Custom domains → `tsever-hub.com`, `www.tsever-hub.com`.

Нууц түлхүүрийг кодонд, GitHub-д, чатад хэзээ ч бүү бич.
