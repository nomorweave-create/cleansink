// Нийлүүлэгчийн апп-ын API: /api/supplier/...
// Нэвтрэлт: эзний апп-аас үүсгэсэн хувийн линкийн түлхүүр эсвэл 8 тэмдэгтийн код (Authorization: Bearer ...).
// Нийлүүлэгч зөвхөн харна (засварыг эзэн хийнэ, Ари 2026.12.20): үлдэгдэл, шилжүүлсэн дүн, ширхэг, авлага. Худалдан авагчийн нэр, утас, хаяг харагдахгүй.
//   GET  /api/supplier/me
import { json, sha256, normCode } from "../lib.js";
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
    // Нийлүүлэгчид зөвхөн: үлдэгдэл (өнгөөр), шилжүүлсэн дүн, ширхэг, авлага
    L.sales = []; L.manual = [];
    L.products = L.products.map((p) => ({ id: p.id, name: p.name, unit_cost: p.unit_cost, got: p.got, sold: p.sold, stock: p.stock, paid: p.paid, value: p.value, debt: p.debt, due_now: p.due_now }));
    L.product_moves = L.product_moves.filter((m) => m.kind !== "out").map((m) => ({ id: m.id, product_id: m.product_id, kind: m.kind, qty: m.qty, amount: m.kind === "pay" ? m.amount : null, at: m.at }));
    delete L.acc_totals.income;
    L.payments = L.payments.map((p) => ({ id: p.id, batch_id: p.batch_id, amount: p.amount, paid_at: p.paid_at, colors: p.colors, method: p.method, to_account: p.to_account }));
    return json({ ok: true, name: me.name, ...L });
  }
  return json({ ok: false, error: "not found" }, 404);
}
