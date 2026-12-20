// Нийлүүлэгчийн тооцоо: багц (3 өнгөөр), зарагдсан тоо (захиалгаас), төлбөр, өр.
// Захиалгыг өнгө бүрээр нь эхний багцаас эхлэн дарааллаар (FIFO) хуваарилна.
export const COLORS = ["Цагаан", "Саарал", "Хар"];
const SOLD = "('paid','scheduled','installed')";
// Гараар бүртгэх борлуулалтын төрөл (эзний апп-д бүртгэгдээгүй)
// Гараар борлуулалтын төлбөрийн нөхцөл (зөвхөн эзэнд)
export const TERMS = { cash: "Бэлэн", transfer: "Шилжүүлэг", barter: "Бартер", app_installment: "Апп-аар хувааж төлсөн",
  company_installment: "Компанийн хувааж төлөх", free: "Үнэгүй", special: "Тусгай онцгой нөхцөл" };
export const KINDS = { before_app: "Апп-аас өмнө зарсан", trial: "Туршилтын борлуулалт", barter: "Бартер",
  dealer: "Борлуулагчид өгсөн (дилер)", warranty: "Баталгаат солилт", other: "Бусад" };
// Нийлүүлэгчид төлсөн төлбөрийн хэлбэр
export const PAY_METHODS = { transfer: "Шилжүүлэг", cash: "Бэлэн", barter: "Бартер (бараа, үйлчилгээ)" };
// Гараар борлуулалт: delivered=0 → төхөөрөмж хараахан өгөөгүй (нөөцөлсөн); owe_supplier=0 → нийлүүлэгчид төлөхгүй (тохиролцсон)

export function normColor(c) {
  const s = String(c || "").toLowerCase();
  if (s.includes("цагаан") || s.includes("white")) return "Цагаан";
  if (s.includes("саарал") || s.includes("gray") || s.includes("grey")) return "Саарал";
  if (s.includes("хар") || s.includes("black")) return "Хар";
  return null;
}

// Багцын өнгөний задаргаа: {Цагаан:{qty,off}, ...}. Хуучин (өнгөгүй) багц → «Тодорхойгүй».
export function batchColors(b) {
  let c = null;
  try { c = b.colors ? JSON.parse(b.colors) : null; } catch (_) {}
  if (c && typeof c === "object") return COLORS.map((k) => ({ color: k, qty: +(c[k]?.qty || 0), off: +(c[k]?.off || 0) }));
  return [{ color: "Тодорхойгүй", qty: b.qty, off: b.offline_sold || 0 }];
}

