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

export async function sha256(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// Гараар бичих 8 тэмдэгтийн нэвтрэх код (андуурагдах 0/O, 1/I-гүй): "K7P2-9XQM"
const CODE_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newCode() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  const c = [...b].map((x) => CODE_ABC[x % 32]).join("");
  return c.slice(0, 4) + "-" + c.slice(4);
}
export const normCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_");
}

// data:image/jpeg;base64,... → { mime, bytes }
export function parseDataUrl(s) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(s || ""));
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { mime: m[1], bytes };
}

// Эзэнд Telegram-аар зураг илгээх. Токен тохируулаагүй бол алгасна.
export async function notifyOwnerPhoto(env, dataUrl, caption) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return { skipped: true };
  const img = parseDataUrl(dataUrl);
  if (!img) return { ok: false };
  const fd = new FormData();
  fd.append("chat_id", env.TELEGRAM_CHAT_ID);
  fd.append("caption", String(caption || "").slice(0, 1000));
  fd.append("parse_mode", "HTML");
  fd.append("photo", new Blob([img.bytes], { type: img.mime }), "photo.jpg");
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`, { method: "POST", body: fd });
  return { ok: r.ok, status: r.status };
}
