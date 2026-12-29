-- 024: Expense Monitor (mobile phone expenses from True invoices).
-- Additive only: creates new mobile_* tables, does not touch existing tables.
-- Idempotent. Run manually in the Supabase SQL Editor. Money is NUMERIC(12,2), amounts exclude VAT.
-- Actor columns (created_by / updated_by / actor) hold the user's e-mail, like the rest of the app.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1) Allowance (limit per phone per billing cycle). Append-only: a change is a new row that
--    takes effect from `effective_from` (first day of a month), so history is never rewritten.
CREATE TABLE IF NOT EXISTS mobile_allowance_policy (
  id SERIAL PRIMARY KEY,
  allowance_amount NUMERIC(12,2) NOT NULL CHECK (allowance_amount >= 0),
  effective_from DATE NOT NULL UNIQUE CHECK (EXTRACT(DAY FROM effective_from) = 1),
  note TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO mobile_allowance_policy (allowance_amount, effective_from, note, created_by)
SELECT 2000, DATE '2020-01-01', 'initial allowance', 'migration 024'
WHERE NOT EXISTS (SELECT 1 FROM mobile_allowance_policy);

-- 2) Invoices. Rows in status uploaded/parsed/validated are staging only; expenses are
--    written when an Admin confirms the import.
CREATE TABLE IF NOT EXISTS mobile_invoices (
  id SERIAL PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'TRUE',
  invoice_no TEXT NOT NULL,
  billing_year INT NOT NULL CHECK (billing_year BETWEEN 2000 AND 2200),   -- Gregorian
  billing_month INT NOT NULL CHECK (billing_month BETWEEN 1 AND 12),
  cycle_start DATE,
  cycle_end DATE,
  original_filename TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_sha256 TEXT NOT NULL,
  file_size INT NOT NULL,
  declared_phone_count INT,
  subtotal NUMERIC(12,2),
  vat NUMERIC(12,2),
  total NUMERIC(12,2),
  parsed_rows JSONB,
  parse_warnings JSONB,
  validation JSONB,
  status TEXT NOT NULL DEFAULT 'uploaded'
    CHECK (status IN ('uploaded','parsed','validated','imported','failed','voided')),
  imported_at TIMESTAMPTZ,
  imported_by TEXT,
  void_reason TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS mobile_invoices_no_uq
  ON mobile_invoices (provider, invoice_no) WHERE status <> 'voided';
CREATE UNIQUE INDEX IF NOT EXISTS mobile_invoices_sha_uq
  ON mobile_invoices (file_sha256) WHERE status <> 'voided';
CREATE INDEX IF NOT EXISTS mobile_invoices_period_idx ON mobile_invoices (billing_year, billing_month);

-- 3) Effective-dated phone ownership (does not duplicate employees.phone; used to resolve the
--    owner of a number at billing time). effective_to is the last day of ownership (NULL = open).
CREATE TABLE IF NOT EXISTS mobile_phone_assignments (
  id SERIAL PRIMARY KEY,
  phone_normalized TEXT NOT NULL CHECK (phone_normalized ~ '^0[0-9]{8,9}$'),
  employee_pk INT NOT NULL REFERENCES employees(id),
  asset_id INT REFERENCES assets(id),
  effective_from DATE NOT NULL,
  effective_to DATE,
  source TEXT NOT NULL CHECK (source IN ('asset_assignment','change_history','employees_current','manual')),
  confidence TEXT NOT NULL DEFAULT 'high' CHECK (confidence IN ('high','low')),
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from),
  CONSTRAINT mobile_phone_assignments_no_overlap EXCLUDE USING gist (
    phone_normalized WITH =,
    daterange(effective_from, COALESCE(effective_to + 1, 'infinity'::date), '[)') WITH &&
  )
);
CREATE INDEX IF NOT EXISTS mobile_phone_assignments_employee_idx ON mobile_phone_assignments (employee_pk);

