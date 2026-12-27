CREATE TABLE IF NOT EXISTS users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          text NOT NULL,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('employee', 'manager')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Money is stored as whole paise. Floating-point rupees would cause rounding errors.
CREATE TABLE IF NOT EXISTS claims (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id  integer NOT NULL REFERENCES users(id),
  title        text NOT NULL,
  category     text NOT NULL CHECK (category IN ('Travel', 'Meals', 'Lodging', 'Office', 'Other')),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  spent_on     date NOT NULL,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS claims_employee_idx ON claims (employee_id);
CREATE INDEX IF NOT EXISTS claims_status_idx ON claims (status);

-- One receipt per claim, kept apart so that listing claims never loads files.
CREATE TABLE IF NOT EXISTS receipts (
  claim_id  integer PRIMARY KEY REFERENCES claims(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  content   bytea NOT NULL
);

-- History: rows are only ever inserted, never updated.
CREATE TABLE IF NOT EXISTS claim_events (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  claim_id   integer NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  actor_id   integer NOT NULL REFERENCES users(id),
  action     text NOT NULL CHECK (action IN ('submitted', 'approved', 'rejected')),
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS claim_events_claim_idx ON claim_events (claim_id);

-- Spending limit per claim for each category. Managers can change these in the app.
CREATE TABLE IF NOT EXISTS policies (
  category    text PRIMARY KEY,
  limit_paise integer NOT NULL CHECK (limit_paise > 0)
);
INSERT INTO policies (category, limit_paise) VALUES
  ('Travel', 500000), ('Meals', 100000), ('Lodging', 600000), ('Office', 300000), ('Other', 200000)
ON CONFLICT (category) DO NOTHING;

-- Rules the claim broke when it was submitted, and the employee's explanation.
ALTER TABLE claims ADD COLUMN IF NOT EXISTS policy_flags text[] NOT NULL DEFAULT '{}';
ALTER TABLE claims ADD COLUMN IF NOT EXISTS policy_reason text;
