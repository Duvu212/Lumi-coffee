import { schema } from "./schema.mjs";
import { menuSeed } from "./menu-seed.mjs";
import { randomUUID } from "node:crypto";

// SQL over HTTP (Hrana). Không dùng tệp trong /tmp làm nơi lưu dữ liệu của quầy.
function endpoint(value) {
  const url = new URL(value.replace(/^libsql:/, "https:"));
  if (
    url.protocol !== "https:" ||
    !url.hostname.endsWith(".turso.io") ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash
  )
    throw Error("Địa chỉ Turso không hợp lệ");
  return url.href.replace(/\/$/, "") + "/v3/pipeline";
}
function encode(v) {
  if (v === null) return { type: "null" };
  if (typeof v === "string") return { type: "text", value: v };
  if (Number.isSafeInteger(v)) return { type: "integer", value: String(v) };
  if (v instanceof Uint8Array)
    return { type: "blob", base64: Buffer.from(v).toString("base64") };
  throw Error("Kiểu dữ liệu không hỗ trợ");
}
function decode(cell) {
  switch (cell.type) {
    case "integer":
      return Number(cell.value);
    case "blob":
      return Buffer.from(cell.base64, "base64");
    case "null":
      return null;
    case "text":
    case "float":
      return cell.value;
    default:
      throw Error("Phản hồi không hợp lệ");
  }
}

function connect(url, token, transport) {
  const initial = endpoint(url);
  // Một stream chỉ thuộc về một yêu cầu. Không chia sẻ baton giữa các máy.
  let baton = null,
    target = initial;
  async function pipeline(commands, keep = false) {
    const requests = commands.map(([sql, ...args]) => ({
      type: "execute",
      stmt: { sql, args: args.map(encode) },
    }));
    if (!keep) requests.push({ type: "close" });
    const res = await transport(target, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify({ baton, requests }),
    });
    if (!res.ok) throw Error("Turso HTTP " + res.status);
    const data = await res.json();
    if (keep && !data.baton) throw Error("Giao dịch đã hết hạn");
    baton = keep ? data.baton : null;
    target = keep
      ? data.base_url
        ? endpoint(data.base_url)
        : target
      : initial;
    if (data.results?.length !== requests.length)
      throw Error("Thiếu kết quả Turso");
    return data.results.slice(0, commands.length).map((item) => {
      if (item.type !== "ok")
        throw Error("Turso " + (item.error?.code || "query failed"));
      const r = item.response.result;
      return {
        rows: r.rows.map((row) =>
          Object.fromEntries(r.cols.map((c, i) => [c.name, decode(row[i])])),
        ),
        changes: r.affected_row_count,
        lastInsertRowid: Number(r.last_insert_rowid),
      };
    });
  }
  const db = {
    prepare(sql) {
      const query = async (...args) =>
        (await pipeline([[sql, ...args]], !!baton))[0];
      return {
        run: query,
        get: async (...args) => (await query(...args)).rows[0],
        all: async (...args) => (await query(...args)).rows,
      };
    },
    batch(commands) {
      return pipeline(commands, !!baton);
    },
  };
  async function transaction(work) {
    if (baton) throw Error("Giao dịch lồng nhau");
    try {
      await pipeline([["BEGIN IMMEDIATE"]], true);
      const value = await work();
      await pipeline([["COMMIT"]]);
      return value;
    } catch (e) {
      if (baton) await pipeline([["ROLLBACK"]]).catch(() => {});
      throw e;
    }
  }
  return { db, transaction };
}

export function tursoStore(
  { TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: token },
  transport = fetch,
) {
  if (!url || !token)
    throw Object.assign(
      Error("Chưa kết nối cơ sở dữ liệu Turso trên Vercel."),
      { status: 503 },
    );
  const { db, transaction } = connect(url, token, transport);
  async function init() {
    const setup = schema
      .split(";")
      .filter((s) => s.trim())
      .map((s) => [s]);
    await db.batch([
      ...setup,
      [
        "CREATE TABLE IF NOT EXISTS login_limits (ip TEXT PRIMARY KEY, attempts INTEGER NOT NULL, until_ms INTEGER NOT NULL)",
      ],
      [
        "CREATE TABLE IF NOT EXISTS backups (id TEXT PRIMARY KEY,created INTEGER,admin TEXT,settings TEXT)",
      ],
      [
        "CREATE TABLE IF NOT EXISTS backup_sales (backup TEXT,id INTEGER,ref TEXT,created INTEGER,details TEXT,PRIMARY KEY(backup,id))",
      ],
      [
        "INSERT OR IGNORE INTO settings(key,value) VALUES ('counterMenu',?)",
        JSON.stringify(menuSeed),
      ],
    ]);
  }
  async function rateLimit(ip, now) {
    const [, result] = await db.batch([
      ["DELETE FROM login_limits WHERE until_ms<=?", now],
      [
        `INSERT INTO login_limits VALUES(?,1,?) ON CONFLICT(ip)
        DO UPDATE SET attempts=attempts+1 RETURNING attempts`,
        ip,
        now + 600000,
      ],
    ]);
    if (result.rows[0].attempts > 18)
      throw Object.assign(
        Error("Quá nhiều lần thử. Hãy thử lại sau vài phút."),
        { status: 429 },
      );
  }
  // Ảnh được định danh bằng SHA-256 và không bị ghi đè khi thay ảnh.
  async function snapshot(defaults) {
    const id = randomUUID();
    return transaction(async () => {
      await db.batch([
        [
          `INSERT INTO backups(id,created,admin,settings)
         SELECT ?,?,json_object('email',email,'name',name,'password',password),
          (SELECT json_group_object(key,value) FROM settings)
         FROM users WHERE role='admin' ORDER BY users.id LIMIT 1`,
          id,
          Date.now(),
        ],
        [
          `UPDATE backups SET settings=json_insert(settings,'$.counterShop',?) WHERE id=?`,
          JSON.stringify(defaults),
          id,
        ],
        [
          "INSERT INTO backup_sales SELECT ?,id,ref,created,details FROM sales",
          id,
        ],
      ]);
      return { backupId: id };
    });
  }
  return {
    cloud: true,
    db,
    transaction,
    init,
    rateLimit,
    snapshot,
    defaults: {
      soBan: 50,
      hoaDon: {
        tenQuan: "Lumi Coffee",
        diaChi: "",
        dienThoai: "",
        tenWifi: "Lumi Coffee",
        matKhauWifi: "",
        loiCamOn: "Xin cám ơn, hẹn gặp lại quý khách!",
        dongThem: "",
      },
    },
  };
}
