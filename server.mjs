import {
  soBan as defaultTables,
  hoaDon as defaultReceipt,
} from "./hoa-don.mjs";
if (
  !Number.isInteger(defaultTables) ||
  defaultTables < 1 ||
  defaultTables > 999
)
  throw Error("Số bàn phải từ 1 đến 999");
import { createServer as httpServer } from "node:http";
import { openStore } from "./storage.mjs";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { makeQR } from "./payment.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));
const data = resolve(process.env.LUMI_DATA_DIR || resolve(root, "data"));
const { db, get, put, transaction, snapshot, history } = openStore(data);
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
const port = Number(process.env.LUMI_PORT || 3400);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("LUMI_PORT invalid");
const localOrigins = new Set([
  "http://localhost:" + port,
  "http://127.0.0.1:" + port,
]);
const sessionLifetime = 12 * 60 * 60 * 1000;
const cookieName = "lumi_counter";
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
    age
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

function validPassword(password) {
  check(
    typeof password === "string" &&
      password.length >= 10 &&
      password.length <= 128,
    "Dùng mật khẩu từ 10 đến 128 ký tự",
  );
}
async function encodePassword(password) {
  validPassword(password);
  const salt = token();
  const hash = await passwordHash(password, salt);
  return salt + ":" + hash.toString("hex");
}
async function verifyPassword(request, email, password) {
  rateLimit(request);
  if (typeof password !== "string" || !password || password.length > 128)
    fail(400, "Mật khẩu không hợp lệ.");
  const existing = db
    .prepare("SELECT * FROM users WHERE role='admin' ORDER BY id LIMIT 1")
    .get();
  const [salt, hash] = existing?.password.split(":") || [
    "unregistered-account",
    "00".repeat(64),
  ];
  const actual = await passwordHash(password, salt);
  if (
    !existing ||
    !timingSafeEqual(actual, Buffer.from(hash, "hex")) ||
    existing.email !== email
  )
    fail(401, "Gmail hoặc mật khẩu chưa đúng.");
  return existing;
}

async function login(req, res, b) {
  const email = gmail(b.email);
  if (!admin()) {
    rateLimit(req);
    const encoded = await encodePassword(b.password);
    return transaction(() => {
      check(!admin(), "Quầy đã có Admin. Hãy đăng nhập lại.");
      const { lastInsertRowid } = db
        .prepare(
          "INSERT INTO users(email,name,role,password) VALUES(?,'Admin','admin',?)",
        )
        .run(email, encoded);
      startSession(res, lastInsertRowid);
      return {};
    });
  }
  const existing = await verifyPassword(req, email, b.password);
  const current = db
    .prepare("SELECT password FROM users WHERE id=?")
    .get(existing.id);
  check(
    current?.password === existing.password,
    "Mật khẩu đã đổi. Hãy đăng nhập lại.",
  );
  startSession(res, existing.id);
  return { name: existing.name, email, role: existing.role };
}

