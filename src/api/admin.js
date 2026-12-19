// Эзний апп-ын API: /api/admin/...
//   GET  /api/admin/orders?status=&limit=        — захиалгын жагсаалт
//   POST /api/admin/orders/:no/paid               — дансаар орсон төлбөрийг гараар баталгаажуулах
//   POST /api/admin/orders/:no/status  {status, installer?, install_at?}
//   GET  /api/admin/summary?from=YYYY-MM-DD&to=   — борлуулалт, НӨАТ, хүлээгдэж буй төлбөр
import { json, isAdmin, clean, logEvent, notifyOwner } from "../lib.js";
import { markPaid } from "../payments.js";
import REPORTS from "../reports_data.js";
import PLANS from "../plans_data.js";

const STATUSES = ["new", "awaiting_payment", "paid", "scheduled", "installed", "cancelled"];

export async function onRequest({ request, env, params }) {
  if (!isAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
  const path = params.path || [];
  const url = new URL(request.url);
  const db = env.DB;

  if (request.method === "GET" && path[0] === "orders" && path.length === 1) {
    const st = url.searchParams.get("status");
    const limit = Math.min(parseInt(url.searchParams.get("limit") || "100", 10), 500);
    const q = `SELECT o.order_no, o.status, o.color, o.qty, o.total, o.pay_method, o.pay_provider, o.note,
                      o.installer, o.install_at, o.created_at, c.name, c.phone, c.district, c.address
               FROM orders o JOIN customers c ON c.id = o.customer_id
               ${st && STATUSES.includes(st) ? "WHERE o.status = ?" : ""}
               ORDER BY o.created_at DESC LIMIT ?`;
    const stmt = st && STATUSES.includes(st) ? db.prepare(q).bind(st, limit) : db.prepare(q).bind(limit);
    const { results } = await stmt.all();
    return json({ ok: true, orders: results });
  }

  if (request.method === "GET" && path[0] === "orders" && path.length === 2) {
    const o = await db.prepare(
      `SELECT o.*, c.name, c.phone, c.district, c.address, c.source
       FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.order_no = ?`
    ).bind(clean(path[1], 20)).first();
    if (!o) return json({ ok: false, error: "not found" }, 404);
    const { results: events } = await db.prepare("SELECT kind, detail, created_at FROM events WHERE order_id = ? ORDER BY id DESC LIMIT 50").bind(o.id).all();
    const { results: payments } = await db.prepare("SELECT provider, provider_ref, amount, status, paid_at FROM payments WHERE order_id = ?").bind(o.id).all();
    const { results: history } = await db.prepare(
      "SELECT order_no, status, total, created_at FROM orders WHERE customer_id = ? AND id != ? ORDER BY id DESC LIMIT 20"
    ).bind(o.customer_id, o.id).all();
    return json({ ok: true, order: o, events, payments, history });
  }

  if (request.method === "GET" && path[0] === "me") return json({ ok: true });

  // Өдрийн тайлангууд: жагсаалт ба нэг өдрийн тайлан
  if (request.method === "GET" && path[0] === "reports") {
    if (path.length === 1) {
      const list = Object.keys(REPORTS).sort().reverse().map((d) => ({ date: d, title: (REPORTS[d].match(/^#\s*(.+)$/m) || [, d])[1] }));
      return json({ ok: true, reports: list });
    }
    const md = REPORTS[path[1]];
    return md ? json({ ok: true, date: path[1], markdown: md }) : json({ ok: false, error: "Тайлан олдсонгүй" }, 404);
  }

  // Хэлтсүүдийн жилийн, сарын төлөвлөгөө
  if (request.method === "GET" && path[0] === "plans") {
    if (path.length === 1) return json({ ok: true, plans: PLANS.map((p) => ({ id: p.id, name: p.name, periods: Object.keys(p.files) })) });
    const p = PLANS.find((x) => x.id === path[1]);
    return p ? json({ ok: true, id: p.id, name: p.name, files: p.files }) : json({ ok: false, error: "Олдсонгүй" }, 404);
  }

  // Telegram мэдэгдлийг шалгах: тест мессеж илгээж, Telegram-ын хариуг буцаана.
  if (request.method === "POST" && path[0] === "test-notify") {
    const info = { token_set: !!env.TELEGRAM_BOT_TOKEN, chat_set: !!env.TELEGRAM_CHAT_ID };
    try {
      const n = await notifyOwner(env, "✅ CleanSink: Telegram мэдэгдэл ажиллаж байна (эзний аппаас тест)");
      return json({ ok: true, ...info, result: n });
    } catch (e) {
      return json({ ok: true, ...info, result: { ok: false, detail: String(e).slice(0, 300) } });
    }
  }

  if (request.method === "POST" && path[0] === "orders" && path.length === 3) {
    const o = await db.prepare("SELECT id, total, pay_method FROM orders WHERE order_no = ?").bind(clean(path[1], 20)).first();
    if (!o) return json({ ok: false, error: "not found" }, 404);
    if (path[2] === "paid") {
      const r = await markPaid(env, { orderId: o.id, provider: o.pay_method, providerRef: null, amount: o.total, raw: "manual" });
      return json(r, r.ok ? 200 : 400);
    }
    if (path[2] === "status") {
      const b = await request.json().catch(() => ({}));
      if (!STATUSES.includes(b.status)) return json({ ok: false, error: "bad status" }, 400);
      await db.prepare(`UPDATE orders SET status=?, installer=COALESCE(?, installer), install_at=COALESCE(?, install_at),
                        updated_at=datetime('now') WHERE id=?`)
        .bind(b.status, b.installer ? clean(b.installer, 80) : null, b.install_at ? clean(b.install_at, 30) : null, o.id).run();
      await logEvent(env, o.id, "status_changed", b);
      return json({ ok: true });
    }
  }

  if (request.method === "GET" && path[0] === "summary") {
    const from = clean(url.searchParams.get("from") || "1970-01-01", 10);
    const to = clean(url.searchParams.get("to") || "2999-12-31", 10);
    const row = await db.prepare(
      `SELECT COUNT(*) AS orders,
              SUM(CASE WHEN status IN ('paid','scheduled','installed') THEN total ELSE 0 END) AS paid_total,
              SUM(CASE WHEN status = 'awaiting_payment' THEN total ELSE 0 END) AS awaiting_total,
              SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled
       FROM orders WHERE date(created_at) BETWEEN ? AND ?`
    ).bind(from, to).first();
    const { results: months } = await db.prepare(
      `SELECT strftime('%Y-%m', created_at) AS month, COUNT(*) AS orders,
              SUM(CASE WHEN status IN ('paid','scheduled','installed') THEN total ELSE 0 END) AS paid_total,
              SUM(CASE WHEN status = 'awaiting_payment' THEN total ELSE 0 END) AS awaiting_total,
              SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new_count
       FROM orders WHERE status != 'cancelled' GROUP BY month ORDER BY month DESC LIMIT 24`
    ).all();
    const counts = await db.prepare(
      `SELECT SUM(CASE WHEN status='new' THEN 1 ELSE 0 END) AS new_count,
              SUM(CASE WHEN status='awaiting_payment' THEN 1 ELSE 0 END) AS awaiting_count,
              SUM(CASE WHEN status IN ('paid','scheduled') THEN 1 ELSE 0 END) AS to_install
       FROM orders`
    ).first();
    const paid = row.paid_total || 0;
    const vat = Math.round(paid / 11); // үнэ НӨАТ (10%) орсон гэж тооцов
    return json({ ok: true, from, to, ...row, paid_total: paid, vat_included: vat, net_of_vat: paid - vat, counts, months });
  }

  return json({ ok: false, error: "not found" }, 404);
}
