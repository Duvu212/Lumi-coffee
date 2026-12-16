import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { makeQR } from "./payment.mjs";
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
const sessionLifetime = 12 * 60 * 60 * 1000;
const cookieName = "lumi_counter";
const keyOptions = { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };
const derive = promisify(scrypt);
let runningDerivations = 0;
const rate = new Map();
function sessionToken(request) {
  return (
    request.headers.cookie
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(cookieName + "="))
      ?.slice(cookieName.length + 1) || ""
  );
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
const check = (ok, msg = "Dữ liệu chưa hợp lệ") => {
  if (!ok) fail(400, msg);
};

// Khóa do chủ quán cấu hình luôn ưu tiên. Lời mời chỉ chứa bản băm của
// mã ngẫu nhiên 192 bit và chỉ có hiệu lực trên đúng tên miền Production.
function setupDigest(req) {
  const {
    LUMI_SETUP_KEY: key,
    LUMI_SETUP_HOST: host,
    LUMI_SETUP_SHA256: hash,
    LUMI_SETUP_EXPIRES: expires,
    VERCEL_ENV,
  } = process.env;
  if (key !== undefined)
    return key.length >= 20 && key.length <= 256 ? digest(key) : null;
  if (
    VERCEL_ENV !== "production" ||
    !host ||
    req.headers.host !== host ||
    !(Date.parse(expires) > Date.now()) ||
    !/^[a-f0-9]{64}$/.test(hash || "")
  )
    return null;
  return hash;
}

