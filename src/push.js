// Web Push: суурилуулагчийн апп-д мэдэгдэл (iPhone 16.4+ «Нүүр дэлгэцэд нэмсэн» апп, Android Chrome).
// Нэмэлт сангүй, WebCrypto-оор. Cloudflare → Variables and Secrets:
//   VAPID_PUBLIC_KEY  — нийтийн түлхүүр (base64url, 65 байт)
//   VAPID_PRIVATE_KEY — нууц түлхүүр (base64url, 32 байт) — Secret төрлөөр
// Түлхүүрийг эзний апп → Угсрагч → «Мэдэгдлийн түлхүүр үүсгэх»-ээр үүсгэнэ.

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => {
  s = String(s).replace(/-/g, "+").replace(/_/g, "/");
  const b = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
const concat = (...a) => {
  const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of a) { out.set(x, o); o += x.length; }
  return out;
};

export const pushReady = (env) => !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

// Зөвхөн мэдэгдлийн үйлчилгээнүүдийн хаяг руу илгээнэ
export function okEndpoint(env, ep) {
  let u;
  try { u = new URL(ep); } catch { return false; }
  if (env.PUSH_ALLOW_LOCAL === "1" && u.hostname === "localhost") return true;
  return u.protocol === "https:" && /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname);
}

async function vapidAuth(env, endpoint) {
  const pub = unb64u(env.VAPID_PUBLIC_KEY);
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", d: env.VAPID_PRIVATE_KEY, x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true },
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]
  );
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(enc.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: env.VAPID_SUBJECT || "https://tsever-hub.com",
  })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${env.VAPID_PUBLIC_KEY}`;
}

async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}

// RFC 8291 (aes128gcm) шифрлэлт
export async function encrypt(p256dh, authSecret, payload) {
  const uaPub = unb64u(p256dh);
  const auth = unb64u(authSecret);
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(auth, shared, concat(enc.encode("WebPush: info\0"), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(enc.encode(payload), new Uint8Array([2]))));
  return concat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([asPub.length]), asPub, ct);
}

// Нэг суурилуулагчийн бүх төхөөрөмж рүү илгээх. msg = {title, body, url}
export async function pushToInstaller(env, installerId, msg) {
  if (!pushReady(env) || !installerId) return { sent: 0, total: 0, skipped: true };
  const { results: subs } = await env.DB.prepare("SELECT id, endpoint, p256dh, auth FROM push_subs WHERE installer_id = ?").bind(installerId).all();
  let sent = 0;
  for (const s of subs) {
    try {
      if (!okEndpoint(env, s.endpoint)) continue;
      const body = await encrypt(s.p256dh, s.auth, JSON.stringify(msg));
      const r = await fetch(s.endpoint, {
        method: "POST",
        headers: {
          authorization: await vapidAuth(env, s.endpoint),
          "content-encoding": "aes128gcm",
          "content-type": "application/octet-stream",
          ttl: "86400",
          urgency: "high",
        },
        body,
      });
      if (r.status === 404 || r.status === 410) await env.DB.prepare("DELETE FROM push_subs WHERE id = ?").bind(s.id).run();
      else if (r.ok) sent++;
      else console.log("push failed", r.status, (await r.text()).slice(0, 200));
    } catch (e) { console.log("push error", String(e)); }
  }
  return { sent, total: subs.length };
}
