import * as config from "./hoa-don.mjs";
const { soBan, hoaDon, gioMoCua = "" } = config;
import { isIPv4 } from "node:net";
if (!Number.isInteger(soBan) || soBan < 1 || soBan > 999)
  throw Error("Số bàn phải từ 1 đến 999");
import { createServer as httpServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { basename, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { menuSeed } from "./menu-seed.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));
const data = resolve(process.env.LUMI_DATA_DIR || resolve(root, "data"));
mkdirSync(data, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(resolve(data, "lumi.sqlite"), { timeout: 5000 });
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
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
const digest = (value) => createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(24).toString("base64url");
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const text = (value, limit) => {
  if (typeof value !== "string" || value.length > limit)
    fail(400, "Nội dung không hợp lệ hoặc quá dài.");
  return value.trim();
};
function gmail(value) {
  const email = text(value, 120).toLowerCase();
  const match =
    /^([a-z0-9]+(?:\.[a-z0-9]+)*)(?:\+[a-z0-9._-]+)?@gmail\.com$/.exec(email);
  if (!match) fail(400, "Nhập địa chỉ Gmail hợp lệ.");
  return match[1].replaceAll(".", "") + "@gmail.com";
}
const lan = false;
const port = Number(process.env.LUMI_PORT || (lan ? 8443 : 3400));
if (!Number.isInteger(port) || port < 1 || port > 65533)
  throw new Error("LUMI_PORT invalid");
const localOrigins = new Set([
  "http://localhost:" + port,
  "http://127.0.0.1:" + port,
]);
const sessionLifetime = 12 * 60 * 60 * 1000;
const cookieName = lan ? "__Host-lumi_session" : "lumi_counter";
const keyOptions = { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };
const derive = promisify(scrypt);
let runningDerivations = 0;
const rate = new Map();
function send(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(value));
}
function cookie(value, age) {
  return (
    cookieName +
    "=" +
    value +
    "; Path=/api/; HttpOnly; SameSite=Strict; Max-Age=" +
    age +
    (lan ? "; Secure" : "")
  );
}
function sessionToken(request) {
  return (
    request.headers.cookie
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(cookieName + "="))
      ?.slice(cookieName.length + 1) || ""
  );
}
function getUser(request) {
  return db
    .prepare(
      `SELECT users.id, email, name, role FROM users JOIN sessions
      ON users.id = sessions.user_id WHERE sessions.hash = ? AND sessions.expires > ?`,
    )
    .get(digest(sessionToken(request)), Date.now());
}
function startSession(response, userId) {
  const value = token();
  db.prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
  db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(
    digest(value),
    userId,
    Date.now() + sessionLifetime,
  );
  response.setHeader("Set-Cookie", cookie(value, sessionLifetime / 1000));
}
function rateLimit(request) {
  const now = Date.now();
  for (const [key, value] of rate) if (value.until <= now) rate.delete(key);
  const ip = request.socket.remoteAddress;
  const current = rate.get(ip) || { count: 0, until: now + 10 * 60 * 1000 };
  if (current.count >= 18)
    fail(429, "Quá nhiều lần thử. Hãy thử lại sau vài phút.");
  current.count += 1;
  rate.set(ip, current);
}
async function passwordHash(password, salt) {
  if (runningDerivations >= 3)
    fail(429, "Máy chủ đang xử lý đăng nhập. Hãy thử lại sau.");
  runningDerivations += 1;
  try {
    return await derive(password, salt, 64, keyOptions);
  } finally {
    runningDerivations -= 1;
  }
}
async function body(request) {
  if (request.headers["content-type"]?.split(";")[0] !== "application/json") {
    fail(415, "Dữ liệu yêu cầu phải là JSON.");
  }
  const limit = 2_150_000;
  let length = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > limit) {
      request.resume();
      fail(413, "Dữ liệu vượt giới hạn cho phép.");
    }
    chunks.push(chunk);
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error();
    return parsed;
  } catch {
    fail(400, "Dữ liệu gửi lên không hợp lệ.");
  }
}

