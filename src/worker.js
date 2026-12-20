// CleanSink Worker: /api/* → API, бусад нь public/ дахь вэбсайт
import * as order from "./api/order.js";
import * as admin from "./api/admin.js";
import * as paycb from "./api/paycallback.js";
import * as install from "./api/install.js";
import * as supplierApp from "./api/supplier.js";
import { json } from "./lib.js";

// Хүснэгтүүдийг анх удаа автоматаар үүсгэнэ (CREATE IF NOT EXISTS)
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS customers ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE, district TEXT, address TEXT, source TEXT DEFAULT 'website', created_at TEXT NOT NULL DEFAULT (datetime('now')) )`,
  `CREATE TABLE IF NOT EXISTS orders ( id INTEGER PRIMARY KEY AUTOINCREMENT, order_no TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL REFERENCES customers(id), color TEXT, qty INTEGER NOT NULL DEFAULT 1, unit_price INTEGER NOT NULL, total INTEGER NOT NULL, pay_method TEXT NOT NULL, pay_provider TEXT, status TEXT NOT NULL DEFAULT 'new', note TEXT, photo_key TEXT, installer TEXT, install_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')) )`,
  `CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at)`,
  `CREATE TABLE IF NOT EXISTS payments ( id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL REFERENCES orders(id), provider TEXT NOT NULL, provider_ref TEXT, amount INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', raw TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), paid_at TEXT )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_ref ON payments(provider, provider_ref)`,
  `CREATE TABLE IF NOT EXISTS events ( id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER REFERENCES orders(id), kind TEXT NOT NULL, detail TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')) )`,
  `CREATE TABLE IF NOT EXISTS installers ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT, token_hash TEXT UNIQUE, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')) )`,
  `CREATE TABLE IF NOT EXISTS photos ( id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL REFERENCES orders(id), installer_id INTEGER, data TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')) )`,
  `CREATE INDEX IF NOT EXISTS idx_photos_order ON photos(order_id)`,
  `CREATE TABLE IF NOT EXISTS push_subs ( id INTEGER PRIMARY KEY AUTOINCREMENT, installer_id INTEGER NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')) )`,
  `CREATE TABLE IF NOT EXISTS supplier_batches ( id INTEGER PRIMARY KEY AUTOINCREMENT, supplier TEXT NOT NULL, qty INTEGER NOT NULL, unit_cost INTEGER NOT NULL DEFAULT 0, taken_at TEXT NOT NULL, offline_sold INTEGER NOT NULL DEFAULT 0, note TEXT, supplier_id INTEGER, colors TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')) )`,
  `CREATE TABLE IF NOT EXISTS supplier_payments ( id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id INTEGER NOT NULL, amount INTEGER NOT NULL, paid_at TEXT NOT NULL, note TEXT, confirmed_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')) )`,
  `CREATE TABLE IF NOT EXISTS suppliers ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT, token_hash TEXT UNIQUE, code_hash TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')) )`,
  `CREATE TABLE IF NOT EXISTS supplier_manual_sales ( id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id INTEGER NOT NULL, color TEXT NOT NULL, qty INTEGER NOT NULL, kind TEXT NOT NULL, sold_at TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')) )`,
  `CREATE TABLE IF NOT EXISTS supplier_messages ( id INTEGER PRIMARY KEY AUTOINCREMENT, supplier_id INTEGER NOT NULL, sender TEXT NOT NULL, body TEXT NOT NULL, ref TEXT, read_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')) )`,
  `CREATE TABLE IF NOT EXISTS supplier_products ( id INTEGER PRIMARY KEY AUTOINCREMENT, supplier_id INTEGER, name TEXT NOT NULL, unit_cost INTEGER NOT NULL DEFAULT 0, price INTEGER, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')) )`,
  `CREATE TABLE IF NOT EXISTS supplier_product_moves ( id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL, kind TEXT NOT NULL, qty INTEGER NOT NULL DEFAULT 0, amount INTEGER, at TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')) )`,
  `CREATE TABLE IF NOT EXISTS bot_feedback ( item_id TEXT PRIMARY KEY, verdict TEXT NOT NULL, note TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')) )`
];
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady || !env.DB) return;
  await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
  // Хуучин orders хүснэгтэд шинэ багана нэмэх
  const { results: cols } = await env.DB.prepare("PRAGMA table_info(orders)").all();
  if (!cols.some((c) => c.name === "installer_id")) {
    await env.DB.prepare("ALTER TABLE orders ADD COLUMN installer_id INTEGER").run();
  }
  const { results: icols } = await env.DB.prepare("PRAGMA table_info(installers)").all();
  if (!icols.some((c) => c.name === "code_hash")) {
    await env.DB.prepare("ALTER TABLE installers ADD COLUMN code_hash TEXT").run();
  }
  // Нийлүүлэгчийн хүснэгтэд шинэ багана (2026.12.20)
  const addCols = async (t, list) => {
    const { results } = await env.DB.prepare(`PRAGMA table_info(${t})`).all();
    for (const [n, ty] of list) if (!results.some((c) => c.name === n)) await env.DB.prepare(`ALTER TABLE ${t} ADD COLUMN ${n} ${ty}`).run();
  };
  await addCols("supplier_batches", [["supplier_id", "INTEGER"], ["colors", "TEXT"]]);
  await addCols("supplier_payments", [["confirmed_at", "TEXT"], ["colors", "TEXT"], ["from_account", "TEXT"], ["to_account", "TEXT"]]);
  await addCols("suppliers", [["account", "TEXT"]]);
  await addCols("supplier_manual_sales", [["pay_terms", "TEXT"], ["amount", "INTEGER"], ["buyer_name", "TEXT"], ["buyer_phone", "TEXT"],
    ["buyer_address", "TEXT"], ["buyer_company", "TEXT"], ["buyer_reg", "TEXT"],
    ["delivered", "INTEGER NOT NULL DEFAULT 1"], ["deliver_at", "TEXT"], ["received", "INTEGER"], ["due_at", "TEXT"], ["owe_supplier", "INTEGER NOT NULL DEFAULT 1"], ["barter_what", "TEXT"]]);
  await addCols("supplier_payments", [["method", "TEXT"]]);
  schemaReady = true;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
    // Суурилуулагчийн апп-ын manifest: iPhone-д «Нүүр дэлгэцэд нэмэх» үед нэвтрэлтийн линк хадгалагдана
    if (p === "/install/manifest.webmanifest") {
      const k = (url.searchParams.get("k") || "").match(/^[A-Za-z0-9_-]{16,64}$/);
      return new Response(JSON.stringify({
        name: "CleanSink суурилуулагч", short_name: "CS Угсрагч",
        start_url: "/install/" + (k ? "?k=" + k[0] : ""), scope: "/install/", display: "standalone",
        background_color: "#f4f3ef", theme_color: "#0f2440",
        icons: [
          { src: "/install/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/install/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/install/icon.svg", sizes: "any", type: "image/svg+xml" },
        ],
      }), { headers: { "content-type": "application/manifest+json", "cache-control": "no-store" } });
    }
    if (p === "/supplier/manifest.webmanifest") {
      const k = (url.searchParams.get("k") || "").match(/^[A-Za-z0-9_-]{16,64}$/);
      return new Response(JSON.stringify({
        name: "CleanSink нийлүүлэгч", short_name: "CS Нийлүүлэгч",
        start_url: "/supplier/" + (k ? "?k=" + k[0] : ""), scope: "/supplier/", display: "standalone",
        background_color: "#f4f3ef", theme_color: "#0f2440",
        icons: [
          { src: "/install/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/install/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      }), { headers: { "content-type": "application/manifest+json", "cache-control": "no-store" } });
    }
    if (!p.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (!env.DB) return json({ ok: false, error: "Өгөгдлийн сан холбогдоогүй байна" }, 503);
    try {
      await ensureSchema(env);
      if (p === "/api/order") {
        return request.method === "POST" ? order.onRequestPost({ request, env }) : order.onRequest();
      }
      if (p.startsWith("/api/admin/")) {
        const path = p.slice("/api/admin/".length).split("/").filter(Boolean).map(decodeURIComponent);
        return admin.onRequest({ request, env, params: { path } });
      }
      if (p.startsWith("/api/install/")) {
        const path = p.slice("/api/install/".length).split("/").filter(Boolean).map(decodeURIComponent);
        return install.onRequest({ request, env, params: { path } });
      }
      if (p.startsWith("/api/supplier/")) {
        const path = p.slice("/api/supplier/".length).split("/").filter(Boolean).map(decodeURIComponent);
        return supplierApp.onRequest({ request, env, params: { path } });
      }
      const m = p.match(/^\/api\/pay\/([a-z]+)\/callback$/);
      if (m && request.method === "POST") return paycb.onRequestPost({ request, env, params: { provider: m[1] } });
      if (p === "/api/health") return json({ ok: true });
      return json({ ok: false, error: "not found" }, 404);
    } catch (e) {
      console.error(e);
      return json({ ok: false, error: "Серверийн алдаа" }, 500);
    }
  },
};