export async function ledger(db, supplierId) {
  const { results: batches } = await db.prepare("SELECT * FROM supplier_batches ORDER BY taken_at, id").all();
  const { results: pays } = await db.prepare("SELECT * FROM supplier_payments ORDER BY paid_at DESC, id DESC").all();
  const { results: manual } = await db.prepare("SELECT * FROM supplier_manual_sales ORDER BY sold_at DESC, id DESC").all();
  const start = batches.length ? batches[0].taken_at : "2999-12-31";
  const { results: orders } = await db.prepare(
    `SELECT o.order_no, o.qty, o.color, o.status, o.created_at, c.name FROM orders o JOIN customers c ON c.id = o.customer_id
     WHERE o.status IN ${SOLD} AND date(o.created_at) >= ? ORDER BY o.created_at, o.id`
  ).bind(start).all();

  // off = багцад шууд оруулсан (хуучин) + гараар бүртгэсэн, өгсөн борлуулалт; reserved = өгөөгүй (хүлээгдэж буй)
  const isDel = (m) => m.delivered == null || m.delivered === 1;
  const bs = batches.map((b) => ({ ...b, cols: batchColors(b).map((x) => {
    const mine = manual.filter((m) => m.batch_id === b.id && (m.color === x.color || x.color === "Тодорхойгүй"));
    const off = x.off + mine.filter(isDel).reduce((a, m) => a + m.qty, 0);
    const reserved = mine.filter((m) => !isDel(m)).reduce((a, m) => a + m.qty, 0);
    return { ...x, off, reserved, app: 0, room: Math.max(0, x.qty - off - reserved) };
  }) }));
  const alloc = [];
  let unassigned = 0;
  const take = (o, color, n) => {
    // эхлээд тухайн өнгөний сул зай, өнгө тодорхойгүй бол дурын өнгө
    for (const b of bs) for (const x of b.cols) {
      if (!n) return 0;
      if (x.room <= 0) continue;
      if (color && x.color !== color && x.color !== "Тодорхойгүй") continue;
      const k = Math.min(x.room, n); x.room -= k; x.app += k; n -= k;
      alloc.push({ order_no: o.order_no, name: o.name, created_at: o.created_at, status: o.status, color: color || x.color, color_known: !!color, qty: k, batch_id: b.id });
    }
    return n;
  };
  for (const o of orders) unassigned += take(o, normColor(o.color), o.qty || 1);

  let out = bs.map((b) => {
    // Нийлүүлэгчид өнгөөр нь төлсөн ширхэг бүртгэсэн борлуулалтаас их бол зөрүүг «төлсөн (борлуулалт бүртгээгүй)» гэж зарагдсанд тооцно
    const paidUnits = {};
    for (const p of pays.filter((p) => p.batch_id === b.id)) {
      let c = {}; try { c = JSON.parse(p.colors || "{}") || {}; } catch (_) {}
      for (const k in c) paidUnits[k] = (paidUnits[k] || 0) + (+c[k] || 0);
    }
    const cols = b.cols.map(({ room, ...x }) => {
      const rec = x.off + x.app;
      const pu = x.color === "Тодорхойгүй" ? Object.values(paidUnits).reduce((a, n) => a + n, 0) : (paidUnits[x.color] || 0);
      const extra = Math.max(0, Math.min(pu - rec, x.qty - rec - x.reserved));
      const sold = rec + extra;
      return { ...x, paid_unrec: extra, paid_units: pu, sold, stock: x.qty - sold, free: x.qty - sold - x.reserved };
    });
    const sold = cols.reduce((a, x) => a + x.sold, 0);
    const reserved = cols.reduce((a, x) => a + x.reserved, 0);
    const notOwed = manual.filter((m) => m.batch_id === b.id && isDel(m) && m.owe_supplier === 0).reduce((a, m) => a + m.qty, 0);
    const paid = pays.filter((p) => p.batch_id === b.id).reduce((a, p) => a + p.amount, 0);
    const value = (b.qty - notOwed) * b.unit_cost; // нийлүүлэгч төлбөргүй гэж зөвшөөрсөн (баталгаат солилт г.м.) нь хасагдана
    const { cols: _c, ...rest } = b;
    return { ...rest, cols, sold, app_sold: cols.reduce((a, x) => a + x.app, 0), stock: b.qty - sold, value, paid,
             reserved, not_owed: notOwed,
             debt: value - paid, due_now: Math.max(0, (sold - notOwed) * b.unit_cost - paid), closed: value > 0 && paid >= value };
  });
  const manualOut = manual.map((m) => ({ ...m, delivered: isDel(m) ? 1 : 0, kind_label: KINDS[m.kind] || m.kind, terms_label: TERMS[m.pay_terms] || "",
    receivable: m.amount != null ? Math.max(0, m.amount - (m.received || 0)) : 0 }));
  let payments = pays, sales = alloc, man = manualOut;
  if (supplierId != null) {
    // Нийлүүлэгчид холбоогүй багц: ганц нийлүүлэгч бүртгэлтэй бол түүнийх гэж үзнэ
    const { results: act } = await db.prepare("SELECT id FROM suppliers WHERE active = 1").all();
    const solo = act.length === 1 && act[0].id === supplierId;
    out = out.filter((b) => b.supplier_id === supplierId || (solo && b.supplier_id == null));
    const ids = new Set(out.map((b) => b.id));
    payments = pays.filter((p) => ids.has(p.batch_id));
    sales = alloc.filter((a) => ids.has(a.batch_id));
    man = manualOut.filter((m) => ids.has(m.batch_id));
  }
  const sum = (k) => out.reduce((a, b) => a + b[k], 0);
  // Нэмэлт бүтээгдэхүүн (алсын удирдлага, хоолойн томруулагч г.м.): авсан (in), зарсан (out), нийлүүлэгчид төлсөн (pay)
  const { results: prods } = await db.prepare("SELECT * FROM supplier_products ORDER BY active DESC, name").all();
  const { results: moves } = await db.prepare("SELECT * FROM supplier_product_moves ORDER BY at DESC, id DESC").all();
  let products = prods.map((p) => {
    const mv = moves.filter((m) => m.product_id === p.id);
    const q = (k) => mv.filter((m) => m.kind === k).reduce((a, m) => a + (m.qty || 0), 0);
    const got = q("in"), sold = q("out");
    const paid = mv.filter((m) => m.kind === "pay").reduce((a, m) => a + (m.amount || 0), 0);
    const income = mv.filter((m) => m.kind === "out").reduce((a, m) => a + (m.amount || 0), 0);
    const value = got * p.unit_cost;
    return { ...p, got, sold, stock: got - sold, paid, value, debt: value - paid, due_now: Math.max(0, sold * p.unit_cost - paid), income };
  });
  let productMoves = moves;
  if (supplierId != null) {
    const { results: act } = await db.prepare("SELECT id FROM suppliers WHERE active = 1").all();
    const solo = act.length === 1 && act[0].id === supplierId;
    products = products.filter((p) => p.supplier_id === supplierId || (solo && p.supplier_id == null));
    const ids = new Set(products.map((p) => p.id));
    productMoves = moves.filter((m) => ids.has(m.product_id));
  }
  const ps = (k) => products.reduce((a, p) => a + p[k], 0);
  const byColor = {};
  for (const b of out) for (const x of b.cols) {
    const t = (byColor[x.color] = byColor[x.color] || { color: x.color, qty: 0, sold: 0, stock: 0 });
    t.qty += x.qty; t.sold += x.sold; t.stock += x.stock; t.reserved = (t.reserved || 0) + x.reserved; t.free = (t.free || 0) + x.free;
  }
  return { batches: out, payments, sales, manual: man, products, product_moves: productMoves,
    acc_totals: { value: ps("value"), paid: ps("paid"), debt: ps("debt"), due_now: ps("due_now"), income: ps("income") }, unassigned: supplierId != null ? 0 : unassigned,
    colors: Object.values(byColor),
    totals: { qty: sum("qty"), sold: sum("sold"), stock: sum("stock"), reserved: sum("reserved"), value: sum("value"), paid: sum("paid"), debt: sum("debt"), due_now: sum("due_now") } };
}