async function changePassword(req, res, user, b) {
  validPassword(b.password);
  check(b.current !== b.password, "Hãy đặt mật khẩu khác mật khẩu hiện tại.");
  const old = await verifyPassword(req, user.email, b.current);
  const encoded = await encodePassword(b.password);
  return transaction(() => {
    if (getUser(req)?.id !== user.id) fail(401, "Hãy đăng nhập lại");
    const result = db
      .prepare("UPDATE users SET password=? WHERE id=? AND password=?")
      .run(encoded, user.id, old.password);
    check(result.changes, "Mật khẩu đã thay đổi. Vui lòng đăng nhập lại.");
    db.prepare("DELETE FROM sessions WHERE user_id=?").run(user.id);
    startSession(res, user.id);
    return {};
  });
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
const admin = () =>
  db
    .prepare("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1")
    .get();
const menu = () => get("counterMenu"),
  bank = () => get("bank", {});
const check = (ok, msg = "Dữ liệu chưa hợp lệ") => {
  if (!ok) fail(400, msg);
};
const shop = () =>
  get("counterShop", { soBan: defaultTables, hoaDon: defaultReceipt });
const pending = () => get("counterDraft", { version: 0, draft: null });
function tableName(v) {
  const { soBan } = shop();
  const n = String(v ?? "").trim();
  check(
    ["string", "number"].includes(typeof v) &&
      /^\d{1,3}$/.test(n) &&
      n.length <= Math.max(2, String(soBan).length) &&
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
function quote(b, draft = false) {
  const items = menu();
  const find = (id) => items.find((p) => p.id === id && p.active);
  check(Array.isArray(b.lines) && b.lines.length && b.lines.length <= 100);
  const lines = b.lines.map((l) => {
    check(l && typeof l.id === "string", "Món không hợp lệ");
    const p = find(l.id);
    check(
      p &&
        Number.isInteger(l.qty) &&
        l.qty > 0 &&
        l.qty <= 99 &&
        Array.isArray(l.extras),
      "Kiểm tra món và số lượng",
    );
    check(Number.isInteger(l.variant));
    const opt = p.options.split(",")[l.variant];
    check(typeof opt === "string", "Lựa chọn không hợp lệ");
    let price = p.price + Number(opt.match(/\+(\d+)$/)?.[1] || 0);
    const names = [p.name, opt.replace(/\s*\+\d+$/, "")];
    check(l.extras.length <= 20 && (!l.extras.length || p.group < 3));
    check(new Set(l.extras).size === l.extras.length, "Topping bị lặp");
    for (const id of l.extras) {
      const t = find(id);
      check(t?.group === 4);
      price += t.price;
      names.push(t.name);
    }
    return {
      id: p.id,
      variant: l.variant,
      extras: l.extras,
      name: names.filter(Boolean).join(" · "),
      qty: l.qty,
      price,
      note: text(l.note, 100),
    };
  });
  const total = lines.reduce((a, l) => a + l.qty * l.price, 0);
  check(
    total <= 999999999 &&
      (draft || ["Tiền mặt", "Chuyển khoản"].includes(b.method)) &&
      ["Tại quán", "Mang đi"].includes(b.mode),
  );
  check(typeof b.ref === "string" && /^LUMI[A-F0-9]{12}$/.test(b.ref));
  const table =
    b.mode === "Mang đi" || (draft && (b.table == null || b.table === ""))
      ? null
      : tableName(b.table);
  const order = { lines, total, table, mode: b.mode, ref: b.ref };
  if (!draft) order.method = b.method;
  return order;
}
function revenue(day) {
  check(
    typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day),
    "Chọn ngày hợp lệ",
  );
  const start = Date.parse(day + "T00:00:00+07:00");
  check(
    Number.isFinite(start) &&
      new Date(start + 7 * 3600000).toISOString().slice(0, 10) === day,
    "Ngày không hợp lệ",
  );
  const orders = history(start).filter((o) => o.stage !== 4);
  let total = 0,
    cash = 0,
    transfer = 0;
  for (const order of orders) {
    total += order.total;
    if (order.method === "Tiền mặt") cash += order.total;
    if (order.method === "Chuyển khoản") transfer += order.total;
  }
  return { day, total, cash, transfer, count: orders.length, orders };
}

function saveShop(b) {
  const soBan = b.soBan;
  check(
    Number.isInteger(soBan) && soBan >= 1 && soBan <= 999,
    "Số thẻ phải từ 1 đến 999",
  );
  const limits = {
    tenQuan: 80,
    diaChi: 180,
    dienThoai: 30,
    tenWifi: 64,
    matKhauWifi: 128,
    loiCamOn: 180,
    dongThem: 180,
  };
  const hoaDon = {};
  for (const [key, limit] of Object.entries(limits)) {
    const value = b.hoaDon?.[key];
    // Dấu cách đầu hoặc cuối có thể là một phần mật khẩu Wi-Fi.
    const clean = text(value, limit);
    hoaDon[key] = key === "matKhauWifi" ? value : clean;
  }
  check(hoaDon.tenQuan, "Nhập tên quán");
  check(
    !hoaDon.matKhauWifi.trim() || hoaDon.tenWifi,
    "Nhập tên Wi-Fi hoặc để trống mật khẩu",
  );
  const busy = db
    .prepare(
      `SELECT id FROM sales WHERE json_extract(details,'$.stage')<3
    AND CAST(json_extract(details,'$.table') AS INTEGER)>? LIMIT 1`,
    )
    .get(soBan);
  check(
    !busy && !(Number(pending().draft?.table) > soBan),
    "Còn đơn đang dùng thẻ lớn hơn giới hạn mới",
  );
  const settings = { soBan, hoaDon };
  put("counterShop", settings);
  return settings;
}

function assertVersion(version, current) {
  if (version !== current.version)
    fail(
      409,
      "Đơn đã thay đổi ở cửa sổ khác. Tải lại quầy để lấy bản mới nhất.",
    );
}

function saveDraft({ version, draft }) {
  const current = pending();
  assertVersion(version, current);
  let next = null;
  if (draft !== null) {
    check(draft && typeof draft === "object");
    next = quote(draft, true);
    check(next.total === draft.total, "Giá đã thay đổi. Hãy kiểm tra lại đơn.");
    check(
      !db.prepare("SELECT 1 FROM sales WHERE ref=?").get(next.ref),
      "Đơn đã thu. Xem lịch sử để in lại.",
    );
    if (current.draft && next.ref !== current.draft.ref)
      fail(409, "Đang có đơn nháp khác. Tải lại quầy để kiểm tra.");
    next.startedAt = current.draft?.startedAt || Date.now();
  }
  const value = { version: version + 1, draft: next };
  put("counterDraft", value);
  return { version: value.version };
}

// Ghi hóa đơn và xóa đúng bản nháp trong cùng giao dịch SQLite.
// Các máy khách cũ vẫn có thể thanh toán trực tiếp nếu quầy không có nháp.
function checkout(b, pay) {
  const order = quote(b);
  if (db.prepare("SELECT 1 FROM sales WHERE ref=?").get(order.ref))
    fail(400, "Đơn đã thu. Xem lịch sử để in lại.");
  const current = pending();
  const { draft } = current;
  if (draft || b.version !== undefined) assertVersion(b.version, current);
  if (
    draft &&
    (draft.ref !== order.ref ||
      draft.mode !== order.mode ||
      draft.table !== order.table ||
      JSON.stringify(draft.lines) !== JSON.stringify(order.lines))
  )
    fail(409, "Nội dung không khớp với đơn đã lưu. Hãy tải lại quầy.");
  available(order.table);
  check(order.total === b.total, "Giá đã đổi, hãy tải lại và nhập lại đơn");
  if (order.method === "Chuyển khoản") {
    const config = bank();
    check(config.bin, "Hãy cài đặt ngân hàng trước");
    if (!pay) {
      order.qr = makeQR(config, order.total, order.ref);
      order.bank = config;
    }
  }
  if (!pay) return order;
  check(
    order.method !== "Tiền mặt" ||
      (Number.isSafeInteger(b.cash) && b.cash >= order.total),
    "Chưa đủ tiền",
  );
  order.stage = 0;
  order.cash = order.method === "Tiền mặt" ? b.cash : null;
  const created = Date.now();
  const startedAt = draft?.startedAt ?? b.startedAt;
  if (Number.isSafeInteger(startedAt) && startedAt > 0 && startedAt <= created)
    order.startedAt = startedAt;
  const result = db
    .prepare("INSERT INTO sales(ref,created,details) VALUES(?,?,?)")
    .run(order.ref, created, JSON.stringify(order));
  const version = current.version + 1;
  put("counterDraft", { version, draft: null });
  return { ...order, id: result.lastInsertRowid, created, version };
}

async function api(req, res, path) {
  if (!["GET", "POST"].includes(req.method))
    fail(405, "Phương thức không được hỗ trợ");
  const post = req.method === "POST";
  if (post) check(localOrigins.has(req.headers.origin));
  const b = post ? await body(req) : {};
  const user = getUser(req);
  const logged = !!user && user.id === admin()?.id;
  if (path === "state")
    return logged
      ? { menu: menu(), bank: bank(), ...shop(), ...pending() }
      : { setup: !admin() };
  if (path === "login" && post) return login(req, res, b);
  if (!logged) fail(401, "Hãy đăng nhập lại");
  if (path === "history") return history();
  if (path === "revenue")
    return revenue(
      new URL(req.url, "http://localhost").searchParams.get("day"),
    );
  if (path === "draft" && !post) return pending();
  check(post);
  if (path === "backup") return snapshot(shop());
  if (path === "password") return changePassword(req, res, user, b);
  if (path === "draft") return transaction(() => saveDraft(b));
  if (path === "shop") return transaction(() => saveShop(b));
  if (path === "show") return checkout(b, false);
  if (path === "pay") return transaction(() => checkout(b, true));
  if (path === "edit") return transaction(() => editProduct(b));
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
      const card = row && JSON.parse(row.details).table;
      if (card) available(tableName(card), b.id);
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
    db.prepare("DELETE FROM sessions WHERE hash=?").run(
      digest(sessionToken(req)),
    );
    res.setHeader("Set-Cookie", cookie("", 0));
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
    put("bank", {
      bank: b.bank.trim(),
      owner: b.owner.trim(),
      bin: String(b.bin),
      account: String(b.account),
    });
    return {};
  }
  fail(404, "Không tìm thấy");
}
function editProduct(b) {
  const list = menu(),
    old = list.find((p) => p.id === b.id);
  if (b.id && !old) fail(404, "Món không tồn tại");
  if (
    old &&
    pending().draft?.lines.some(
      (l) => l.id === old.id || l.extras.includes(old.id),
    )
  )
    fail(
      409,
      "Món đang có trong đơn nháp. Hãy hoàn tất đơn trước khi chỉnh sửa.",
    );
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
function listen() {
  const host = "127.0.0.1";
  const allowedHosts = [host + ":" + port, "localhost:" + port];
  const server = httpServer(async (req, res) => {
    try {
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      );
      res.setHeader("Cache-Control", "no-store");
      check(allowedHosts.includes(req.headers.host));
      const path = req.url.split("?")[0].slice(1);
      if (
        /^fonts\/be-vietnam-pro-(latin|vietnamese)-(400|600)-normal\.woff2$/.test(
          path,
        )
      ) {
        if (!existsSync(resolve(root, "public", path)))
          fail(404, "Không tìm thấy");
        res.setHeader("Content-Type", "font/woff2");
        res.setHeader("Cache-Control", "public, max-age=604800");
        return res.end(readFileSync(resolve(root, "public", path)));
      }
      if (path.startsWith("api/"))
        return send(res, 200, await api(req, res, path.slice(4)));
      if (/^assets\/[a-f0-9]{64}$/.test(path)) {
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
      res.end(readFileSync(resolve(root, "public", path || "index.html")));
    } catch (e) {
      if (!e.status) console.error(e);
      send(res, e.status || 500, {
        error: e.status ? e.message : "Lỗi máy chủ",
      });
    }
  });
  server.listen(port, host, () =>
    console.log("Thu ngân", "http://" + host + ":" + port),
  );
}
listen();
