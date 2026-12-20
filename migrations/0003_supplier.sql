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

-- 2026.12.20: нийлүүлэгчийн тусдаа апп (tsever-hub.com/supplier) + 3 өнгө
CREATE TABLE IF NOT EXISTS suppliers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  phone       TEXT,
  token_hash  TEXT UNIQUE,                   -- хувийн линкийн SHA-256
  code_hash   TEXT,                          -- 8 тэмдэгтийн кодын SHA-256 ("scode:" угтвартай)
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
ALTER TABLE supplier_batches ADD COLUMN supplier_id INTEGER;
ALTER TABLE supplier_batches ADD COLUMN colors TEXT;            -- {"Цагаан":{"qty":6,"off":0},"Саарал":{...},"Хар":{...}}
ALTER TABLE supplier_payments ADD COLUMN confirmed_at TEXT;     -- нийлүүлэгч «Хүлээн авсан» дарсан цаг

-- Гараар бүртгэх борлуулалт (апп-аас өмнө, туршилт, бартер) — нийлүүлэгчид зарагдсанд тооцогдоно
CREATE TABLE IF NOT EXISTS supplier_manual_sales (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id    INTEGER NOT NULL,
  color       TEXT NOT NULL,                 -- Цагаан | Саарал | Хар
  qty         INTEGER NOT NULL,
  kind        TEXT NOT NULL,                 -- before_app | trial | barter | other
  sold_at     TEXT NOT NULL,
  note        TEXT,                          -- нийлүүлэгчид харагдахгүй
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2026.12.20: төлбөрийн өнгө, данс; гараар борлуулалтын нөхцөл, худалдан авагч (зөвхөн эзэнд)
ALTER TABLE supplier_payments ADD COLUMN colors TEXT;          -- {"Цагаан":2,"Хар":1}
ALTER TABLE supplier_payments ADD COLUMN from_account TEXT;    -- шилжүүлэгч (эзний данс)
ALTER TABLE supplier_payments ADD COLUMN to_account TEXT;      -- хүлээн авагч (нийлүүлэгчийн данс)
ALTER TABLE suppliers ADD COLUMN account TEXT;
ALTER TABLE supplier_manual_sales ADD COLUMN pay_terms TEXT;   -- cash|transfer|barter|app_installment|company_installment|special
ALTER TABLE supplier_manual_sales ADD COLUMN amount INTEGER;
ALTER TABLE supplier_manual_sales ADD COLUMN buyer_name TEXT;
ALTER TABLE supplier_manual_sales ADD COLUMN buyer_phone TEXT;
ALTER TABLE supplier_manual_sales ADD COLUMN buyer_address TEXT;
ALTER TABLE supplier_manual_sales ADD COLUMN buyer_company TEXT;
ALTER TABLE supplier_manual_sales ADD COLUMN buyer_reg TEXT;

-- 2026.12.20: хүлээгдэж буй (өгөөгүй), авлага, нийлүүлэгчид төлөх эсэх; төлбөрийн хэлбэр; асуулт/хариу
ALTER TABLE supplier_manual_sales ADD COLUMN delivered INTEGER NOT NULL DEFAULT 1;   -- 0 = төхөөрөмж хараахан өгөөгүй
ALTER TABLE supplier_manual_sales ADD COLUMN deliver_at TEXT;
ALTER TABLE supplier_manual_sales ADD COLUMN received INTEGER;                        -- орсон / ашигласан дүн
ALTER TABLE supplier_manual_sales ADD COLUMN due_at TEXT;                             -- үлдэгдэл орж ирэх огноо
ALTER TABLE supplier_manual_sales ADD COLUMN owe_supplier INTEGER NOT NULL DEFAULT 1; -- 0 = нийлүүлэгч төлбөргүй гэж зөвшөөрсөн
ALTER TABLE supplier_payments ADD COLUMN method TEXT;                                 -- transfer | cash | barter
CREATE TABLE IF NOT EXISTS supplier_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, supplier_id INTEGER NOT NULL, sender TEXT NOT NULL, -- owner | supplier
  body TEXT NOT NULL, ref TEXT, read_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2026.12.20: нэмэлт бүтээгдэхүүн (алсын удирдлага ×3, хоолойн томруулагч г.м.)
CREATE TABLE IF NOT EXISTS supplier_products ( id INTEGER PRIMARY KEY AUTOINCREMENT, supplier_id INTEGER, name TEXT NOT NULL,
  unit_cost INTEGER NOT NULL DEFAULT 0, price INTEGER, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')) );
CREATE TABLE IF NOT EXISTS supplier_product_moves ( id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL,
  kind TEXT NOT NULL,            -- in (авсан) | out (зарсан) | pay (нийлүүлэгчид төлсөн)
  qty INTEGER NOT NULL DEFAULT 0, amount INTEGER, at TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')) );

-- 2026.12.20: бартераар юу авах (бараа, үйлчилгээ)
ALTER TABLE supplier_manual_sales ADD COLUMN barter_what TEXT;