-- 4) Expense per phone per invoice, with snapshots of allowance, employee and department.
CREATE TABLE IF NOT EXISTS mobile_expenses (
  id SERIAL PRIMARY KEY,
  invoice_id INT NOT NULL REFERENCES mobile_invoices(id),
  billing_year INT NOT NULL,
  billing_month INT NOT NULL,
  phone_raw TEXT NOT NULL,
  phone_normalized TEXT NOT NULL,
  source_page INT,
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  allowance NUMERIC(12,2) NOT NULL CHECK (allowance >= 0),
  excess NUMERIC(12,2) GENERATED ALWAYS AS (GREATEST(amount - allowance, 0)) STORED,
  employee_pk INT REFERENCES employees(id),
  asset_id INT REFERENCES assets(id),
  employee_code_snapshot TEXT,
  employee_name_snapshot TEXT,
  department_id_snapshot INT,
  department_name_snapshot TEXT,
  match_status TEXT NOT NULL CHECK (match_status IN ('matched','needs_review','unmatched')),
  match_source TEXT,
  match_note TEXT,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (invoice_id, phone_normalized)
);
CREATE INDEX IF NOT EXISTS mobile_expenses_period_idx   ON mobile_expenses (billing_year, billing_month);
CREATE INDEX IF NOT EXISTS mobile_expenses_employee_idx ON mobile_expenses (employee_pk);
CREATE INDEX IF NOT EXISTS mobile_expenses_phone_idx    ON mobile_expenses (phone_normalized);
CREATE INDEX IF NOT EXISTS mobile_expenses_review_idx   ON mobile_expenses (match_status) WHERE match_status <> 'matched';

