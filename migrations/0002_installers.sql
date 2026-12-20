-- Суурилуулагчийн апп (tsever-hub.com/install)
-- Worker анх ажиллахдаа автоматаар үүсгэнэ; энэ файл баримт болгон хадгалагдана.

CREATE TABLE IF NOT EXISTS installers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  phone       TEXT,
  token_hash  TEXT UNIQUE,                 -- хувийн линкийн түлхүүрийн SHA-256 (түлхүүр өөрөө хадгалагдахгүй)
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Суурилуулалтын зураг (утсан дээр жижигрүүлсэн JPEG, data URL)
CREATE TABLE IF NOT EXISTS photos (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id      INTEGER NOT NULL REFERENCES orders(id),
  installer_id  INTEGER,
  data          TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_photos_order ON photos(order_id);

ALTER TABLE orders ADD COLUMN installer_id INTEGER;

-- Суурилуулагчийн утасны мэдэгдэл (Web Push)
CREATE TABLE IF NOT EXISTS push_subs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  installer_id  INTEGER NOT NULL,
  endpoint      TEXT NOT NULL UNIQUE,
  p256dh        TEXT NOT NULL,
  auth          TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