async function authenticate(request, response, action, values) {
  rateLimit(request);
  const email = gmail(values.email);
  const password = values.password;
  if (typeof password !== "string" || !password || password.length > 128)
    fail(400, "Mật khẩu không hợp lệ.");
  if (action === "login") {
    const existing = db
      .prepare("SELECT * FROM users WHERE role='admin' AND email = ?")
      .get(email);
    const [salt, hash] = existing?.password.split(":") || [
      "unregistered-account",
      "00".repeat(64),
    ];
    const actual = await passwordHash(password, salt);
    if (!existing || !timingSafeEqual(actual, Buffer.from(hash, "hex"))) {
      fail(401, "Gmail hoặc mật khẩu chưa đúng.");
    }
    startSession(response, existing.id);
    return { name: existing.name, email, role: existing.role };
  }
}
function readPhoto(value) {
  const match =
    /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(
      text(value, 2_100_000),
    );
  if (!match) fail(400, "Ảnh phải có định dạng PNG, JPEG hoặc WebP.");
  const [, mime, encoded] = match;
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.length > 1_500_000) fail(400, "Ảnh tối đa 1,5 MB.");
  const valid =
    mime === "image/png"
      ? bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
      : mime === "image/jpeg"
        ? bytes.subarray(0, 3).toString("hex") === "ffd8ff"
        : bytes.toString("ascii", 0, 4) === "RIFF" &&
          bytes.toString("ascii", 8, 12) === "WEBP";
  if (!valid) fail(400, "Nội dung ảnh không đúng định dạng.");
  return { mime, bytes };
}
import { makeQR } from "./payment.mjs";
db.exec(`CREATE TABLE IF NOT EXISTS sales(id INTEGER PRIMARY KEY,ref TEXT UNIQUE,created INTEGER,details TEXT);
DELETE FROM sessions; DELETE FROM invites;`);
const admin = () =>
  db
    .prepare("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1")
    .get();
const get = (key, f) =>
  JSON.parse(
    db.prepare("SELECT value FROM settings WHERE key=?").get(key)?.value ||
      "null",
  ) ?? f;
const put = (key, v) =>
  db
    .prepare("INSERT OR REPLACE INTO settings VALUES(?,?)")
    .run(key, JSON.stringify(v));
const menu = () => get("counterMenu", menuSeed),
  bank = () => get("bank", {});
