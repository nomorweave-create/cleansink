// Нийлүүлэгчийн апп: утсанд суулгах боломж. Өгөгдөл кэшлэхгүй.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
