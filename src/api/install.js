// Суурилуулагчийн апп-ын API: /api/install/...
// Нэвтрэлт: эзний аппаас үүсгэсэн хувийн линкийн түлхүүр (Authorization: Bearer <token>).
//   GET  /api/install/me                  — суурилуулагчийн нэр
//   GET  /api/install/jobs                — надад оноогдсон ажлууд (товлосон + сүүлийн 30 хоногт дууссан)
//   GET  /api/install/jobs/:no            — нэг ажлын дэлгэрэнгүй
//   POST /api/install/jobs/:no/onway      — «Замдаа гарлаа» (эзэнд мэдэгдэнэ)
//   POST /api/install/jobs/:no/photo      {data: dataURL} — зураг нэмэх (≤ 6)
//   GET  /api/install/jobs/:no/photo/:id  — зураг харах
//   POST /api/install/push                {endpoint, keys} — утасны мэдэгдэл бүртгэх; /push/test — турших
//   POST /api/install/jobs/:no/done       {checks:[], note} — суурилуулалт дууссан
//   POST /api/install/jobs/:no/problem    {note} — асуудал гарсан
import { json, clean, esc, sha256, normCode, logEvent, notifyOwner, notifyOwnerPhoto, parseDataUrl } from "../lib.js";
import { pushReady, okEndpoint, pushToInstaller } from "../push.js";

export const CHECKS = [
  "Угаалтуурын доорх орон зай, цахилгааны залгуурыг шалгасан",
  "Төхөөрөмжийг бэхэлж, ус алдаагүйг шалгасан",
  "Бохирын хоолойд зөв холбосон",
  "Ус урсгаж, хоол хаягдлаар туршиж ажиллуулсан",
  "Хэрэглэгчид хэрхэн ашиглахыг зааварласан",
  "Баталгааны нөхцөл (моторт 2 жил)-ийг тайлбарласан",
  "Ажлын талбайг цэвэрлэсэн",
];
const MAX_PHOTOS = 6;
const MAX_PHOTO_CHARS = 1_400_000; // ~1 МБ зураг

async function whoAmI(request, env) {
  const auth = request.headers.get("authorization") || "";
  const tok = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  // Урт түлхүүр (хувийн линк) эсвэл 8 тэмдэгтийн нэвтрэх код
  if (tok.length >= 16) return env.DB.prepare("SELECT id, name, phone FROM installers WHERE token_hash = ? AND active = 1").bind(await sha256(tok)).first();
  const code = normCode(tok);
  if (code.length !== 8) return null;
  return env.DB.prepare("SELECT id, name, phone FROM installers WHERE code_hash = ? AND active = 1").bind(await sha256("code:" + code)).first();
}

async function getJob(db, me, no) {
  return db.prepare(
    `SELECT o.id, o.order_no, o.status, o.color, o.qty, o.total, o.pay_method, o.note, o.install_at, o.updated_at,
            c.name, c.phone, c.district, c.address
     FROM orders o JOIN customers c ON c.id = o.customer_id
     WHERE o.order_no = ? AND (o.installer_id = ? OR (o.installer_id IS NULL AND trim(o.installer) = trim(?)))`
  ).bind(clean(no, 20), me.id, me.name).first();
}

