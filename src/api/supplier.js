// Нийлүүлэгчийн апп-ын API: /api/supplier/...
// Нэвтрэлт: эзний апп-аас үүсгэсэн хувийн линкийн түлхүүр эсвэл 8 тэмдэгтийн код (Authorization: Bearer ...).
// Нийлүүлэгч зөвхөн өөрийн багц, зарагдсан тоо (өнгөөр), төлбөрөө харна. Худалдан авагчийн нэр, утас, хаяг харагдахгүй.
//   GET  /api/supplier/me
//   POST /api/supplier/payments/:id/confirm   — «Төлбөр хүлээн авсан» (эзэнд Telegram мэдэгдэл)
import { json, sha256, normCode, notifyOwner, esc } from "../lib.js";
import { ledger } from "../supplier_ledger.js";

async function whoAmI(request, env) {
  const auth = request.headers.get("authorization") || "";
  const tok = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (tok.length >= 16) return env.DB.prepare("SELECT id, name FROM suppliers WHERE token_hash = ? AND active = 1").bind(await sha256(tok)).first();
  const code = normCode(tok);
  if (code.length !== 8) return null;
  return env.DB.prepare("SELECT id, name FROM suppliers WHERE code_hash = ? AND active = 1").bind(await sha256("scode:" + code)).first();
}

export async function onRequest({ request, env, params }) {
  const me = await whoAmI(request, env);
  if (!me) return json({ ok: false, error: "unauthorized" }, 401);
  const path = params.path || [];
  const db = env.DB;
  if (request.method === "GET" && path[0] === "me") {
    const L = await ledger(db, me.id);
    // Худалдан авагчийн нэрийг нийлүүлэгчид харуулахгүй
    L.sales = L.sales.map(({ name, ...s }) => s);
    // Гараар борлуулалтаас зөвхөн тоо, өнгө, төрөл (худалдан авагч, төлбөрийн нөхцөл, дүн, тэмдэглэл харагдахгүй)
    L.manual = L.manual.map((m) => ({ id: m.id, batch_id: m.batch_id, color: m.color, qty: m.qty, kind: m.kind, kind_label: m.kind_label, sold_at: m.sold_at,
      delivered: m.delivered, deliver_at: m.deliver_at }));
    const { results: msgs } = await db.prepare("SELECT id, sender, body, ref, created_at FROM supplier_messages WHERE supplier_id = ? ORDER BY id").bind(me.id).all();
    return json({ ok: true, name: me.name, ...L, messages: msgs });
  }
  // Асуултад хариулах / CleanSink-д бичих
  if (request.method === "POST" && path[0] === "messages") {
    const b = await request.json().catch(() => ({}));
    const body = String(b.body || "").replace(/[\u0000-\u0009\u000b-\u001f]/g, " ").trim().slice(0, 2000);
    if (!body) return json({ ok: false, error: "Хоосон байна" }, 400);
    await db.prepare("INSERT INTO supplier_messages (supplier_id, sender, body) VALUES (?, 'supplier', ?)").bind(me.id, body).run();
    try { await notifyOwner(env, `💬 Нийлүүлэгч ${esc(me.name)}:\n${esc(body)}\n\nЭзний апп → Нийлүүлэгчийн тооцоо`); } catch (_) {}
    return json({ ok: true });
  }
  if (request.method === "POST" && path[0] === "payments" && path[2] === "confirm") {
    const p = await db.prepare(
      `SELECT p.id, p.amount, p.paid_at, p.confirmed_at FROM supplier_payments p JOIN supplier_batches b ON b.id = p.batch_id
       WHERE p.id = ? AND b.supplier_id = ?`
    ).bind(parseInt(path[1], 10), me.id).first();
    if (!p) return json({ ok: false, error: "Олдсонгүй" }, 404);
    if (!p.confirmed_at) {
      await db.prepare("UPDATE supplier_payments SET confirmed_at = datetime('now') WHERE id = ?").bind(p.id).run();
      try { await notifyOwner(env, `✅ ${esc(me.name)}: ${Number(p.amount).toLocaleString("en-US")}₮ (${esc(p.paid_at)}) төлбөрийг хүлээн авснаа баталгаажууллаа`); } catch (_) {}
    }
    return json({ ok: true });
  }
  return json({ ok: false, error: "not found" }, 404);
}