-- 5) Collection per expense with excess > 0.
CREATE TABLE IF NOT EXISTS mobile_expense_collections (
  id SERIAL PRIMARY KEY,
  expense_id INT NOT NULL UNIQUE REFERENCES mobile_expenses(id),
  amount_due NUMERIC(12,2) NOT NULL CHECK (amount_due > 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','notified','partially_paid','paid','waived')),
  notified_at DATE,
  remark TEXT,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mobile_collections_status_idx ON mobile_expense_collections (status);

-- 6) Payments (several per collection). Append-only; a mistake is voided, never deleted.
CREATE TABLE IF NOT EXISTS mobile_expense_payments (
  id SERIAL PRIMARY KEY,
  collection_id INT NOT NULL REFERENCES mobile_expense_collections(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  paid_at DATE NOT NULL,
  payment_ref TEXT,
  remark TEXT,
  voided_at TIMESTAMPTZ,
  voided_by TEXT,
  void_reason TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mobile_payments_collection_idx ON mobile_expense_payments (collection_id);

-- 7) Audit log (append-only).
CREATE TABLE IF NOT EXISTS mobile_audit_log (
  id BIGSERIAL PRIMARY KEY,
  entity TEXT NOT NULL,
  entity_id INT,
  action TEXT NOT NULL,
  actor TEXT,
  detail JSONB,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mobile_audit_entity_idx ON mobile_audit_log (entity, entity_id);

-- ---------------------------------------------------------------- guards

CREATE OR REPLACE FUNCTION mobile_append_only_guard() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_mobile_audit_guard ON mobile_audit_log;
CREATE TRIGGER trg_mobile_audit_guard BEFORE UPDATE OR DELETE ON mobile_audit_log
  FOR EACH ROW EXECUTE FUNCTION mobile_append_only_guard();

DROP TRIGGER IF EXISTS trg_mobile_allowance_guard ON mobile_allowance_policy;
CREATE TRIGGER trg_mobile_allowance_guard BEFORE UPDATE OR DELETE ON mobile_allowance_policy
  FOR EACH ROW EXECUTE FUNCTION mobile_append_only_guard();

-- Payments: no DELETE; UPDATE may only void (set voided_*), nothing else.
CREATE OR REPLACE FUNCTION mobile_payment_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'mobile_expense_payments cannot be deleted; void it instead';
  END IF;
  IF OLD.voided_at IS NOT NULL THEN
    RAISE EXCEPTION 'a voided payment cannot be changed';
  END IF;
  IF (to_jsonb(NEW) - 'voided_at' - 'voided_by' - 'void_reason')
     IS DISTINCT FROM (to_jsonb(OLD) - 'voided_at' - 'voided_by' - 'void_reason') THEN
    RAISE EXCEPTION 'only voiding is allowed on mobile_expense_payments';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_mobile_payment_guard ON mobile_expense_payments;
CREATE TRIGGER trg_mobile_payment_guard BEFORE UPDATE OR DELETE ON mobile_expense_payments
  FOR EACH ROW EXECUTE FUNCTION mobile_payment_guard();

-- Active payments may never exceed the amount due.
CREATE OR REPLACE FUNCTION mobile_payment_total_guard() RETURNS trigger AS $$
DECLARE due NUMERIC(12,2); paid NUMERIC(12,2);
BEGIN
  SELECT amount_due INTO due FROM mobile_expense_collections WHERE id = NEW.collection_id FOR UPDATE;
  SELECT COALESCE(SUM(amount), 0) INTO paid FROM mobile_expense_payments
    WHERE collection_id = NEW.collection_id AND voided_at IS NULL AND id <> COALESCE(NEW.id, -1);
  IF NEW.voided_at IS NULL AND paid + NEW.amount > due THEN
    RAISE EXCEPTION 'payments (%) would exceed the amount due (%)', paid + NEW.amount, due;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_mobile_payment_total ON mobile_expense_payments;
CREATE TRIGGER trg_mobile_payment_total BEFORE INSERT ON mobile_expense_payments
  FOR EACH ROW EXECUTE FUNCTION mobile_payment_total_guard();

-- Imported figures are frozen: amount, allowance and invoice cannot change.
CREATE OR REPLACE FUNCTION mobile_expense_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'mobile_expenses cannot be deleted; void the invoice instead';
  END IF;
  IF NEW.amount IS DISTINCT FROM OLD.amount OR NEW.allowance IS DISTINCT FROM OLD.allowance
     OR NEW.invoice_id IS DISTINCT FROM OLD.invoice_id OR NEW.phone_normalized IS DISTINCT FROM OLD.phone_normalized THEN
    RAISE EXCEPTION 'imported expense figures cannot be changed';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_mobile_expense_guard ON mobile_expenses;
CREATE TRIGGER trg_mobile_expense_guard BEFORE UPDATE OR DELETE ON mobile_expenses
  FOR EACH ROW EXECUTE FUNCTION mobile_expense_guard();

-- ---------------------------------------------------------------- view

CREATE OR REPLACE VIEW mobile_collection_summary_v AS
SELECT c.id AS collection_id,
       c.expense_id,
       c.amount_due,
       COALESCE(SUM(p.amount) FILTER (WHERE p.voided_at IS NULL), 0)::numeric(12,2) AS amount_collected,
       CASE WHEN c.status = 'waived' THEN 0
            ELSE c.amount_due - COALESCE(SUM(p.amount) FILTER (WHERE p.voided_at IS NULL), 0)
       END::numeric(12,2) AS outstanding,
       c.status
FROM mobile_expense_collections c
LEFT JOIN mobile_expense_payments p ON p.collection_id = c.id
GROUP BY c.id;

-- ---------------------------------------------------------------- RLS
-- The app reads/writes through its own server connection; these tables are not meant to be
-- reached through the Supabase REST API, so RLS is on with no policies.
ALTER TABLE mobile_allowance_policy   ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_invoices           ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_phone_assignments  ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_expenses           ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_expense_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_expense_payments   ENABLE ROW LEVEL SECURITY;
ALTER TABLE mobile_audit_log          ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------- backfill: phone ownership
-- High confidence: asset assignments of a phone asset (dated).
INSERT INTO mobile_phone_assignments (phone_normalized, employee_pk, asset_id, effective_from, effective_to, source, confidence, created_by)
SELECT regexp_replace(a.phone_number, '\D', '', 'g'),
       aa.employee_id, a.id,
       aa.assigned_at::date,
       CASE WHEN aa.returned_at IS NULL THEN NULL ELSE aa.returned_at::date END,
       'asset_assignment', 'high', 'migration 024'
FROM asset_assignments aa
JOIN assets a ON a.id = aa.asset_id
WHERE a.phone_number ~ '[0-9]'
  AND regexp_replace(a.phone_number, '\D', '', 'g') ~ '^0[0-9]{8,9}$'
  AND aa.employee_id IS NOT NULL AND aa.assigned_at IS NOT NULL
  AND (aa.returned_at IS NULL OR aa.returned_at::date >= aa.assigned_at::date)
  AND NOT EXISTS (SELECT 1 FROM mobile_phone_assignments)    -- run once only
ON CONFLICT DO NOTHING;
-- Overlapping or unusable rows are skipped by the exclusion constraint / filters above; the app's
-- import preview reports any phone it cannot resolve as Needs Review instead of guessing.
-- Phones that only exist in employees.phone (no dated history) are intentionally NOT inserted:
-- the importer proposes them as Needs Review so an Admin confirms the effective date.
