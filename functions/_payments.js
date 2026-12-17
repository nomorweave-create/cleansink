// Төлбөрийн системүүдийн нэгдсэн интерфейс.
// Шинэ систем нэмэхдээ доорх хэлбэрээр нэг объект нэмнэ:
//   createInvoice(env, order)  -> { provider_ref, pay_url?, qr_text?, qr_image? }
//   verifyCallback(env, request, bodyText) -> { provider_ref, paid: bool, amount, raw } | null (хуурамч бол null)
//   checkStatus(env, provider_ref) -> { paid: bool, amount }   (callback-ийг давхар шалгах)
// Нууц түлхүүрүүдийг зөвхөн Cloudflare-ийн Secrets-д хадгална.

export const providers = {
  // Дансаар шилжүүлэг: гараар баталгаажуулна (эзний апп-аас "Төлбөр орсон" дарна).
  bank: {
    ready: () => true,
    async createInvoice(env, order) {
      return { provider_ref: null, manual: true };
    },
  },

  // ArdPay — API баримт бичиг, merchant ID, түлхүүр ирмэгц энд бөглөнө.
  ardpay: {
    ready: (env) => !!(env.ARDPAY_MERCHANT_ID && env.ARDPAY_API_KEY && env.ARDPAY_BASE_URL),
    async createInvoice(env, order) {
      throw new Error("ArdPay холболт хараахан тохируулагдаагүй");
    },
    async verifyCallback(env, request, bodyText) {
      return null; // гарын үсэг шалгах аргыг ArdPay-ийн бичиг баримтаас авна
    },
    async checkStatus(env, ref) {
      throw new Error("ArdPay холболт хараахан тохируулагдаагүй");
    },
  },

  // QPay — merchant гэрээ байгуулсны дараа бөглөнө.
  qpay: {
    ready: (env) => !!(env.QPAY_USERNAME && env.QPAY_PASSWORD && env.QPAY_INVOICE_CODE),
    async createInvoice() { throw new Error("QPay холболт хараахан тохируулагдаагүй"); },
    async verifyCallback() { return null; },
    async checkStatus() { throw new Error("QPay холболт хараахан тохируулагдаагүй"); },
  },
};

// Төлбөр баталгаажсаныг бүртгэх: давхар callback ирсэн ч нэг л удаа тооцно.
export async function markPaid(env, { orderId, provider, providerRef, amount, raw }) {
  const db = env.DB;
  const order = await db.prepare("SELECT id, order_no, total, status FROM orders WHERE id = ?").bind(orderId).first();
  if (!order) return { ok: false, error: "order not found" };
  if (Number(amount) < Number(order.total)) return { ok: false, error: "amount less than total" };
  await db.batch([
    db.prepare(
      `UPDATE payments SET status='paid', provider_ref=COALESCE(?, provider_ref), raw=?, paid_at=datetime('now')
       WHERE order_id=? AND provider=? AND status!='paid'`
    ).bind(providerRef ?? null, raw ? String(raw).slice(0, 4000) : null, orderId, provider),
    db.prepare(
      `UPDATE orders SET status=CASE WHEN status IN ('new','awaiting_payment') THEN 'paid' ELSE status END,
       updated_at=datetime('now') WHERE id=?`
    ).bind(orderId),
    db.prepare("INSERT INTO events (order_id, kind, detail) VALUES (?, 'payment_paid', ?)").bind(orderId, JSON.stringify({ provider, providerRef, amount })),
  ]);
  return { ok: true, order_no: order.order_no };
}
