// Суурилуулагчийн апп: суулгах боломж + мэдэгдэл (Web Push). Өгөгдөл кэшлэхгүй.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});

self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch (_) { m = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(m.title || "CleanSink", {
    body: m.body || "Шинэ мэдээлэл ирлээ",
    icon: "/install/icon-192.png",
    badge: "/install/icon-192.png",
    tag: m.url || "cs",
    data: { url: m.url || "/install/" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/install/", self.location.origin).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if (c.url.includes("/install/")) { await c.focus(); return c.navigate ? c.navigate(url) : null; }
    }
    return self.clients.openWindow(url);
  })());
});
