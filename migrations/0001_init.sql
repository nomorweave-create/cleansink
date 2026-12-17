-- CleanSink: үндсэн хүснэгтүүд

CREATE TABLE IF NOT EXISTS customers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL UNIQUE,
  district    TEXT,
  address     TEXT,
  source      TEXT DEFAULT 'website',   -- website | facebook | instagram | telegram | phone
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no      TEXT NOT NULL UNIQUE,      -- CS12345
  customer_id   INTEGER NOT NULL REFERENCES customers(id),
  color         TEXT,
  qty           INTEGER NOT NULL DEFAULT 1,
  unit_price    INTEGER NOT NULL,          -- төгрөг, НӨАТ орсон
  total         INTEGER NOT NULL,
  pay_method    TEXT NOT NULL,             -- bank | ardpay | qpay | cash
  pay_provider  TEXT,                      -- ArdPay, Storepay ...
  status        TEXT NOT NULL DEFAULT 'new', -- new | awaiting_payment | paid | scheduled | installed | cancelled
  note          TEXT,
  photo_key     TEXT,
  installer     TEXT,
  install_at    TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);

CREATE TABLE IF NOT EXISTS payments (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id      INTEGER NOT NULL REFERENCES orders(id),
  provider      TEXT NOT NULL,             -- bank | ardpay | qpay | cash
  provider_ref  TEXT,                      -- төлбөрийн системийн гүйлгээний дугаар
  amount        INTEGER NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending', -- pending | paid | failed | refunded
  raw           TEXT,                      -- callback-ийн эх өгөгдөл (шалгалтад)
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at       TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_ref ON payments(provider, provider_ref);

CREATE TABLE IF NOT EXISTS events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id    INTEGER REFERENCES orders(id),
  kind        TEXT NOT NULL,               -- order_created | payment_paid | status_changed | notify_failed ...
  detail      TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
