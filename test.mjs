import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, mkdirSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
test("Chỉ mở quầy thu ngân, kiểm tra thực đơn, thanh toán và doanh thu", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lumi-test-"));
  const proc = spawn(process.execPath, ["server.mjs"], {
    env: { ...process.env, LUMI_PORT: "37241", LUMI_DATA_DIR: dir },
  });
  try {
    const [startup] = await once(proc.stdout, "data");
    const origin = "http://127.0.0.1:37241";
    assert.equal(startup.toString().trim(), "Thu ngân " + origin);
    for (const port of [37242, 37243]) {
      await assert.rejects(
        fetch("http://127.0.0.1:" + port),
        (error) => error.cause?.code === "ECONNREFUSED",
      );
    }
    const pos = await fetch(origin);
    assert.match(await pos.text(), /body class="pos"/);
    assert.equal(
      pos.headers.get("content-security-policy"),
      "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    );
    assert.equal((await fetch(origin + "/api/demo")).status, 401);
    for (const path of ["/display", "/catalog", "/catalog.json"]) {
      assert.equal((await fetch(origin + path)).status, 404);
    }
    for (const subset of ["latin", "vietnamese"]) {
      for (const weight of [400, 600]) {
        const font = await fetch(
          `${origin}/fonts/be-vietnam-pro-${subset}-${weight}-normal.woff2`,
        );
        assert.equal(font.status, 200);
        assert.equal(font.headers.get("content-type"), "font/woff2");
        const bytes = Buffer.from(await font.arrayBuffer());
        assert.equal(bytes.toString("ascii", 0, 4), "wOF2");
      }
    }
    let cookie = "";
    const call = (path, b) =>
      fetch(origin + "/api/" + path, {
        method: b ? "POST" : "GET",
        headers: { origin, cookie, "content-type": "application/json" },
        body: JSON.stringify(b),
      });
    assert.equal((await call("history")).status, 401);
    const res = await call("login", {
      email: "lumi.test@gmail.com",
      password: "LocalTestOnly123",
    });
    cookie = res.headers.get("set-cookie").split(";")[0];
    const readState = async () => (await call("state")).json();
    const state = await readState();
    assert.equal(state.menu.length, 33);
    assert.ok(!("guest" in state));
    const order = {
      startedAt: Date.now() - 120000,
      lines: [{ id: "4", variant: 0, qty: 2, extras: ["30"], note: "" }],
      mode: "Tại quán",
      table: 5,
      method: "Tiền mặt",
      total: 76000,
      cash: 100000,
      ref: "LUMI123456789ABC",
    };
    assert.equal((await call("pay", { ...order, total: 100 })).status, 400);
    assert.equal((await call("pay", { ...order, cash: 75000 })).status, 400);
    assert.equal(
      (await call("show", { ...order, ref: "LUMI123456789ABA" })).status,
      200,
    );
    for (const table of [0, 51, "A1", "-1", "1.5", ""])
      assert.equal((await call("show", { ...order, table })).status, 400);
    for (const table of ["01", 50])
      assert.equal((await call("show", { ...order, table })).status, 200);
    const preview = await call("show", order);
    assert.equal((await preview.json()).total, 76000);
    const bank = {
      bank: "Demo",
      owner: "TEST",
      account: "001122",
      bin: "970403",
    };
    assert.equal((await call("bank", bank)).status, 200);
    const transfer = await call("show", {
      ...order,
      method: "Chuyển khoản",
    });
    assert.ok((await transfer.json()).qr.length > 0);
    assert.equal((await (await call("history")).json()).length, 0);
    assert.equal((await call("pay", order)).status, 200);
    assert.equal(
      (await call("show", { ...order, ref: "LUMI123456789ABA", table: "05" }))
        .status,
      409,
    );
    assert.equal(
      (await call("table", { id: 1, previous: 5, table: 51 })).status,
      400,
    );
    assert.equal((await call("pay", order)).status, 400);
    assert.equal((await (await call("history")).json()).length, 1);
    const [saved] = await (await call("history")).json();
    assert.equal(saved.startedAt, order.startedAt);
    assert.equal(saved.total, 76000);
    assert.equal(saved.cash, 100000);
    assert.equal(
      (await call("pay", { ...order, ref: "LUMI123456789ABD", table: 0 }))
        .status,
      400,
    );
    for (let from = 0; from < 4; from++) {
      assert.equal(
        (await call("stage", { id: 1, from, to: from + 1, reason: "Test" }))
          .status,
        200,
      );
    }
    assert.equal((await call("stage", { id: 1, from: 0, to: 1 })).status, 400);
    assert.equal(
      (await call("show", { ...order, ref: "LUMI123456789ABA" })).status,
      200,
    );
    const first = state.menu[0];
    assert.equal((await call("edit", { ...first, active: false })).status, 200);
    const edited = (await readState()).menu.find((p) => p.id === first.id);
    assert.equal(edited.active, false);
    await call("logout", {});
    assert.equal((await call("history")).status, 401);
  } finally {
    if (proc.exitCode === null) {
      proc.kill();
      await once(proc, "exit");
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

import { readFileSync } from "node:fs";
test("Quầy không có nút hay cửa sổ chia sẻ và dùng đúng chữ tiếng Việt", () => {
  const js = readFileSync("public/app.js", "utf8");
  assert.doesNotMatch(js, /Màn hình khách|LumiGuest|openCafe|btn\("display"/);
  assert.match(js, /Đăng nhập tại quầy/);
  assert.match(js, /Đơn tại quầy/);
});
test("Luôn mở form đăng nhập, không mở quầy công khai qua tham số URL", () => {
  const js = readFileSync("public/app.js", "utf8");
  assert.match(js, /className = "login opened"/);
  assert.match(js, /await api\("state"\)/);
  assert.doesNotMatch(
    js,
    /Dùng thử|Khôi phục mẫu|trialRequest|api\/demo|location\.search|indexedDB/i,
  );
});
test("HTML và JS không chứa CSS, script hoặc trình xử lý nội tuyến", () => {
  const html = readFileSync("public/index.html", "utf8");
  const js = readFileSync("public/app.js", "utf8");
  assert.match(html, /<script src="\/app.js"><\/script>/);
  assert.doesNotMatch(
    html.replace('<script src="/app.js"></script>', "") + js,
    /<(?:script|style)\b|\sstyle\s*=|\son(?:click|load|error|submit)\s*=/i,
  );
});
test("Đủ bộ ảnh WebP và logo PNG", () => {
  for (let id = 1; id <= 34; id++) {
    const bytes = readFileSync("public/assets/" + id + ".webp");
    assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
    assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
  }
  assert.equal(
    readFileSync("public/assets/lumi.png").subarray(0, 8).toString("hex"),
    "89504e470d0a1a0a",
  );
});

// Mỗi ca chạy trong thư mục độc lập, kể cả khi máy thu ngân đang có dữ liệu.
async function counter(t) {
  const dir = mkdtempSync(join(tmpdir(), "lumi-data-test-"));
  const port = "37244",
    origin = "http://127.0.0.1:" + port;
  const credentials = {
    email: "test.lumi@gmail.com",
    password: "Temporary123!",
  };
  let cookie = "",
    child;
  async function start(folder = dir) {
    child = spawn(process.execPath, ["server.mjs"], {
      env: { ...process.env, LUMI_PORT: port, LUMI_DATA_DIR: folder },
      stdio: ["ignore", "pipe", "inherit"],
    });
    const [out] = await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit"),
    ]);
    assert.equal(String(out).trim(), "Thu ngân " + origin);
  }
  async function stop() {
    if (child && child.exitCode === null && child.signalCode === null) {
      const done = once(child, "exit");
      child.kill();
      await done;
    }
  }
  t.after(async () => {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  async function call(path, b, status = 200, session = cookie) {
    const r = await fetch(origin + "/api/" + path, {
      method: b ? "POST" : "GET",
      headers: { cookie: session, origin, "content-type": "application/json" },
      body: JSON.stringify(b),
    });
    const value = await r.json();
    assert.equal(r.status, status, path + " " + (value.error || ""));
    if (r.headers.has("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    return value;
  }
  await start();
  return { dir, origin, start, stop, call, credentials, cookie: () => cookie };
}

const saleInput = {
  mode: "Tại quán",
  table: "05",
  ref: "LUMI000000000001",
  total: 76000,
  lines: [{ id: "4", variant: 0, extras: ["30"], note: "Ít đá", qty: 2 }],
};

test("QR riêng dùng đúng tài khoản, cần đăng nhập và có thể chuyển về VietQR tự động", async (t) => {
  const { call, origin, credentials, cookie, stop, start } = await counter(t);
  const account = { bank: "Lumi Test", owner: "LUMI", account: "001234567" };
  const payment = { ...saleInput, method: "Chuyển khoản" };
  const file = readFileSync("public/assets/lumi.png");
  const qrImage = "data:image/png;base64," + file.toString("base64");
  await call("bank", { ...account, qrImage }, 401);
  await call("login", credentials);
  await call("bank", account, 400);
  await call(
    "bank",
    { ...account, qrImage: "data:image/svg+xml;base64,AAAA" },
    400,
  );
  await call(
    "bank",
    { ...account, qrImage: "data:image/png;base64,YWJj" },
    400,
  );
  await call(
    "bank",
    {
      ...account,
      qrImage:
        "data:image/png;base64," +
        Buffer.concat([file.subarray(0, 8), Buffer.alloc(1_500_000)]).toString(
          "base64",
        ),
    },
    400,
  );
  const saved = await call("bank", { ...account, qrImage });
  assert.match(saved.qrPhoto, /^qr-[a-f0-9]{64}$/);
  assert.equal(saved.bin, "");
  await stop();
  await start();
  assert.deepEqual((await call("state")).bank, saved);
  const path = "photo?id=" + saved.qrPhoto;
  await call(path, undefined, 401, "");
  assert.equal((await fetch(origin + "/assets/" + saved.qrPhoto)).status, 404);
  const image = await fetch(origin + "/api/" + path, {
    headers: { cookie: cookie() },
  });
  assert.equal(image.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), file);
  await call("bank", { ...account, previousBank: {}, qrImage: null }, 409);
  await call("bank", { ...account, account: "009876543" }, 400);
  await call("bank", { ...account, qrImage: null }, 400);
  assert.deepEqual(await call("bank", account), saved);
  const preview = await call("show", payment);
  assert.deepEqual(preview.bank, saved);
  assert.equal(preview.qr, undefined);
  assert.equal(preview.total, saleInput.total);
  const sale = await call("pay", payment);
  assert.equal(sale.bank, undefined);
  assert.equal(sale.qr, undefined);
  assert.equal(sale.total, saleInput.total);
  const auto = await call("bank", { ...account, bin: "970422", qrImage: null });
  assert.equal(auto.qrPhoto, undefined);
  await call(path, undefined, 404);
  const next = await call("show", {
    ...payment,
    ref: "LUMI000000000002",
    table: "06",
  });
  assert.ok(next.qr.length > 0);
});

test("Nháp lưu qua khởi động lại, chống ghi đè và chỉ thu một lần", async (t) => {
  const { call, stop, start, credentials } = await counter(t);
  await call("draft", undefined, 401);
  await call("draft", { draft: null, version: 0 }, 401);
  await call("login", credentials);
  const { version, menu } = await call("state");
  assert.equal(version, 0);
  const save = (draft, version, status) =>
    call("draft", { version, draft }, status);
  for (const change of [
    { lines: [null] },
    { lines: [] },
    { total: 1 },
    { table: 51 },
    { ref: "bad" },
  ]) {
    await save({ ...saleInput, ...change }, 0, 400);
  }
  assert.deepEqual(await save({ ...saleInput, table: null }, 0), {
    version: 1,
  });
  const first = await call("draft");
  assert.ok(first.draft.startedAt > 0);
  await save(saleInput, 1);
  await save(null, 1, 409);
  await call("edit", { ...menu[3], active: false }, 409);
  await call("edit", { ...menu[29], price: 1 }, 409);
  assert.deepEqual(await call("history"), []);
  await stop();
  await start();
  const state = await call("state");
  assert.equal(state.version, 2);
  assert.equal(state.draft.table, "5");
  assert.equal(state.draft.startedAt, first.draft.startedAt);
  assert.deepEqual(state.draft.lines, [
    {
      ...saleInput.lines[0],
      name: "Cà phê muối · Trân châu trắng",
      price: 38000,
    },
  ]);
  const pay = { ...saleInput, version: 2, method: "Tiền mặt", cash: 100000 };
  await call("pay", { ...pay, version: 1 }, 409);
  await call("pay", { ...pay, table: 9 }, 409);
  await call("pay", { ...pay, cash: 1000 }, 400);
  await call("show", pay);
  assert.deepEqual((await call("draft")).draft, state.draft);
  const paid = await call("pay", pay);
  assert.equal(paid.startedAt, first.draft.startedAt);
  assert.equal(paid.version, 3);
  assert.deepEqual(await call("draft"), { draft: null, version: 3 });
  await call("pay", pay, 400);
  await save(saleInput, 2, 409);
  await save(saleInput, 3, 400);
  const takeout = { ...saleInput, mode: "Mang đi", ref: "LUMI000000000002" };
  await save(takeout, 3);
  assert.equal((await call("draft")).draft.table, null);
  await save(null, 4);
  await stop();
  await start();
  assert.equal((await call("state")).draft, null);
  assert.equal((await call("history")).length, 1);
});

test("Sao lưu và mở lại quầy từ bản sao SQLite độc lập", async (t) => {
  const { dir, origin, start, stop, call, credentials } = await counter(t);
  await call("shop", {}, 401);
  await call("backup", {}, 401);
  await call("login", credentials);
  const { hoaDon, menu } = await call("state");
  const settings = {
    soBan: 110,
    hoaDon: {
      ...hoaDon,
      diaChi: "Địa chỉ thử",
      tenWifi: "Lumi test",
      matKhauWifi: "demo test",
      dongThem: "Hẹn gặp lại",
    },
  };
  await call("shop", { ...settings, soBan: 0 }, 400);
  await call(
    "shop",
    { ...settings, hoaDon: { ...settings.hoaDon, tenQuan: "" } },
    400,
  );
  assert.deepEqual(await call("shop", settings), settings);
  const bank = {
    bank: "DEMO",
    owner: "LUMI",
    bin: "970403",
    account: "0001234",
  };
  await call("bank", bank);
  const photo = readFileSync("public/assets/4.webp");
  const items = await call("edit", {
    ...menu[0],
    price: 31000,
    image: "data:image/webp;base64," + photo.toString("base64"),
  });
  const paid = await call("pay", {
    ...saleInput,
    table: "101",
    method: "Chuyển khoản",
  });
  await call("stage", { id: paid.id, from: 0, to: 1 });
  await call("table", { id: paid.id, previous: "101", table: "103" });
  await call("shop", { ...settings, soBan: 50 }, 400);
  await call("draft", {
    version: paid.version,
    draft: { ...saleInput, ref: "LUMI000000000002" },
  });
  const { file } = await call("backup", {});
  assert.match(file, /^backups\/lumi-[0-9TZ-]+-[a-f0-9]{8}\.sqlite$/);
  assert.equal((await fetch(origin + "/" + file)).status, 404);
  await call("draft", { version: 2, draft: null });
  await call("stage", {
    id: paid.id,
    from: 1,
    to: 4,
    reason: "Thử hủy sau sao lưu",
  });
  await stop();
  const fresh = join(dir, "restored");
  mkdirSync(fresh);
  copyFileSync(join(dir, file), join(fresh, "lumi.sqlite"));
  await start(fresh);
  // Bản sao giữ tài khoản nhưng bỏ hết phiên đăng nhập.
  assert.deepEqual(await call("state"), { setup: false });
  await call("history", undefined, 401);
  await call("login", credentials);
  const state = await call("state");
  assert.deepEqual(state.bank, bank);
  assert.deepEqual(state.hoaDon, settings.hoaDon);
  assert.equal(state.soBan, 110);
  assert.equal(state.draft.total, 76000);
  assert.deepEqual(state.menu, items);
  const image = await fetch(origin + "/assets/" + state.menu[0].photo);
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), photo);
  const [order] = await call("history");
  assert.equal(order.stage, 1);
  assert.equal(order.table, "103");
});

test("Doanh thu ngày theo giờ Việt Nam, trừ đơn hủy và tách phương thức", async (t) => {
  const { call, credentials } = await counter(t);
  await call("revenue?day=2026-01-01", undefined, 401);
  await call("login", credentials);
  for (const day of ["", "2026-02-30", "20261201", "abc"])
    await call("revenue?day=" + day, undefined, 400);
  const transfer = {
    ...saleInput,
    mode: "Mang đi",
    method: "Chuyển khoản",
    ref: "LUMI000000000002",
  };
  await call("pay", transfer, 400);
  await call("bank", {
    bank: "DEMO",
    owner: "TEST",
    account: "012345",
    bin: "970403",
  });
  const cash = await call("pay", {
    ...saleInput,
    method: "Tiền mặt",
    cash: 100000,
  });
  await call("pay", transfer);
  const day = new Date(cash.created).toLocaleDateString("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh",
  });
  const report = () => call("revenue?day=" + day);
  const all = await report();
  assert.deepEqual(
    [all.count, all.total, all.cash, all.transfer],
    [2, 152000, 76000, 76000],
  );
  await call("stage", { id: cash.id, from: 0, to: 4, reason: "Sai món" });
  const net = await report();
  assert.deepEqual(
    [net.count, net.total, net.cash, net.transfer],
    [1, 76000, 0, 76000],
  );
  assert.equal(net.orders[0].ref, transfer.ref);
  assert.equal((await call("history")).length, 2);
});

test("Đổi mật khẩu xác minh mật khẩu hiện tại và thu hồi phiên cũ", async (t) => {
  const { call, credentials, cookie } = await counter(t);
  const password = "NewPassword_123";
  await call("password", {}, 401);
  await call("login", credentials);
  const old = cookie();
  await call("password", { current: "wrong", password }, 401);
  await call(
    "password",
    { current: credentials.password, password: "short" },
    400,
  );
  await call("password", { current: credentials.password, password });
  assert.notEqual(cookie(), old);
  await call("history", undefined, 401, old);
  await call("history");
  await call("logout", {});
  await call("login", credentials, 401);
  await call("login", { ...credentials, password });
  assert.equal((await call("state")).menu.length, 33);
});
