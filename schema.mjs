export const schema = `
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('staff','admin')), password TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS invites (
    hash TEXT PRIMARY KEY, email TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('staff','admin')), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, price INTEGER NOT NULL,
    description TEXT NOT NULL, drink_mode TEXT NOT NULL, photo TEXT,
    available INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS photos (
    id TEXT PRIMARY KEY, mime TEXT NOT NULL, bytes BLOB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id), created INTEGER NOT NULL,
    mode TEXT NOT NULL, table_number TEXT NOT NULL, note TEXT NOT NULL,
    lines TEXT NOT NULL, total INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'new',
    UNIQUE(user_id, request_id)
  );
  CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY, ref TEXT UNIQUE, created INTEGER, details TEXT
  );
  CREATE INDEX IF NOT EXISTS sales_by_date ON sales(created);
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;
