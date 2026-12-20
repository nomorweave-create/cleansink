-- Нийлүүлэгчийн тооцоо (эзний апп → Нийлүүлэгч). Worker автоматаар үүсгэнэ; баримт болгон хадгалав.
-- Агуулахаас авсан багц бүр (жишээ: 14 ш). Багцын төлбөр бүрэн төлөгдсөний дараа дараагийн багцыг авна.
CREATE TABLE IF NOT EXISTS supplier_batches (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  supplier      TEXT NOT NULL,
  qty           INTEGER NOT NULL,             -- авсан ширхэг
  unit_cost     INTEGER NOT NULL DEFAULT 0,   -- нэгжийн өртөг (₮), нийлүүлэгчид төлөх
  taken_at      TEXT NOT NULL,                -- YYYY-MM-DD
  offline_sold  INTEGER NOT NULL DEFAULT 0,   -- апп-д бүртгэгдээгүй (гараар) зарсан ширхэг
  note          TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Нийлүүлэгчид төлсөн төлбөр
CREATE TABLE IF NOT EXISTS supplier_payments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id    INTEGER NOT NULL,
  amount      INTEGER NOT NULL,
  paid_at     TEXT NOT NULL,
  note        TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
