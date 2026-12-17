# CleanSink — tsever-hub.com

Cloudflare Pages (сайт) + Pages Functions (API) + D1 (өгөгдлийн сан).

- `public/` — вэбсайт
- `functions/api/order.js` — захиалга хүлээн авах, эзэнд Telegram мэдэгдэл
- `functions/api/admin/` — эзний апп-ын API (захиалга, төлбөр баталгаажуулах, тайлан)
- `functions/api/pay/:provider/callback` — ArdPay, QPay-ийн мэдэгдэл
- `functions/_payments.js` — төлбөрийн системүүдийн холболт
- `migrations/` — D1 хүснэгтүүд

## Нэг удаагийн тохиргоо (Cloudflare)
1. Workers & Pages → D1 → Create → `cleansink-db`; гарсан ID-г `wrangler.toml`-д тавина.
2. Pages төсөл → Settings → Bindings → D1 → `DB` = `cleansink-db`.
3. Settings → Variables and Secrets: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `ADMIN_TOKEN` (Secret).
4. Custom domains → `tsever-hub.com`, `www.tsever-hub.com`.

Нууц түлхүүрийг кодонд, GitHub-д, чатад хэзээ ч бүү бич.
