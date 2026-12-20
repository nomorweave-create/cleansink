// Эзний апп-ын API: /api/admin/...
//   GET  /api/admin/orders?status=&limit=        — захиалгын жагсаалт
//   POST /api/admin/orders/:no/paid               — дансаар орсон төлбөрийг гараар баталгаажуулах
//   POST /api/admin/orders/:no/status  {status, installer?, install_at?}
//   GET  /api/admin/summary?from=YYYY-MM-DD&to=   — борлуулалт, НӨАТ, хүлээгдэж буй төлбөр
//   GET  /api/admin/installers                    — суурилуулагчид
//   POST /api/admin/installers {name, phone}      — шинэ суурилуулагч (хувийн линк буцаана)
//   POST /api/admin/installers/:id/link           — шинэ линк (хуучин линк ажиллахаа болино)
//   POST /api/admin/installers/:id/active {active}
//   GET  /api/admin/photos/:id                    — суурилуулалтын зураг
//   GET  /api/admin/bot                           — чат ботын мэдээлэл + эзний тэмдэглэгээ
//   POST /api/admin/bot/:item {verdict: ok|wrong|clear, note}
//   GET  /api/admin/supplier                      — нийлүүлэгчийн багц, зарагдсан тоо (захиалгаас), төлбөр, өр
//   POST /api/admin/supplier/batches {supplier_id|supplier, colors:{Цагаан:{qty,off},Саарал,Хар}, unit_cost, taken_at, note}
//   GET/POST /api/admin/supplier/accounts         — нийлүүлэгчийн апп-ын хэрэглэгч (хувийн линк + код)
//   POST /api/admin/supplier/accounts/:id/link | /active
//   POST /api/admin/supplier/batches/:id {...}    — засах
//   POST /api/admin/supplier/payments {batch_id, amount, paid_at, note}
//   POST /api/admin/supplier/payments/:id/delete
//   POST /api/admin/supplier/payments {batch_id, amount, paid_at, colors:{Цагаан:n}, from_account, to_account, note}
//   POST /api/admin/supplier/manual {batch_id, color, qty, kind, sold_at, note, pay_terms, amount, buyer_*} — гараар борлуулалт
//        (pay_terms, amount, buyer_* — зөвхөн эзэнд; нийлүүлэгчийн апп-д харагдахгүй)
//   POST /api/admin/supplier/manual/:id/delete
//   POST /api/admin/supplier/products[/:id] {name, unit_cost, price, supplier_id, active} — нэмэлт бүтээгдэхүүн
//   POST /api/admin/supplier/pmoves {product_id, kind: in|out|pay, qty, amount, at, note}; /pmoves/:id/delete
import { json, isAdmin, clean, digits, logEvent, notifyOwner, sha256, newToken, newCode, normCode, parseDataUrl } from "../lib.js";
import { markPaid } from "../payments.js";
import { pushReady, pushToInstaller } from "../push.js";
import REPORTS from "../reports_data.js";
import PLANS from "../plans_data.js";
import BOT from "../bot_data.js";
import { ledger, COLORS, KINDS, TERMS, PAY_METHODS } from "../supplier_ledger.js";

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
    const { results: photos } = await db.prepare("SELECT id, created_at FROM photos WHERE order_id = ? ORDER BY id").bind(o.id).all();
    return json({ ok: true, order: o, events, payments, history, photos });
  }

  if (request.method === "GET" && path[0] === "me") return json({ ok: true });

  // Суурилуулагчид
  if (path[0] === "installers") {
    const link = (tok) => `${url.origin}/install/?k=${tok}`;
    if (request.method === "GET" && path.length === 1) {
      const { results } = await db.prepare(
        `SELECT i.id, i.name, i.phone, i.active,
                (SELECT COUNT(*) FROM orders o WHERE o.installer_id = i.id AND o.status = 'scheduled') AS open_jobs,
                (SELECT COUNT(*) FROM orders o WHERE o.installer_id = i.id AND o.status = 'installed') AS done_jobs,
                (SELECT COUNT(*) FROM push_subs p WHERE p.installer_id = i.id) AS devices
         FROM installers i ORDER BY i.active DESC, i.name`
      ).all();
      return json({ ok: true, installers: results, push_ready: pushReady(env) });
    }
    if (request.method === "POST" && path.length === 1) {
      const b = await request.json().catch(() => ({}));
      const name = clean(b.name, 80);
      if (!name) return json({ ok: false, error: "Нэр оруулна уу" }, 400);
      const tok = newToken(), code = newCode();
      const r = await db.prepare("INSERT INTO installers (name, phone, token_hash, code_hash) VALUES (?, ?, ?, ?)")
        .bind(name, digits(b.phone).slice(-8) || null, await sha256(tok), await sha256("code:" + normCode(code))).run();
      return json({ ok: true, id: r.meta.last_row_id, link: link(tok), code });
    }
    if (request.method === "POST" && path.length === 3) {
      const id = parseInt(path[1], 10);
      if (path[2] === "link") {
        const tok = newToken(), code = newCode();
        await db.prepare("UPDATE installers SET token_hash = ?, code_hash = ? WHERE id = ?")
          .bind(await sha256(tok), await sha256("code:" + normCode(code)), id).run();
        return json({ ok: true, link: link(tok), code });
      }
      if (path[2] === "active") {
        const b = await request.json().catch(() => ({}));
        await db.prepare("UPDATE installers SET active = ? WHERE id = ?").bind(b.active ? 1 : 0, id).run();
        return json({ ok: true });
      }
    }
  }

  if (request.method === "GET" && path[0] === "photos" && path[1]) {
    const ph = await db.prepare("SELECT data FROM photos WHERE id = ?").bind(parseInt(path[1], 10)).first();
    const img = ph && parseDataUrl(ph.data);
    if (!img) return json({ ok: false, error: "not found" }, 404);
    return new Response(img.bytes, { headers: { "content-type": img.mime, "cache-control": "private, max-age=86400" } });
  }

  // Өдрийн тайлангууд: жагсаалт ба нэг өдрийн тайлан
  if (request.method === "GET" && path[0] === "reports") {
    if (path.length === 1) {
      const list = Object.keys(REPORTS).sort().reverse().map((d) => ({ date: d, title: (REPORTS[d].match(/^#\s*(.+)$/m) || [, d])[1] }));
      return json({ ok: true, reports: list });
    }
    const md = REPORTS[path[1]];
    return md ? json({ ok: true, date: path[1], markdown: md }) : json({ ok: false, error: "Тайлан олдсонгүй" }, 404);
  }

  // Чат ботын мэдээлэл: эзэн зөв/буруу гэж тэмдэглэнэ
  if (path[0] === "bot") {
    const ids = new Set(BOT.groups.flatMap((g) => g.items.map((i) => i.id)));
    if (request.method === "GET" && path.length === 1) {
      const { results } = await db.prepare("SELECT item_id, verdict, note, updated_at FROM bot_feedback").all();
      return json({ ok: true, updated: BOT.updated, groups: BOT.groups, feedback: results });
    }
    if (request.method === "POST" && path.length === 2 && ids.has(path[1])) {
      const b = await request.json().catch(() => ({}));
      if (b.verdict === "clear") {
        await db.prepare("DELETE FROM bot_feedback WHERE item_id = ?").bind(path[1]).run();
        return json({ ok: true });
      }
      if (!["ok", "wrong"].includes(b.verdict)) return json({ ok: false, error: "verdict" }, 400);
      await db.prepare(
        `INSERT INTO bot_feedback (item_id, verdict, note, updated_at) VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(item_id) DO UPDATE SET verdict = excluded.verdict, note = excluded.note, updated_at = excluded.updated_at`
      ).bind(path[1], b.verdict, clean(b.note || "", 1000)).run();
      return json({ ok: true });
    }
    return json({ ok: false, error: "Олдсонгүй" }, 404);
  }

  if (path[0] === "supplier") return supplier(request, db, path, url, env);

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
    const o = await db.prepare(
      `SELECT o.id, o.order_no, o.total, o.pay_method, o.status, o.installer_id, o.install_at, c.name, c.district, c.address
       FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.order_no = ?`
    ).bind(clean(path[1], 20)).first();
    if (!o) return json({ ok: false, error: "not found" }, 404);
    if (path[2] === "paid") {
      const r = await markPaid(env, { orderId: o.id, provider: o.pay_method, providerRef: null, amount: o.total, raw: "manual" });
      return json(r, r.ok ? 200 : 400);
    }
    if (path[2] === "status") {
      const b = await request.json().catch(() => ({}));
      if (!STATUSES.includes(b.status)) return json({ ok: false, error: "bad status" }, 400);
      // Суурилуулагч сонгосон бол нэрийг нь хүснэгтээс авна
      let instId = null, instName = b.installer ? clean(b.installer, 80) : null;
      if (b.installer_id) {
        const ins = await db.prepare("SELECT id, name, phone FROM installers WHERE id = ? AND active = 1").bind(parseInt(b.installer_id, 10)).first();
        if (!ins) return json({ ok: false, error: "Суурилуулагч олдсонгүй" }, 400);
        instId = ins.id; instName = ins.name;
      } else if (instName) {
        // Нэрийг гараар бичсэн ч бүртгэлтэй угсрагчтай таарвал түүнд оноо
        const { results: all } = await db.prepare("SELECT id, name FROM installers WHERE active = 1").all();
        const key = instName.trim().toLowerCase();
        const ins = all.find((i) => i.name.trim().toLowerCase() === key);
        if (ins) { instId = ins.id; instName = ins.name; }
      }
      await db.prepare(`UPDATE orders SET status=?, installer=COALESCE(?, installer), installer_id=COALESCE(?, installer_id),
                        install_at=COALESCE(?, install_at), updated_at=datetime('now') WHERE id=?`)
        .bind(b.status, instName, instId, b.install_at ? clean(b.install_at, 30) : null, o.id).run();
      await logEvent(env, o.id, "status_changed", { status: b.status, installer: instName, install_at: b.install_at || null });
      // Угсрагчийн апп руу мэдэгдэл
      const where = `${o.name} · ${o.district ? o.district + ", " : ""}${o.address || ""}`;
      const jobUrl = `/install/#/j/${encodeURIComponent(o.order_no)}`;
      const newInst = instId || o.installer_id;
      const at = b.install_at ? clean(b.install_at, 30) : o.install_at;
      try {
        if (b.status === "scheduled" && newInst) {
          if (o.installer_id && instId && o.installer_id !== instId) {
            await pushToInstaller(env, o.installer_id, { title: "Ажил шилжлээ", body: `${o.order_no} өөр угсрагчид шилжлээ`, url: "/install/" });
          }
          const fresh = o.status !== "scheduled" || o.installer_id !== newInst;
          if (fresh || at !== o.install_at) {
            await pushToInstaller(env, newInst, { title: fresh ? "🔧 Шинэ ажил" : "🕑 Цаг өөрчлөгдлөө", body: `${at ? at.slice(5).replace("-", ".") : ""}\n${where}`, url: jobUrl });
          }
        } else if (b.status === "cancelled" && o.installer_id && o.status === "scheduled") {
          await pushToInstaller(env, o.installer_id, { title: "Ажил цуцлагдлаа", body: `${o.order_no} · ${where}`, url: "/install/" });
        }
      } catch (e) { console.log("push", String(e)); }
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

// ---- Нийлүүлэгчийн тооцоо ----
// Зарагдсан тоо = төлбөр орсон/товлосон/суурилуулсан захиалгын ширхэг (өнгөөр) + багц бүрт гараар оруулсан «апп-аас гадуур зарсан».
const ymdOk = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? v : null;
const int = (v) => { const n = parseInt(String(v ?? "").replace(/[^\d-]/g, ""), 10); return Number.isFinite(n) ? n : NaN; };

async function supplier(request, db, path, url, env) {
  const M = request.method;
  // Нийлүүлэгчийн апп-ын хэрэглэгчид (хувийн линк + код)
  if (path[1] === "accounts") {
    const link = (tok) => `${url.origin}/supplier/?k=${tok}`;
    if (M === "GET") {
      const { results } = await db.prepare("SELECT id, name, phone, active FROM suppliers ORDER BY active DESC, name").all();
      return json({ ok: true, suppliers: results });
    }
    const b = await request.json().catch(() => ({}));
    if (M === "POST" && path.length === 2) {
      const name = clean(b.name, 80);
      if (!name) return json({ ok: false, error: "Нэр оруулна уу" }, 400);
      const tok = newToken(), code = newCode();
      const r = await db.prepare("INSERT INTO suppliers (name, phone, token_hash, code_hash) VALUES (?, ?, ?, ?)")
        .bind(name, digits(b.phone).slice(-8) || null, await sha256(tok), await sha256("scode:" + normCode(code))).run();
      // Ижил нэртэй, холбоогүй багцуудыг энэ нийлүүлэгчид холбоно; ганц нийлүүлэгч бол холбоогүй бүх багцыг
      const { results: n } = await db.prepare("SELECT COUNT(*) AS c FROM suppliers").all();
      await db.prepare(`UPDATE supplier_batches SET supplier_id = ?, supplier = ? WHERE supplier_id IS NULL ${n[0].c === 1 ? "" : "AND lower(trim(supplier)) = lower(trim(?))"}`)
        .bind(...(n[0].c === 1 ? [r.meta.last_row_id, name] : [r.meta.last_row_id, name, name])).run();
      return json({ ok: true, id: r.meta.last_row_id, link: link(tok), code });
    }
    if (M === "POST" && path.length === 4) {
      const id = int(path[2]);
      if (path[3] === "link") {
        const tok = newToken(), code = newCode();
        await db.prepare("UPDATE suppliers SET token_hash = ?, code_hash = ? WHERE id = ?").bind(await sha256(tok), await sha256("scode:" + normCode(code)), id).run();
        return json({ ok: true, link: link(tok), code });
      }
      if (path[3] === "active") {
        await db.prepare("UPDATE suppliers SET active = ? WHERE id = ?").bind(b.active ? 1 : 0, id).run();
        return json({ ok: true });
      }
    }
    return json({ ok: false, error: "not found" }, 404);
  }
  if (M === "GET" && path.length === 1) {
    const L = await ledger(db);
    const { results: sups } = await db.prepare("SELECT id, name, phone, active FROM suppliers ORDER BY active DESC, name").all();
    const { results: accs } = await db.prepare("SELECT DISTINCT to_account AS a FROM supplier_payments WHERE to_account IS NOT NULL AND to_account != ''").all();
    const { results: fr } = await db.prepare("SELECT DISTINCT from_account AS a FROM supplier_payments WHERE from_account IS NOT NULL AND from_account != ''").all();
    const uniq = (xs) => [...new Set(xs.filter(Boolean))];
    const { results: msgs } = await db.prepare("SELECT * FROM supplier_messages ORDER BY id DESC LIMIT 200").all();
    return json({ ok: true, ...L, suppliers: sups, color_list: COLORS, kinds: KINDS, terms: TERMS, pay_methods: PAY_METHODS, messages: msgs.reverse(),
      to_accounts: uniq([...String(env.SUPPLIER_ACCOUNTS || "").split(","), ...accs.map((x) => x.a)].map((x) => x.trim())),
      from_accounts: uniq([String(env.OWNER_ACCOUNT || "").trim(), ...fr.map((x) => x.a)]) });
  }
  if (M !== "POST") return json({ ok: false, error: "not found" }, 404);
  const b = await request.json().catch(() => ({}));
  if (path[1] === "batches" && path.length <= 3) {
    // Өнгө бүрийн тоо: {Цагаан:{qty,off}, Саарал:{...}, Хар:{...}}
    const colors = {};
    let qty = 0, off = 0;
    for (const c of COLORS) {
      const q = int(b.colors?.[c]?.qty || 0), o = int(b.colors?.[c]?.off || 0);
      if (!(q >= 0 && q <= 10000) || !(o >= 0 && o <= q)) return json({ ok: false, error: `${c}: тоо буруу (зарсан нь авснаас их байж болохгүй)` }, 400);
      colors[c] = { qty: q, off: o }; qty += q; off += o;
    }
    const cost = int(b.unit_cost || 0), at = ymdOk(b.taken_at);
    let sid = b.supplier_id ? int(b.supplier_id) : null, sup = clean(b.supplier, 80);
    if (sid) {
      const s = await db.prepare("SELECT id, name FROM suppliers WHERE id = ?").bind(sid).first();
      if (!s) return json({ ok: false, error: "Нийлүүлэгч олдсонгүй" }, 400);
      sup = s.name;
    }
    if (!sup) return json({ ok: false, error: "Нийлүүлэгч сонгоно уу" }, 400);
    if (!(qty > 0)) return json({ ok: false, error: "Ядаж нэг өнгөнд ширхэг оруулна уу" }, 400);
    if (!(cost >= 0)) return json({ ok: false, error: "Өртөг буруу" }, 400);
    if (!at) return json({ ok: false, error: "Огноо буруу" }, 400);
    if (path.length === 3) {
      const { results: man } = await db.prepare("SELECT color, SUM(qty) AS n FROM supplier_manual_sales WHERE batch_id = ? GROUP BY color").bind(int(path[2])).all();
      for (const m of man) if (colors[m.color] && colors[m.color].qty < colors[m.color].off + m.n)
        return json({ ok: false, error: `${m.color}: гараар бүртгэсэн ${m.n} ш борлуулалтаас бага байж болохгүй` }, 400);
    }
    const cj = JSON.stringify(colors);
    if (path.length === 3) {
      await db.prepare("UPDATE supplier_batches SET supplier=?, supplier_id=?, qty=?, unit_cost=?, taken_at=?, offline_sold=?, colors=?, note=? WHERE id=?")
        .bind(sup, sid, qty, cost, at, off, cj, clean(b.note, 300), int(path[2])).run();
      return json({ ok: true });
    }
    const r = await db.prepare("INSERT INTO supplier_batches (supplier, supplier_id, qty, unit_cost, taken_at, offline_sold, colors, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(sup, sid, qty, cost, at, off, cj, clean(b.note, 300)).run();
    return json({ ok: true, id: r.meta.last_row_id });
  }
  // Нэмэлт бүтээгдэхүүн: жагсаалт (нэр, өртөг, зарах үнэ) ба хөдөлгөөн (авсан, зарсан, төлсөн)
  if (path[1] === "products" && path.length <= 3) {
    const name = clean(b.name, 80), cost = int(b.unit_cost || 0), price = b.price === "" || b.price == null ? null : int(b.price);
    if (!name) return json({ ok: false, error: "Нэр оруулна уу" }, 400);
    if (!(cost >= 0) || (price != null && !(price >= 0))) return json({ ok: false, error: "Үнэ буруу" }, 400);
    const sid = b.supplier_id ? int(b.supplier_id) : null;
    if (path.length === 3) {
      await db.prepare("UPDATE supplier_products SET name=?, unit_cost=?, price=?, supplier_id=COALESCE(?, supplier_id), active=? WHERE id=?")
        .bind(name, cost, price, sid, b.active === false || b.active === 0 ? 0 : 1, int(path[2])).run();
    } else {
      await db.prepare("INSERT INTO supplier_products (name, unit_cost, price, supplier_id) VALUES (?, ?, ?, ?)").bind(name, cost, price, sid).run();
    }
    return json({ ok: true });
  }
  if (path[1] === "pmoves" && path.length === 2) {
    const p = await db.prepare("SELECT * FROM supplier_products WHERE id = ?").bind(int(b.product_id)).first();
    if (!p) return json({ ok: false, error: "Бүтээгдэхүүн сонгоно уу" }, 400);
    if (!["in", "out", "pay"].includes(b.kind)) return json({ ok: false, error: "Төрөл буруу" }, 400);
    const at = ymdOk(b.at), qty = b.kind === "pay" ? 0 : int(b.qty), amount = b.amount === "" || b.amount == null ? null : int(b.amount);
    if (!at) return json({ ok: false, error: "Огноо буруу" }, 400);
    if (b.kind !== "pay" && !(qty > 0 && qty <= 10000)) return json({ ok: false, error: "Ширхэг буруу" }, 400);
    if (b.kind === "pay" && !(amount > 0)) return json({ ok: false, error: "Дүн оруулна уу" }, 400);
    if (b.kind === "out") {
      const L = await ledger(db);
      const st = L.products.find((x) => x.id === p.id)?.stock || 0;
      if (qty > st) return json({ ok: false, error: `Үлдэгдэл ${st} ш л байна` }, 400);
    }
    await db.prepare("INSERT INTO supplier_product_moves (product_id, kind, qty, amount, at, note) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(p.id, b.kind, qty, amount, at, clean(b.note, 300)).run();
    return json({ ok: true });
  }
  if (path[1] === "pmoves" && path[3] === "delete") {
    await db.prepare("DELETE FROM supplier_product_moves WHERE id = ?").bind(int(path[2])).run();
    return json({ ok: true });
  }
  if (path[1] === "payments" && path.length === 2) {
    const amt = int(b.amount), at = ymdOk(b.paid_at);
    const batch = await db.prepare("SELECT id FROM supplier_batches WHERE id = ?").bind(int(b.batch_id)).first();
    if (!batch) return json({ ok: false, error: "Багц сонгоно уу" }, 400);
    if (!(amt > 0) || !at) return json({ ok: false, error: "Дүн эсвэл огноо буруу" }, 400);
    // Аль өнгийн хэдэн төхөөрөмжийн төлбөр вэ: {Цагаан: 2, Хар: 1}
    const pc = {};
    for (const c of COLORS) { const n = int(b.colors?.[c] || 0); if (n > 0 && n <= 10000) pc[c] = n; }
    const acc = (v) => clean(v, 40).toUpperCase().replace(/\s+/g, "");
    const method = PAY_METHODS[b.method] ? b.method : "transfer";
    await db.prepare("INSERT INTO supplier_payments (batch_id, amount, paid_at, note, colors, from_account, to_account, method) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(batch.id, amt, at, clean(b.note, 300), Object.keys(pc).length ? JSON.stringify(pc) : null,
            method === "barter" ? null : acc(b.from_account) || null, method === "barter" ? null : acc(b.to_account) || null, method).run();
    return json({ ok: true });
  }
  // Гараар бүртгэх борлуулалт: апп-аас өмнө, туршилт, бартер...
  if (path[1] === "manual" && (path.length === 2 || (path.length === 3 && int(path[2]) > 0))) {
    const editId = path.length === 3 ? int(path[2]) : null;
    const old = editId ? await db.prepare("SELECT * FROM supplier_manual_sales WHERE id = ?").bind(editId).first() : null;
    if (editId && !old) return json({ ok: false, error: "Олдсонгүй" }, 404);
    const qty = int(b.qty), at = ymdOk(b.sold_at), color = COLORS.includes(b.color) ? b.color : null;
    const batch = await db.prepare("SELECT id FROM supplier_batches WHERE id = ?").bind(int(b.batch_id)).first();
    if (!batch) return json({ ok: false, error: "Багц сонгоно уу" }, 400);
    if (!color) return json({ ok: false, error: "Өнгө сонгоно уу" }, 400);
    if (!KINDS[b.kind]) return json({ ok: false, error: "Төрөл сонгоно уу" }, 400);
    if (!(qty > 0 && qty <= 1000) || !at) return json({ ok: false, error: "Тоо эсвэл огноо буруу" }, 400);
    if (b.pay_terms && !TERMS[b.pay_terms]) return json({ ok: false, error: "Төлбөрийн нөхцөл буруу" }, 400);
    const num = (v) => (v === "" || v == null) ? null : int(v);
    const amount = num(b.amount), received = num(b.received);
    if ((amount != null && !(amount >= 0)) || (received != null && !(received >= 0))) return json({ ok: false, error: "Дүн буруу" }, 400);
    const delivered = b.delivered === false || b.delivered === 0 || b.delivered === "0" ? 0 : 1;
    const owe = b.owe_supplier === false || b.owe_supplier === 0 || b.owe_supplier === "0" ? 0 : 1;
    // Багцад сул байгаа эсэх (засах үед өмнөх бүртгэлийн тоог буцааж тооцно)
    const L = await ledger(db);
    const col = L.batches.find((x) => x.id === batch.id)?.cols.find((c) => c.color === color || c.color === "Тодорхойгүй");
    let free = col ? col.qty - col.off - col.reserved : 0;
    if (old && old.batch_id === batch.id && old.color === color) free += old.qty;
    if (qty > free) return json({ ok: false, error: `Энэ багцад ${color} өнгийн гараар бүртгэх боломжтой ${Math.max(0, free)} ш л байна` }, 400);
    const vals = [batch.id, color, qty, b.kind, at, clean(b.note, 300), b.pay_terms || null, amount, clean(b.buyer_name, 80) || null, clean(b.buyer_phone, 20) || null,
      clean(b.buyer_address, 200) || null, clean(b.buyer_company, 120) || null, clean(b.buyer_reg, 20) || null,
      delivered, ymdOk(b.deliver_at), received, ymdOk(b.due_at), owe, clean(b.barter_what, 300) || null];
    const cols = "batch_id, color, qty, kind, sold_at, note, pay_terms, amount, buyer_name, buyer_phone, buyer_address, buyer_company, buyer_reg, delivered, deliver_at, received, due_at, owe_supplier, barter_what";
    if (editId) {
      await db.prepare(`UPDATE supplier_manual_sales SET ${cols.split(", ").map((c) => c + " = ?").join(", ")} WHERE id = ?`).bind(...vals, editId).run();
    } else {
      await db.prepare(`INSERT INTO supplier_manual_sales (${cols}) VALUES (${vals.map(() => "?").join(", ")})`).bind(...vals).run();
    }
    return json({ ok: true });
  }
  // Нийлүүлэгчтэй асуулт, хариу (нийлүүлэгчийн апп-д харагдана)
  if (path[1] === "messages" && path.length === 2) {
    const sup = await db.prepare("SELECT id FROM suppliers WHERE id = ?").bind(int(b.supplier_id)).first();
    if (!sup) return json({ ok: false, error: "Нийлүүлэгч сонгоно уу (эхлээд «Нийлүүлэгчийн апп»-д нэмнэ)" }, 400);
    const body = String(b.body || "").replace(/[\u0000-\u0009\u000b-\u001f]/g, " ").trim().slice(0, 2000);
    if (!body) return json({ ok: false, error: "Асуултаа бичнэ үү" }, 400);
    await db.prepare("INSERT INTO supplier_messages (supplier_id, sender, body, ref) VALUES (?, 'owner', ?, ?)").bind(sup.id, body, clean(b.ref, 200) || null).run();
    await db.prepare("UPDATE supplier_messages SET read_at = datetime('now') WHERE supplier_id = ? AND sender = 'supplier' AND read_at IS NULL").bind(sup.id).run();
    return json({ ok: true });
  }
  if (path[1] === "manual" && path[3] === "delete") {
    await db.prepare("DELETE FROM supplier_manual_sales WHERE id = ?").bind(int(path[2])).run();
    return json({ ok: true });
  }
  if (path[1] === "payments" && path[3] === "delete") {
    await db.prepare("DELETE FROM supplier_payments WHERE id = ?").bind(int(path[2])).run();
    return json({ ok: true });
  }
  return json({ ok: false, error: "not found" }, 404);
}
