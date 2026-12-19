// POST /api/order — вэбсайтын захиалгын маягт
import { json, clean, digits, fmt, esc, logEvent, notifyOwner } from "../lib.js";

const PAY = { QR: "bank", "Зээл": "ardpay", "Бэлэн": "cash" };
const PAY_LABEL = { bank: "Дансаар шилжүүлэх", ardpay: "Хувааж төлөх", qpay: "QPay", cash: "Суурилуулсны дараа" };

export async function onRequestPost({ request, env }) {
  let f;
  try {
    const ct = request.headers.get("content-type") || "";
    f = ct.includes("application/json") ? await request.json() : Object.fromEntries(await request.formData());
  } catch {
    return json({ ok: false, error: "Маягт уншигдсангүй" }, 400);
  }
  if (clean(f["bot-field"])) return json({ ok: true }); // спам бот

  const name = clean(f.name, 80);
  const phone = digits(f.phone).slice(-8);
  const address = clean(f.address, 300);
  if (!name || phone.length !== 8 || !address) return json({ ok: false, error: "Нэр, 8 оронтой утас, хаягаа бөглөнө үү" }, 400);

  const qty = Math.min(Math.max(parseInt(f.qty, 10) || 1, 1), 20);
  const unit = parseInt(env.UNIT_PRICE, 10) || 2800000; // үнийг серверээс авна, хэрэглэгчээс биш
  const total = unit * qty;
  const payMethod = PAY[clean(f.payment_code, 20)] || "bank";
  const payProvider = payMethod === "ardpay" ? clean(f.bnpl, 30) || "ArdPay" : null;

  const db = env.DB;
  await db.prepare(
    `INSERT INTO customers (name, phone, district, address, source) VALUES (?, ?, ?, ?, 'website')
     ON CONFLICT(phone) DO UPDATE SET name=excluded.name, district=excluded.district, address=excluded.address`
  ).bind(name, phone, clean(f.district, 40), address).run();
  const cust = await db.prepare("SELECT id FROM customers WHERE phone = ?").bind(phone).first();

  // Давхцахгүй захиалгын дугаар
  let orderNo, orderId;
  for (let i = 0; i < 5; i++) {
    orderNo = "CS" + String(Math.floor(10000 + Math.random() * 90000));
    try {
      const r = await db.prepare(
        `INSERT INTO orders (order_no, customer_id, color, qty, unit_price, total, pay_method, pay_provider, status, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(orderNo, cust.id, clean(f.color, 20), qty, unit, total, payMethod, payProvider,
             payMethod === "cash" ? "new" : "awaiting_payment", clean(f.note, 500)).run();
      orderId = r.meta.last_row_id;
      break;
    } catch (e) {
      if (!String(e).includes("UNIQUE")) throw e;
    }
  }
  if (!orderId) return json({ ok: false, error: "Түр алдаа гарлаа, дахин оролдоно уу" }, 500);

  await db.prepare("INSERT INTO payments (order_id, provider, amount) VALUES (?, ?, ?)").bind(orderId, payMethod, total).run();
  await logEvent(env, orderId, "order_created", { payMethod, total });

  const msg =
    `🛒 <b>Шинэ захиалга ${orderNo}</b>\n` +
    `${esc(name)} · ${phone}\n${esc(clean(f.district, 40))}, ${esc(address)}\n` +
    `Өнгө: ${esc(clean(f.color, 20))} · ${qty} ш · <b>${fmt(total)}</b>\n` +
    `Төлбөр: ${PAY_LABEL[payMethod]}${payProvider ? " (" + esc(payProvider) + ")" : ""}` +
    (clean(f.note) ? `\nТэмдэглэл: ${esc(clean(f.note, 500))}` : "");
  try {
    const n = await notifyOwner(env, msg);
    if (n && n.skipped) await logEvent(env, orderId, "notify_failed", { reason: "TELEGRAM_BOT_TOKEN эсвэл TELEGRAM_CHAT_ID тохируулаагүй" });
    else if (n && n.ok === false) await logEvent(env, orderId, "notify_failed", n);
  } catch (e) {
    await logEvent(env, orderId, "notify_failed", String(e));
  }

  const res = { ok: true, order_no: orderNo, total, pay_method: payMethod };
  if (payMethod === "bank") {
    res.bank = {
      name: env.BANK_NAME, iban: env.BANK_IBAN, account: env.BANK_ACCOUNT,
      holder: env.BANK_HOLDER, amount: total, reference: `${orderNo} ${phone}`,
    };
  }
  return json(res);
}

export const onRequest = () => json({ ok: false, error: "POST only" }, 405);
