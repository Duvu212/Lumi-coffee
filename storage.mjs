import { DatabaseSync, backup } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdirSync, renameSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { menuSeed } from "./menu-seed.mjs";

// Dùng lại cả lược đồ và các khóa dữ liệu của những bản Lumi trước.
export function openStore(data) {
  mkdirSync(data, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(resolve(data, "lumi.sqlite"), { timeout: 5000 });
  db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA synchronous = FULL;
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
`);

  function transaction(work) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  const get = (key, f) =>
    JSON.parse(
      db.prepare("SELECT value FROM settings WHERE key=?").get(key)?.value ||
        "null",
    ) ?? f;
  const put = (key, v) =>
    db
      .prepare("INSERT OR REPLACE INTO settings VALUES(?,?)")
      .run(key, JSON.stringify(v));

  db.prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
  db.prepare("DELETE FROM invites WHERE expires <= ?").run(Date.now());
  db.prepare(
    "INSERT OR IGNORE INTO settings(key,value) VALUES ('counterMenu',?)",
  ).run(JSON.stringify(menuSeed));

  // Không sao chép tệp đang mở trực tiếp vì các thay đổi mới có thể ở WAL.
  async function snapshot(shop) {
    const folder = resolve(data, "backups");
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const name =
      "lumi-" +
      new Date().toISOString().replace(/[:.]/g, "-") +
      "-" +
      randomUUID().slice(0, 8) +
      ".sqlite";
    const target = resolve(folder, name);
    const temp = target + ".tmp";
    try {
      await backup(db, temp);
      const copy = new DatabaseSync(temp);
      try {
        copy.exec(`PRAGMA journal_mode=DELETE;
          PRAGMA secure_delete=ON;
          DELETE FROM sessions;
          DELETE FROM invites;`);
        copy
          .prepare(
            "INSERT OR IGNORE INTO settings(key,value) VALUES ('counterShop',?)",
          )
          .run(JSON.stringify(shop));
        if (copy.prepare("PRAGMA quick_check").get().quick_check !== "ok")
          throw Error("Bản sao dữ liệu chưa toàn vẹn");
      } finally {
        copy.close();
      }
      renameSync(temp, target);
      return { file: "backups/" + name };
    } finally {
      for (const suffix of ["", "-wal", "-shm", "-journal"])
        rmSync(temp + suffix, { force: true });
    }
  }

  const rows = db.prepare("SELECT * FROM sales ORDER BY id DESC");
  const inDay = db.prepare(
    "SELECT * FROM sales WHERE created>=? AND created<? ORDER BY id DESC",
  );
  function history(start) {
    const list =
      start === undefined ? rows.all() : inDay.all(start, start + 86400000);
    return list.map((r) => ({
      stage: 3,
      ...JSON.parse(r.details),
      id: r.id,
      created: r.created,
    }));
  }
  return { db, get, put, transaction, snapshot, history };
}
