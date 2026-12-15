import { schema } from "./schema.mjs";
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
  ${schema}
`);

  async function transaction(work) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = await work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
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

  return { db, transaction, snapshot };
}
