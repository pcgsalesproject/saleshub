-- 026: customer accounts -> sales channel, and the real invoice number.
-- Additive and idempotent. Run manually in the Supabase SQL Editor after 024 / 025.
--
-- Background: the True invoice has a customer code (e.g. 23889422, the same every month) and a separate invoice
-- number (e.g. 14122-02-61006475364). mobile_invoices.invoice_no now holds the real invoice number and the customer
-- code is stored in customer_code, so next month's invoice for the same customer is not treated as a duplicate.

CREATE TABLE IF NOT EXISTS mobile_channels (
  name TEXT PRIMARY KEY,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO mobile_channels (name, sort_order) VALUES
  ('Traditional Trade', 1), ('Modern Trade', 2), ('Tablet', 3)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS mobile_customer_accounts (
  customer_code TEXT PRIMARY KEY CHECK (customer_code ~ '^[0-9]{4,20}$'),
  channel TEXT NOT NULL REFERENCES mobile_channels(name),
  account_name TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The sample invoice names its customer "(ฝ่ายขาย Traditional Trade)".
INSERT INTO mobile_customer_accounts (customer_code, channel, account_name, created_by)
VALUES ('23889422', 'Traditional Trade', 'เพอร์เฟค คอมพาเนียน กรุ๊ป (ฝ่ายขาย Traditional Trade)', 'migration 026')
ON CONFLICT (customer_code) DO NOTHING;

ALTER TABLE mobile_invoices ADD COLUMN IF NOT EXISTS customer_code TEXT;
ALTER TABLE mobile_invoices ADD COLUMN IF NOT EXISTS channel TEXT REFERENCES mobile_channels(name);
ALTER TABLE mobile_expenses ADD COLUMN IF NOT EXISTS channel_snapshot TEXT REFERENCES mobile_channels(name);

CREATE INDEX IF NOT EXISTS mobile_invoices_customer_idx ON mobile_invoices (customer_code, billing_year, billing_month);
CREATE INDEX IF NOT EXISTS mobile_expenses_channel_idx ON mobile_expenses (channel_snapshot);

-- Drafts uploaded before this migration stored the customer code in invoice_no. Keep it as customer_code; the
-- app fills in the real invoice number when the draft is read again ("อ่านข้อมูลจาก PDF ใหม่"). Imported rows are untouched.
UPDATE mobile_invoices SET customer_code = invoice_no
WHERE customer_code IS NULL AND status <> 'imported' AND invoice_no ~ '^[0-9]{4,20}$';

-- Imported figures stay frozen, now including the channel snapshot.
CREATE OR REPLACE FUNCTION mobile_expense_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'mobile_expenses cannot be deleted; void the invoice instead';
  END IF;
  IF NEW.amount IS DISTINCT FROM OLD.amount OR NEW.allowance IS DISTINCT FROM OLD.allowance
     OR NEW.invoice_id IS DISTINCT FROM OLD.invoice_id OR NEW.phone_normalized IS DISTINCT FROM OLD.phone_normalized
     OR NEW.channel_snapshot IS DISTINCT FROM OLD.channel_snapshot THEN
    RAISE EXCEPTION 'imported expense figures cannot be changed';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

ALTER TABLE mobile_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_customer_accounts ENABLE ROW LEVEL SECURITY;
