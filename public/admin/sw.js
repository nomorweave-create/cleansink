// Энгийн service worker: апп-ыг суулгах боломж олгоно. Захиалгын мэдээллийг кэшлэхгүй.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
