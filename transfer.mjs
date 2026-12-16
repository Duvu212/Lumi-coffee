// Đọc trực tiếp từ máy quầy. Không đưa SQLite, mật khẩu hay thông tin kết nối vào bản triển khai.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tursoStore } from "./turso.mjs";
import { openStore } from "./storage.mjs";
import { soBan, hoaDon } from "./hoa-don.mjs";

const folder = resolve(
  process.env.LUMI_DATA_DIR ||
    fileURLToPath(new URL("./data/", import.meta.url)),
);

function photoIds(menu, bank) {
  const ids = new Set(
    JSON.parse(menu || "[]")
      .map((p) => p.photo)
      .filter((id) => typeof id === "string"),
  );
  const qrPhoto = JSON.parse(bank || "{}").qrPhoto;
  if (qrPhoto) ids.add(qrPhoto);
  return ids;
}

export async function migrate(source, remote) {
  const local = new DatabaseSync(source, { readOnly: true });
  try {
    local.exec("BEGIN");
    const admin = local
      .prepare(
        "SELECT id,email,name,password FROM users WHERE role='admin' ORDER BY id LIMIT 1",
      )
      .get();
    if (!admin)
      throw Error(
        "Hãy tạo tài khoản ở quầy trên máy trước khi chuyển dữ liệu.",
      );
    const settings = new Map(
      local
        .prepare(
          "SELECT key,value FROM settings WHERE key IN ('counterMenu','counterDraft','counterShop','bank')",
        )
        .all()
        .map((r) => [r.key, r.value]),
    );
    if (!settings.has("counterShop"))
      settings.set("counterShop", JSON.stringify({ soBan, hoaDon }));
    const count = local.prepare("SELECT COUNT(*) AS n FROM sales").get().n;
    await remote.init();
    const { db } = remote;
    await remote.transaction(async () => {
      const exists = await db
        .prepare("SELECT 1 FROM users UNION ALL SELECT 1 FROM sales LIMIT 1")
        .get();
      if (exists)
        throw Error(
          "Turso đã có tài khoản hoặc hóa đơn. Dừng để bảo vệ dữ liệu đang dùng.",
        );
      const commands = [
        [
          "INSERT INTO users(id,email,name,role,password) VALUES (?,?,?,'admin',?)",
          admin.id,
          admin.email,
          admin.name,
          admin.password,
        ],
      ];
      for (const [key, value] of settings)
        commands.push([
          "INSERT OR REPLACE INTO settings VALUES(?,?)",
          key,
          value,
        ]);
      await db.batch(commands);
      let part = [],
        size = 0;
      for (const r of local
        .prepare("SELECT id,ref,created,details FROM sales ORDER BY id")
        .iterate()) {
        part.push([
          "INSERT INTO sales(id,ref,created,details) VALUES(?,?,?,?)",
          r.id,
          r.ref,
          r.created,
          r.details,
        ]);
        size += Buffer.byteLength(r.details);
        if (part.length >= 200 || size >= 800000) {
          await db.batch(part);
          part = [];
          size = 0;
        }
      }
      if (part.length) await db.batch(part);
      const photos = local.prepare("SELECT mime,bytes FROM photos WHERE id=?");
      const ids = photoIds(settings.get("counterMenu"), settings.get("bank"));
      for (const id of ids) {
        const pic = photos.get(id);
        if (!pic)
          throw Error(
            "Thiếu ảnh thực đơn hoặc QR. Hãy kiểm tra lại bản sao lưu.",
          );
        await db
          .prepare("INSERT OR IGNORE INTO photos VALUES(?,?,?)")
          .run(id, pic.mime, pic.bytes);
      }
      if (
        (await db.prepare("SELECT COUNT(*) AS n FROM sales").get()).n !== count
      )
        throw Error("Số hóa đơn không khớp.");
    });
    return count;
  } finally {
    local.close();
  }
}

// Khôi phục ra thư mục mới. Không ghi đè cơ sở dữ liệu đang sử dụng.
export async function download(remote, id, output) {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("Cần mã bản sao trên Turso.");
  const { db } = remote;
  const record = await db.prepare("SELECT * FROM backups WHERE id=?").get(id);
  if (!record) throw Error("Không tìm thấy bản sao.");
  const user = JSON.parse(record.admin),
    settings = JSON.parse(record.settings);
  mkdirSync(output, { mode: 0o700 });
  let local;
  try {
    local = openStore(output);
    await local.transaction(async () => {
      const dst = local.db;
      dst
        .prepare(
          "INSERT INTO users(email,name,role,password) VALUES(?,?,'admin',?)",
        )
        .run(user.email, user.name, user.password);
      for (const [key, value] of Object.entries(settings))
        dst
          .prepare("INSERT OR REPLACE INTO settings VALUES(?,?)")
          .run(key, value);
      for (const photo of photoIds(settings.counterMenu, settings.bank)) {
        const row = await db
          .prepare("SELECT mime,bytes FROM photos WHERE id=?")
          .get(photo);
        if (!row) throw Error("Thiếu ảnh trong bản sao.");
        dst
          .prepare("INSERT INTO photos VALUES(?,?,?)")
          .run(photo, row.mime, row.bytes);
      }
      let last = 0;
      for (;;) {
        const page = await db
          .prepare(
            "SELECT * FROM backup_sales WHERE backup=? AND id>? ORDER BY id LIMIT 100",
          )
          .all(id, last);
        if (!page.length) break;
        for (const r of page) {
          dst
            .prepare("INSERT INTO sales VALUES(?,?,?,?)")
            .run(r.id, r.ref, r.created, r.details);
          last = r.id;
        }
      }
    });
    local.db.close();
  } catch (e) {
    local?.db.close();
    rmSync(output, { recursive: true, force: true });
    throw e;
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const store = tursoStore(process.env);
    if (process.argv[2] === "upload") {
      const n = await migrate(resolve(folder, "lumi.sqlite"), store);
      console.log(
        "Đã chuyển tài khoản, cài đặt, thực đơn, đơn nháp và",
        n,
        "hóa đơn.",
      );
    } else if (process.argv[2] === "download") {
      const output = resolve(folder, "backup-" + Date.now());
      await download(store, process.argv[3] || "", output);
      console.log("Đã lưu bản sao trong", output);
    } else throw Error("Chọn upload hoặc download.");
  } catch (e) {
    console.error("Không hoàn tất chuyển dữ liệu.", e.message);
    process.exitCode = 1;
  }
}
