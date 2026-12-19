// Нийтлэг туслах функцууд

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export const fmt = (n) => Number(n).toLocaleString("en-US").replace(/,/g, ",") + "₮";

export const clean = (v, max = 300) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);

export const digits = (v) => String(v ?? "").replace(/\D/g, "");

export async function logEvent(env, orderId, kind, detail) {
  try {
    await env.DB.prepare("INSERT INTO events (order_id, kind, detail) VALUES (?, ?, ?)")
      .bind(orderId ?? null, kind, typeof detail === "string" ? detail : JSON.stringify(detail ?? null))
      .run();
  } catch (_) { /* лог алдаа захиалгыг зогсоохгүй */ }
}

// Эзэнд Telegram-аар мэдэгдэл. Токен тохируулаагүй бол алгасна.
export async function notifyOwner(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return { skipped: true };
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: "HTML", disable_web_page_preview: true }),
  });
  let detail = "";
  if (!r.ok) { try { detail = (await r.text()).slice(0, 300); } catch (e) {} }
  return { ok: r.ok, status: r.status, detail };
}

export const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

// Эзний API-г хамгаалах: Cloudflare Access тохируулсан бол түүний толгойг, эс бөгөөс ADMIN_TOKEN-ийг шалгана.
export function isAdmin(request, env) {
  if (request.headers.get("cf-access-authenticated-user-email")) return true;
  const auth = request.headers.get("authorization") || "";
  return !!env.ADMIN_TOKEN && auth === `Bearer ${env.ADMIN_TOKEN}`;
}
