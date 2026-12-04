CREATE TABLE IF NOT EXISTS members (
  rut TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'socio' CHECK (role IN ('socio', 'admin')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  password_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  rut TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (rut) REFERENCES members(rut) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_rut ON sessions(rut);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
