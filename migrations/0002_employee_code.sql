ALTER TABLE members ADD COLUMN employee_code TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_members_employee_code
  ON members(employee_code)
  WHERE employee_code IS NOT NULL;
