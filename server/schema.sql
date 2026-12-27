-- Every user belongs to one company and can only see that company's data.
CREATE TABLE IF NOT EXISTS companies (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text NOT NULL,
  is_demo    boolean NOT NULL DEFAULT false, -- demo companies are deleted after a day
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id    integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name          text NOT NULL,
  email         text NOT NULL UNIQUE,
  password_hash text, -- NULL for demo users, who cannot log in with a password
  role          text NOT NULL CHECK (role IN ('employee', 'manager')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS users_company_idx ON users (company_id);

-- Money is stored as whole paise. Floating-point rupees would cause rounding errors.
CREATE TABLE IF NOT EXISTS claims (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id   integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title         text NOT NULL,
  category      text NOT NULL CHECK (category IN ('Travel', 'Meals', 'Lodging', 'Office', 'Other')),
  amount_paise  integer NOT NULL CHECK (amount_paise > 0),
  spent_on      date NOT NULL,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  policy_flags  text[] NOT NULL DEFAULT '{}', -- rules the claim broke when it was submitted
  policy_reason text,                         -- the employee's explanation
  created_at    timestamptz NOT NULL DEFAULT now()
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
  actor_id   integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action     text NOT NULL CHECK (action IN ('submitted', 'approved', 'rejected')),
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS claim_events_claim_idx ON claim_events (claim_id);

-- Each company's spending limit per claim, by category.
CREATE TABLE IF NOT EXISTS policies (
  company_id  integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  category    text NOT NULL,
  limit_paise integer NOT NULL CHECK (limit_paise > 0),
  PRIMARY KEY (company_id, category)
);