const check = (ok, msg = "Dữ liệu chưa hợp lệ") => {
  if (!ok) fail(400, msg);
};
let display = null;
function tableName(v) {
  const n = String(v ?? "").trim();
  check(
    ["string", "number"].includes(typeof v) &&
      /^\d{1,2}$/.test(n) &&
      +n >= 1 &&
      +n <= soBan,
    "Nhập số thẻ từ 1 đến " + soBan,
  );
  return String(+n);
}
function available(card, except = 0) {
  if (!card) return;
  const used = db
    .prepare(
      `SELECT id FROM sales WHERE id<>? AND json_extract(details,'$.stage')<3
   AND json_extract(details,'$.mode')='Tại quán' AND CAST(json_extract(details,'$.table') AS TEXT) IN (?,?) LIMIT 1`,
    )
    .get(except, String(card), String(card).padStart(2, "0"));
  if (used)
    fail(
      409,
      "Thẻ " +
        card +
        " đang dùng cho đơn #" +
        used.id +
        ". Chọn thẻ khác hoặc xác nhận đã giao khi thu lại thẻ.",
    );
}
function quote(b) {
  const items = menu();
  const find = (id) => items.find((p) => p.id === id && p.active);
  check(Array.isArray(b.lines) && b.lines.length && b.lines.length <= 100);
  const lines = b.lines.map((l) => {
    const p = find(l.id);
    check(
      p &&
        Number.isInteger(l.qty) &&
        l.qty > 0 &&
        l.qty <= 99 &&
        Array.isArray(l.extras),
      "Kiểm tra món và số lượng",
    );
    const opt = p.options.split(",")[l.variant];
    check(typeof opt === "string" && Number.isInteger(l.variant));
    let price = p.price + Number(opt.match(/\+(\d+)$/)?.[1] || 0);
    const names = [p.name, opt.replace(/\s*\+\d+$/, "")];
    check(l.extras.length <= 20 && (!l.extras.length || p.group < 3));
    for (const id of new Set(l.extras)) {
      const t = find(id);
      check(t?.group === 4);
      price += t.price;
      names.push(t.name);
    }
    return {
      name: names.filter(Boolean).join(" · "),
      qty: l.qty,
      price,
      note: text(l.note, 100),
    };
  });
  const total = lines.reduce((a, l) => a + l.qty * l.price, 0);
  check(
    total <= 999999999 &&
      ["Tiền mặt", "Chuyển khoản"].includes(b.method) &&
      ["Tại quán", "Mang đi"].includes(b.mode),
  );
  check(/^LUMI[A-F0-9]{12}$/.test(b.ref));
  const table = b.mode === "Tại quán" ? tableName(b.table) : null;
  return { lines, total, table, mode: b.mode, method: b.method, ref: b.ref };
}
async function api(req, res, path) {
  const post = req.method === "POST";
  if (post) check(localOrigins.has(req.headers.origin));
  const b = post ? await body(req) : {};
  const user = getUser(req);
  const logged = !!user && user.id === admin()?.id;
  if (path === "state")
    return logged
      ? { menu: menu(), bank: bank(), guest: port + 1, soBan, hoaDon }
      : { setup: !admin() };
  if (path === "login" && post) {
    if (!admin()) {
      check(
        b.password?.length >= 10 && b.password.length <= 128,
        "Dùng mật khẩu từ 10 đến 128 ký tự",
      );
      const salt = token(),
        hash = await passwordHash(b.password, salt);
      check(!admin());
      const id = db
        .prepare(
          "INSERT INTO users(email,name,role,password) VALUES(?,'Admin','admin',?)",
        )
        .run(gmail(b.email), salt + ":" + hash.toString("hex")).lastInsertRowid;
      startSession(res, id);
      return {};
    }
    return authenticate(req, res, "login", b);
  }
  if (!logged) fail(401, "Hãy đăng nhập lại");
  if (path === "history")
    return db
      .prepare("SELECT * FROM sales ORDER BY id DESC")
      .all()
      .map((r) => ({
        stage: 3,
        ...JSON.parse(r.details),
        id: r.id,
        created: r.created,
      }));
  check(post);
  if (path === "table") {
    check(Number.isSafeInteger(b.id));
    const name = tableName(b.table);
    available(name, b.id);
    const result = db
      .prepare(
        `UPDATE sales SET details=json_set(details,'$.table',?)
    WHERE id=? AND json_extract(details,'$.mode')='Tại quán'
    AND coalesce(json_extract(details,'$.stage'),3)<3
    AND coalesce(cast(json_extract(details,'$.table') as text),'')=?`,
      )
      .run(name, b.id, String(b.previous ?? ""));
    check(
      result.changes,
      "Đơn đã thay đổi hoặc không thể đổi bàn. Mở lại danh sách để kiểm tra.",
    );
    return {};
  }
  if (path === "stage") {
    check(
      Number.isSafeInteger(b.id) &&
        Number.isInteger(b.from) &&
        b.from >= 0 &&
        b.from <= 3,
    );
    if (b.from === 3 && b.to === 2) {
      const row = db.prepare("SELECT details FROM sales WHERE id=?").get(b.id);
      if (row) available(JSON.parse(row.details).table, b.id);
    }
    const cancel = b.to === 4;
    check(
      cancel ||
        (Number.isInteger(b.to) &&
          b.to >= 0 &&
          b.to <= 3 &&
          Math.abs(b.to - b.from) === 1),
    );
    const reason = cancel ? text(b.reason, 150) : "";
    check(!cancel || reason, "Cần nhập lý do hủy");
    const result = db
      .prepare(
        "UPDATE sales SET details=json_set(details,'$.stage',?,'$.reason',?,'$.updated',?) WHERE id=? AND coalesce(json_extract(details,'$.stage'),3)=?",
      )
      .run(b.to, reason, Date.now(), b.id, b.from);
    check(result.changes, "Đơn đã thay đổi. Mở lại danh sách để kiểm tra.");
    return {};
  }
  if (path === "logout") {
    db.prepare("DELETE FROM sessions").run();
    display = null;
    return {};
  }
  if (path === "bank") {
    check(
      /^\d{6}$/.test(b.bin) &&
        /^\d{4,19}$/.test(b.account) &&
        text(b.owner, 60) &&
        text(b.bank, 50),
      "Kiểm tra BIN 6 số, số tài khoản và tên",
    );
    put("bank", b);
    display = null;
    return {};
  }
  if (path === "edit") {
    const list = menu(),
      old = list.find((p) => p.id === b.id);
    const p = {
      id: old?.id || token(),
      name: text(b.name, 70),
      price: +b.price,
      group: +b.group,
      options: text(b.options, 250)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .join(","),
      active: !!b.active,
      hit: !!b.hit,
      photo: old?.photo || 34,
    };
    check(
      p.name &&
        Number.isInteger(p.price) &&
        p.price > 0 &&
        p.price <= 10000000 &&
        [0, 1, 2, 3, 4].includes(p.group),
    );
    check(
      !p.options ||
        (p.group !== 4 &&
          p.options.split(",").every((s) => /^[^+]+(\+\d{1,7})?$/.test(s))),
      "Kiểm tra tùy chọn. Topping không có biến thể.",
    );
    if (b.image) {
      const { mime, bytes } = readPhoto(b.image);
      p.photo = digest(bytes);
      db.prepare("INSERT OR IGNORE INTO photos VALUES(?,?,?)").run(
        p.photo,
        mime,
        bytes,
      );
    }
    if (old) Object.assign(old, p);
    else list.push(p);
    put("counterMenu", list);
    return list;
  }
  if (path === "clear") {
    display = null;
    return {};
  }
  if (path === "show" || path === "pay") {
    const order = quote(b);
    if (db.prepare("SELECT id FROM sales WHERE ref=?").get(order.ref))
      fail(400, "Đơn đã thu. Xem lịch sử để in lại.");
    available(order.table);
    check(order.total === b.total, "Giá đã đổi, hãy tải lại và nhập lại đơn");
    if (path === "show") {
      if (order.method === "Chuyển khoản") {
        check(bank().bin, "Hãy cài đặt ngân hàng trước");
        order.qr = makeQR(bank(), order.total, order.ref);
        order.bank = bank();
      }
      // Quầy mới chỉ xem trước tại chỗ. Giữ hành vi /show cho ứng dụng cũ.
      display = b.share === false ? null : { ...order, until: Date.now() + 300000 };
      return order;
    }
    check(
      order.method !== "Tiền mặt" ||
        (Number.isSafeInteger(b.cash) && b.cash >= order.total),
      "Chưa đủ tiền",
    );
    order.stage = 0;
    order.cash = b.cash;
    const created = Date.now();
    if (
      Number.isSafeInteger(b.startedAt) &&
      b.startedAt > 0 &&
      b.startedAt <= created
    )
      order.startedAt = b.startedAt;
    const r = db
      .prepare("INSERT OR IGNORE INTO sales(ref,created,details) VALUES(?,?,?)")
      .run(order.ref, created, JSON.stringify(order));
    check(r.changes, "Đơn đã thu. Xem lịch sử để in lại.");
    display = null;
    return { ...order, id: r.lastInsertRowid, created };
  }
  fail(404, "Không tìm thấy");
}
const siteIP = process.env.LUMI_SITE_IP || "127.0.0.1";
function listen(mode, host = "127.0.0.1") {
  const guest = mode === "guest",
    site = mode === "site";
  const n = port + (site ? 2 : guest ? 1 : 0);
  const allowedHosts = (
    host === "127.0.0.1" ? [host, "localhost"] : [host]
  ).map((h) => h + ":" + n);

  const server = httpServer(async (req, res) => {
    try {
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      );
      res.setHeader("Cache-Control", "no-store");
      check(allowedHosts.includes(req.headers.host));
      const path = req.url.split("?")[0].slice(1);
      if (site && req.method !== "GET") fail(405, "Chỉ hỗ trợ xem menu");
      if (site && path === "catalog") {
        const { tenQuan, diaChi, dienThoai } = hoaDon;
        return send(res, 200, {
          shop: { tenQuan, diaChi, dienThoai, gioMoCua },
          menu: menu()
            .filter((p) => p.active)
            .map(({ id, name, price, group, options, photo, hit }) => ({
              id,
              name,
              price,
              group,
              options,
              photo,
              hit,
            })),
        });
      }
      if (
        /^fonts\/(playfair-display|be-vietnam-pro)-(latin|vietnamese)-(400|600|wght)-(normal|italic)\.woff2$/.test(
          path,
        )
      ) {
        if (!existsSync(resolve(root, "public", path)))
          fail(404, "Không tìm thấy");
        res.setHeader("Content-Type", "font/woff2");
        res.setHeader("Cache-Control", "public, max-age=604800");
        return res.end(readFileSync(resolve(root, "public", path)));
      }
      if (guest && path === "display")
        return send(res, 200, {
          menu: menu().filter((p) => p.active),
          order: display?.until > Date.now() ? display : null,
        });
      if (mode === "pos" && path.startsWith("api/"))
        return send(res, 200, await api(req, res, path.slice(4)));
      if (/^assets\/[a-f0-9]{64}$/.test(path)) {
        if (site && !menu().some((p) => p.active && p.photo === path.slice(7)))
          fail(404, "Không tìm thấy");
        const r = db
          .prepare("SELECT * FROM photos WHERE id=?")
          .get(path.slice(7));
        if (r) {
          res.setHeader("Content-Type", r.mime);
          return res.end(r.bytes);
        }
      }
      if (path === "assets/lumi.png") {
        res.setHeader("Content-Type", "image/png");
        res.setHeader("Cache-Control", "private, max-age=3600");
        return res.end(readFileSync(resolve(root, "public", path)));
      }
      const mime = {
        "": "text/html",
        "app.js": "text/javascript",
        "styles.css": "text/css",
      }[path];
      if (typeof mime !== "string" && !/^assets\/\d+\.webp$/.test(path))
        fail(404, "Không tìm thấy");
      res.setHeader(
        "Content-Type",
        mime ? mime + "; charset=utf-8" : "image/webp",
      );
      const file = readFileSync(resolve(root, "public", path || "index.html"));
      res.end(path ? file : file.toString().replace("MODE", mode));
    } catch (e) {
      if (!e.status) console.error(e);
      send(res, e.status || 500, {
        error: e.status ? e.message : "Lỗi máy chủ",
      });
    }
  });
  if (site)
    server.on("error", (err) =>
      console.error("Không mở được trang khách", host, n, err.message),
    );
  server.listen(n, host, () =>
    console.log(
      site ? "Trang chủ" : guest ? "Màn hình khách" : "Thu ngân",
      "http://" + host + ":" + n,
    ),
  );
}
listen("pos");
listen("guest");
listen("site");
if (!isIPv4(siteIP) || siteIP === "0.0.0.0")
  console.error("LUMI_SITE_IP cần là địa chỉ IPv4 cụ thể của máy");
else if (siteIP !== "127.0.0.1") listen("site", siteIP);