export async function onRequest({ request, env, params }) {
  const me = await whoAmI(request, env);
  if (!me) return json({ ok: false, error: "unauthorized" }, 401);
  const path = params.path || [];
  const db = env.DB;
  const M = request.method;

  if (M === "GET" && path[0] === "me") {
    return json({ ok: true, name: me.name, checks: CHECKS, vapid: pushReady(env) ? env.VAPID_PUBLIC_KEY : null });
  }

  // Утасны мэдэгдэл бүртгэх / турших
  if (M === "POST" && path[0] === "push") {
    const b = await request.json().catch(() => ({}));
    if (path[1] === "test") {
      const r = await pushToInstaller(env, me.id, { title: "CleanSink", body: "🔔 Мэдэгдэл ажиллаж байна", url: "/install/" });
      return json({ ok: true, ...r });
    }
    const ep = clean(b.endpoint, 1000), p256dh = clean(b.keys && b.keys.p256dh, 200), auth = clean(b.keys && b.keys.auth, 100);
    if (!okEndpoint(env, ep) || !p256dh || !auth) return json({ ok: false, error: "Мэдэгдлийн бүртгэл буруу" }, 400);
    await db.prepare(
      `INSERT INTO push_subs (installer_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET installer_id=excluded.installer_id, p256dh=excluded.p256dh, auth=excluded.auth`
    ).bind(me.id, ep, p256dh, auth).run();
    return json({ ok: true });
  }

  if (M === "GET" && path[0] === "jobs" && path.length === 1) {
    const { results } = await db.prepare(
      `SELECT o.order_no, o.status, o.color, o.qty, o.install_at, o.updated_at, c.name, c.district, c.address
       FROM orders o JOIN customers c ON c.id = o.customer_id
       WHERE (o.installer_id = ? OR (o.installer_id IS NULL AND trim(o.installer) = trim(?)))
         AND (o.status = 'scheduled' OR (o.status = 'installed' AND o.updated_at >= datetime('now','-30 days')))
       ORDER BY CASE o.status WHEN 'scheduled' THEN 0 ELSE 1 END,
                CASE WHEN o.status = 'scheduled' THEN o.install_at END ASC,
                o.updated_at DESC
       LIMIT 100`
    ).bind(me.id, me.name).all();
    return json({ ok: true, jobs: results });
  }

  if (path[0] !== "jobs" || !path[1]) return json({ ok: false, error: "not found" }, 404);
  const job = await getJob(db, me, path[1]);
  if (!job) return json({ ok: false, error: "Ажил олдсонгүй" }, 404);

  if (M === "GET" && path.length === 2) {
    const pay = await db.prepare("SELECT status FROM payments WHERE order_id = ? AND status = 'paid' LIMIT 1").bind(job.id).first();
    const { results: photos } = await db.prepare("SELECT id, created_at FROM photos WHERE order_id = ? ORDER BY id").bind(job.id).all();
    const { results: evs } = await db.prepare(
      "SELECT kind, detail, created_at FROM events WHERE order_id = ? AND kind IN ('install_onway','install_done','install_problem') ORDER BY id DESC LIMIT 20"
    ).bind(job.id).all();
    const { id, ...rest } = job;
    const collect = !pay; // төлбөр ороогүй бол суурилуулах үед авах
    return json({
      ok: true, job: rest, paid: !!pay, photos, events: evs,
      collect: collect ? { amount: job.total, bank: env.BANK_NAME, account: env.BANK_ACCOUNT, holder: env.BANK_HOLDER, reference: `${job.order_no} ${job.phone}` } : null,
    });
  }

  if (M === "GET" && path[2] === "photo" && path[3]) {
    const ph = await db.prepare("SELECT data FROM photos WHERE id = ? AND order_id = ?").bind(parseInt(path[3], 10), job.id).first();
    const img = ph && parseDataUrl(ph.data);
    if (!img) return json({ ok: false, error: "not found" }, 404);
    return new Response(img.bytes, { headers: { "content-type": img.mime, "cache-control": "private, max-age=86400" } });
  }

  if (M !== "POST") return json({ ok: false, error: "not found" }, 404);
  const b = await request.json().catch(() => ({}));
  const head = `${esc(job.order_no)} · ${esc(job.name)} · ${esc(job.district ? job.district + ", " : "")}${esc(job.address)}`;

  if (path[2] === "onway") {
    if (job.status !== "scheduled") return json({ ok: false, error: "Энэ ажил идэвхгүй байна" }, 400);
    await logEvent(env, job.id, "install_onway", { installer: me.name });
    await notifyOwner(env, `🚚 <b>${esc(me.name)}</b> замдаа гарлаа\n${head}`).catch(() => {});
    return json({ ok: true });
  }

  if (path[2] === "photo") {
    const data = String(b.data || "");
    if (data.length > MAX_PHOTO_CHARS || !parseDataUrl(data)) return json({ ok: false, error: "Зураг буруу эсвэл хэт том" }, 400);
    const c = await db.prepare("SELECT COUNT(*) AS n FROM photos WHERE order_id = ?").bind(job.id).first();
    if (c.n >= MAX_PHOTOS) return json({ ok: false, error: `Хамгийн ихдээ ${MAX_PHOTOS} зураг` }, 400);
    const r = await db.prepare("INSERT INTO photos (order_id, installer_id, data) VALUES (?, ?, ?)").bind(job.id, me.id, data).run();
    return json({ ok: true, id: r.meta.last_row_id });
  }

  if (path[2] === "done") {
    if (job.status !== "scheduled") return json({ ok: false, error: "Энэ ажил аль хэдийн хаагдсан" }, 400);
    const checks = Array.isArray(b.checks) ? b.checks.filter((i) => Number.isInteger(i) && i >= 0 && i < CHECKS.length) : [];
    if (checks.length < CHECKS.length) return json({ ok: false, error: "Шалгах хуудсыг бүрэн бөглөнө үү" }, 400);
    const { results: photos } = await db.prepare("SELECT id, data FROM photos WHERE order_id = ? ORDER BY id").bind(job.id).all();
    if (!photos.length) return json({ ok: false, error: "Дор хаяж 1 зураг оруулна уу" }, 400);
    const note = clean(b.note, 500);
    await db.prepare("UPDATE orders SET status='installed', updated_at=datetime('now') WHERE id=?").bind(job.id).run();
    await logEvent(env, job.id, "install_done", { installer: me.name, note, photos: photos.length });
    try {
      await notifyOwner(env, `✅ <b>Суурилуулалт дууслаа</b> — ${esc(me.name)}\n${head}\nӨнгө: ${esc(job.color || "—")} · Зураг: ${photos.length}` + (note ? `\nТэмдэглэл: ${esc(note)}` : ""));
      await notifyOwnerPhoto(env, photos[photos.length - 1].data, `${esc(job.order_no)} — суурилуулсан байдал`);
    } catch (e) { await logEvent(env, job.id, "notify_failed", String(e)); }
    return json({ ok: true });
  }

  if (path[2] === "problem") {
    const note = clean(b.note, 500);
    if (!note) return json({ ok: false, error: "Асуудлаа бичнэ үү" }, 400);
    await logEvent(env, job.id, "install_problem", { installer: me.name, note });
    await notifyOwner(env, `⚠️ <b>Суурилуулалтад асуудал</b> — ${esc(me.name)}\n${head}\n${esc(note)}`).catch(() => {});
    return json({ ok: true });
  }

  return json({ ok: false, error: "not found" }, 404);
}
