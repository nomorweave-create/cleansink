// POST /api/pay/:provider/callback — төлбөрийн системээс ирэх мэдэгдэл
import { json, logEvent, notifyOwner, fmt } from "../../../_lib.js";
import { providers, markPaid } from "../../../_payments.js";

export async function onRequestPost({ request, env, params }) {
  const p = providers[params.provider];
  if (!p || !p.verifyCallback) return json({ ok: false }, 404);
  const bodyText = await request.text();
  const v = await p.verifyCallback(env, request, bodyText);
  if (!v) {
    await logEvent(env, null, "callback_rejected", { provider: params.provider });
    return json({ ok: false }, 401);
  }
  // Callback-д итгэхгүй, төлбөрийн системээс өөрөөс нь дахин шалгана
  const st = await p.checkStatus(env, v.provider_ref);
  if (!st.paid) return json({ ok: true, paid: false });

  const pay = await env.DB.prepare("SELECT order_id FROM payments WHERE provider = ? AND provider_ref = ?")
    .bind(params.provider, v.provider_ref).first();
  if (!pay) return json({ ok: false, error: "unknown ref" }, 404);

  const r = await markPaid(env, { orderId: pay.order_id, provider: params.provider, providerRef: v.provider_ref, amount: st.amount, raw: bodyText });
  if (r.ok) await notifyOwner(env, `✅ <b>Төлбөр орлоо</b> ${r.order_no} · ${fmt(st.amount)} · ${params.provider}`);
  return json({ ok: r.ok });
}
