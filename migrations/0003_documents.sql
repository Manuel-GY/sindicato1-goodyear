CREATE TABLE IF NOT EXISTS documents (
  doc_key TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  byte_length INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS document_chunks (
  doc_key TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  data_base64 TEXT NOT NULL,
  PRIMARY KEY (doc_key, chunk_index),
  FOREIGN KEY (doc_key) REFERENCES documents(doc_key) ON DELETE CASCADE
);