export async function runCounter(req, res, path, b, store) {
  const { db, transaction, snapshot, cloud } = store;
  const post = req.method === "POST";
  const cookie = (value, age) =>
    cookieName +
    "=" +
    value +
    "; Path=/api/; HttpOnly; SameSite=Strict; Max-Age=" +
    age +
    (cloud ? "; Secure" : "");

  // Đọc các cài đặt cùng một lúc, sau BEGIN nếu yêu cầu thay đổi đơn.
  let prefs;
  async function readSettings() {
    prefs = new Map(
      (
        await db
          .prepare(
            "SELECT key,value FROM settings WHERE key IN ('counterMenu','bank','counterShop','counterDraft')",
          )
          .all()
      ).map((r) => [r.key, JSON.parse(r.value)]),
    );
  }
  const get = (key, f) => prefs.get(key) ?? f;
  const put = (key, v) =>
    db
      .prepare("INSERT OR REPLACE INTO settings VALUES(?,?)")
      .run(key, JSON.stringify(v));
  const menu = () => get("counterMenu"),
    bank = () => get("bank", {});
  async function history(start) {
    const list =
      start === undefined
        ? await db.prepare("SELECT * FROM sales ORDER BY id DESC").all()
        : await db
            .prepare(
              "SELECT * FROM sales WHERE created>=? AND created<? ORDER BY id DESC",
            )
            .all(start, start + 86400000);
    return list.map((r) => ({
      stage: 3,
      ...JSON.parse(r.details),
      id: r.id,
      created: r.created,
    }));
  }
  function getUser(request) {
    if (!sessionToken(request)) return;
    return db
      .prepare(
        `SELECT users.id, email, name, role FROM users JOIN sessions
      ON users.id = sessions.user_id WHERE sessions.hash = ? AND sessions.expires > ?
      AND users.id=(SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1)`,
      )
      .get(digest(sessionToken(request)), Date.now());
  }
  async function startSession(response, userId) {
    const value = token();
    await db.prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
    await db
      .prepare("INSERT INTO sessions VALUES (?, ?, ?)")
      .run(digest(value), userId, Date.now() + sessionLifetime);
    response.setHeader("Set-Cookie", cookie(value, sessionLifetime / 1000));
  }
  async function rateLimit(request) {
    const now = Date.now();
    for (const [key, value] of rate) if (value.until <= now) rate.delete(key);
    if (cloud)
      return store.rateLimit(
        digest(
          request.headers["x-forwarded-for"]?.split(",")[0].trim() ||
            "anonymous",
        ),
        now,
      );
    const ip = request.socket.remoteAddress;
    const current = rate.get(ip) || { count: 0, until: now + 10 * 60 * 1000 };
    if (current.count >= 18)
      fail(429, "Quá nhiều lần thử. Hãy thử lại sau vài phút.");
    current.count += 1;
    rate.set(ip, current);
  }
  async function verifyPassword(request, email, password) {
    await rateLimit(request);
    if (typeof password !== "string" || !password || password.length > 128)
      fail(400, "Mật khẩu không hợp lệ.");
    const existing = await db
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
    if (!(await admin())) {
      await rateLimit(req);
      if (cloud) {
        const expected = setupDigest(req);
        if (
          !expected ||
          typeof b.setupKey !== "string" ||
          b.setupKey.length < 20 ||
          b.setupKey.length > 256 ||
          !timingSafeEqual(
            Buffer.from(expected, "hex"),
            Buffer.from(digest(b.setupKey), "hex"),
          )
        )
          fail(403, "Mã kích hoạt không đúng hoặc đã hết hạn.");
      }
      const encoded = await encodePassword(b.password);
      return transaction(async () => {
        check(!(await admin()), "Quầy đã có Admin. Hãy đăng nhập lại.");
        const { lastInsertRowid } = await db
          .prepare(
            "INSERT INTO users(email,name,role,password) VALUES(?,'Admin','admin',?)",
          )
          .run(email, encoded);
        await startSession(res, lastInsertRowid);
        return {};
      });
    }
    if (cloud && b.setupKey !== undefined)
      fail(409, "Quầy đã có tài khoản. Tải lại trang để đăng nhập.");
    const existing = await verifyPassword(req, email, b.password);
    return transaction(async () => {
      const current = await db
        .prepare("SELECT password FROM users WHERE id=?")
        .get(existing.id);
      check(
        current?.password === existing.password,
        "Mật khẩu đã đổi. Hãy đăng nhập lại.",
      );
      await startSession(res, existing.id);
      return { name: existing.name, email, role: existing.role };
    });
  }

  async function changePassword(req, res, user, b) {
    validPassword(b.password);
    check(b.current !== b.password, "Hãy đặt mật khẩu khác mật khẩu hiện tại.");
    const old = await verifyPassword(req, user.email, b.current);
    const encoded = await encodePassword(b.password);
    return transaction(async () => {
      if ((await getUser(req))?.id !== user.id) fail(401, "Hãy đăng nhập lại");
      const result = await db
        .prepare("UPDATE users SET password=? WHERE id=? AND password=?")
        .run(encoded, user.id, old.password);
      check(result.changes, "Mật khẩu đã thay đổi. Vui lòng đăng nhập lại.");
      await db.prepare("DELETE FROM sessions WHERE user_id=?").run(user.id);
      await startSession(res, user.id);
      return {};
    });
  }

  const admin = () =>
    db
      .prepare("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1")
      .get();
  const shop = () => get("counterShop", store.defaults);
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
  async function available(card, except = 0) {
    if (!card) return;
    const used = await db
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
  async function revenue(day) {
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
    const orders = (await history(start)).filter((o) => o.stage !== 4);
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

  async function saveShop(b) {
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
    const busy = await db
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
    await put("counterShop", settings);
    return settings;
  }

  function assertVersion(version, current) {
    if (version !== current.version)
      fail(
        409,
        "Đơn đã thay đổi ở cửa sổ khác. Tải lại quầy để lấy bản mới nhất.",
      );
  }

  async function saveDraft({ version, draft }) {
    const current = pending();
    assertVersion(version, current);
    let next = null;
    if (draft !== null) {
      check(draft && typeof draft === "object");
      next = quote(draft, true);
      check(
        next.total === draft.total,
        "Giá đã thay đổi. Hãy kiểm tra lại đơn.",
      );
      check(
        !(await db.prepare("SELECT 1 FROM sales WHERE ref=?").get(next.ref)),
        "Đơn đã thu. Xem lịch sử để in lại.",
      );
      if (current.draft && next.ref !== current.draft.ref)
        fail(409, "Đang có đơn nháp khác. Tải lại quầy để kiểm tra.");
      next.startedAt = current.draft?.startedAt || Date.now();
    }
    const value = { version: version + 1, draft: next };
    await put("counterDraft", value);
    return { version: value.version };
  }

  // Ghi hóa đơn và xóa đúng bản nháp trong cùng giao dịch SQLite.
  // Các máy khách cũ vẫn có thể thanh toán trực tiếp nếu quầy không có nháp.
  async function checkout(b, pay) {
    const order = quote(b);
    if (await db.prepare("SELECT 1 FROM sales WHERE ref=?").get(order.ref))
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
    await available(order.table);
    check(order.total === b.total, "Giá đã đổi, hãy tải lại và nhập lại đơn");
    if (order.method === "Chuyển khoản") {
      const config = bank();
      check(config.bin || config.qrPhoto, "Hãy cài đặt ngân hàng trước");
      if (!pay) {
        if (!config.qrPhoto) order.qr = makeQR(config, order.total, order.ref);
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
    if (
      Number.isSafeInteger(startedAt) &&
      startedAt > 0 &&
      startedAt <= created
    )
      order.startedAt = startedAt;
    const result = await db
      .prepare("INSERT INTO sales(ref,created,details) VALUES(?,?,?)")
      .run(order.ref, created, JSON.stringify(order));
    const version = current.version + 1;
    await put("counterDraft", { version, draft: null });
    return { ...order, id: result.lastInsertRowid, created, version };
  }

  const user = await getUser(req);
  if (path === "state") {
    if (!user) {
      const setup = !(await admin());
      if (setup && cloud && !setupDigest(req))
        fail(
          503,
          "Mã kích hoạt chưa được cấp hoặc đã hết hạn. Chủ quán cần đặt LUMI_SETUP_KEY trên Vercel rồi triển khai lại.",
        );
      return cloud ? { setup, cloud: true } : { setup };
    }
    await readSettings();
    return {
      menu: menu(),
      bank: bank(),
      ...shop(),
      ...pending(),
      ...(cloud ? { cloud: true } : {}),
    };
  }
  if (path === "login" && post) return login(req, res, b);
  if (!user) fail(401, "Hãy đăng nhập lại");
  if (path === "history") return history();
  if (path === "revenue")
    return revenue(
      new URL(req.url, "http://localhost").searchParams.get("day"),
    );
  if (path === "photo" && !post) {
    const id = new URL(req.url, "http://localhost").searchParams.get("id");
    check(/^(?:qr-)?[a-f0-9]{64}$/.test(id));
    if (id.startsWith("qr-")) {
      await readSettings();
      if (id !== bank().qrPhoto) fail(404, "Ảnh QR đã thay đổi.");
    }
    const photo = await db
      .prepare("SELECT mime,bytes FROM photos WHERE id=?")
      .get(id);
    if (!photo) fail(404, "Không tìm thấy ảnh");
    res.setHeader("Content-Type", photo.mime);
    res.end(photo.bytes);
    return;
  }
  if (path === "password" && post) return changePassword(req, res, user, b);
  if (path === "logout" && post) {
    await db
      .prepare("DELETE FROM sessions WHERE hash=?")
      .run(digest(sessionToken(req)));
    res.setHeader("Set-Cookie", cookie("", 0));
    return {};
  }
  if (path === "backup" && post) {
    await readSettings();
    return snapshot(shop());
  }
  if (path === "draft" && !post) {
    await readSettings();
    return pending();
  }
  check(post);
  if (path === "show") {
    await readSettings();
    return checkout(b, false);
  }
  return transaction(async () => {
    await readSettings();
    if (path === "draft") return saveDraft(b);
    if (path === "shop") return saveShop(b);
    if (path === "pay") return checkout(b, true);
    if (path === "edit") return editProduct(b);
    if (path === "table") {
      check(Number.isSafeInteger(b.id));
      const name = tableName(b.table);
      await available(name, b.id);
      const result = await db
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
        const row = await db
          .prepare("SELECT details FROM sales WHERE id=?")
          .get(b.id);
        const card = row && JSON.parse(row.details).table;
        if (card) await available(tableName(card), b.id);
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
      const result = await db
        .prepare(
          "UPDATE sales SET details=json_set(details,'$.stage',?,'$.reason',?,'$.updated',?) WHERE id=? AND coalesce(json_extract(details,'$.stage'),3)=?",
        )
        .run(b.to, reason, Date.now(), b.id, b.from);
      check(result.changes, "Đơn đã thay đổi. Mở lại danh sách để kiểm tra.");
      return {};
    }
    if (path === "bank") return saveBank(b);
    fail(404, "Không tìm thấy");
  });
  async function saveBank(b) {
    const old = bank();
    const fields = ["bank", "owner", "account", "bin", "qrPhoto"];
    if (b.previousBank && fields.some((k) => b.previousBank[k] !== old[k]))
      fail(
        409,
        "Tài khoản nhận tiền đã được sửa trên máy khác. Tải lại trang trước khi lưu.",
      );
    check(
      ["string", "number"].includes(typeof b.account) &&
        (b.bin == null || ["string", "number"].includes(typeof b.bin)),
      "Kiểm tra số tài khoản và BIN ngân hàng.",
    );
    const next = {
      bank: text(b.bank, 50),
      owner: text(b.owner, 60),
      account: String(b.account ?? "").trim(),
      bin: String(b.bin ?? "").trim(),
    };
    check(
      next.bank && next.owner && /^\d{4,19}$/.test(next.account),
      "Kiểm tra ngân hàng, chủ tài khoản và số tài khoản (4–19 chữ số).",
    );
    // Không nhận ID ảnh do trình duyệt chỉ định. null là yêu cầu gỡ ảnh.
    if (b.qrImage === undefined && old.qrPhoto) {
      check(
        ["bank", "account", "owner"].every((k) => next[k] === old[k]),
        "Khi đổi tài khoản nhận tiền, hãy tải ảnh QR mới hoặc gỡ ảnh cũ.",
      );
      next.qrPhoto = old.qrPhoto;
    } else if (b.qrImage != null) {
      const { mime, bytes } = readPhoto(b.qrImage);
      // Tách ảnh QR khỏi đường dẫn ảnh thực đơn /assets/<hash> trên máy quầy.
      next.qrPhoto = "qr-" + digest(bytes);
      await db
        .prepare("INSERT OR IGNORE INTO photos VALUES(?,?,?)")
        .run(next.qrPhoto, mime, bytes);
    }
    check(
      (!next.bin && next.qrPhoto) || /^\d{6}$/.test(next.bin),
      "Nhập BIN ngân hàng gồm 6 chữ số để tự tạo QR hoặc tải ảnh QR.",
    );
    await put("bank", next);
    return next;
  }
  async function editProduct(b) {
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
      await db
        .prepare("INSERT OR IGNORE INTO photos VALUES(?,?,?)")
        .run(p.photo, mime, bytes);
    }
    if (old) Object.assign(old, p);
    else list.push(p);
    await put("counterMenu", list);
    return list;
  }
}
