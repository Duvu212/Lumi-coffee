import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { get } from "node:http";

// Giả lập kết nối Wi-Fi trên loopback thứ hai, kể cả khi máy cài proxy.
function menuRequest(path, options = {}) {
  return new Promise((resolve, reject) => {
    get(
      "http://127.0.0.2:37241" + path,
      { ...options, agent: false },
      (res) => {
        resolve(
          new Response(res, { status: res.statusCode, headers: res.headers }),
        );
      },
    ).on("error", reject);
  });
}

test("Chỉ mở quầy thu ngân, kiểm tra thực đơn, thanh toán và doanh thu", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lumi-test-"));
  const proc = spawn(process.execPath, ["server.mjs"], {
    env: {
      ...process.env,
      LUMI_PORT: "37241",
      LUMI_DATA_DIR: dir,
      LUMI_MENU_IP: "127.0.0.2",
    },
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
    for (const path of ["/display", "/catalog", "/catalog.json"]) {
      assert.equal((await fetch(origin + path)).status, 404);
    }
    const page = await fetch(origin + "/lumi");
    assert.match(await page.text(), /body class="cafe"/);
    assert.equal(
      page.headers.get("content-security-policy"),
      pos.headers.get("content-security-policy"),
    );
    assert.match(await (await menuRequest("/")).text(), /body class="cafe"/);
    const readMenu = async () => (await menuRequest("/lumi/menu.json")).json();
    const catalog = await readMenu();
    assert.deepEqual(Object.keys(catalog).sort(), ["items", "shop"]);
    assert.deepEqual(Object.keys(catalog.shop).sort(), [
      "diaChi",
      "dienThoai",
      "gioMoCua",
      "tenQuan",
    ]);
    assert.equal(catalog.items.length, 33);
    assert.equal(
      (await menuRequest("/assets/lumi-hero.webp")).headers.get("content-type"),
      "image/webp",
    );
    assert.equal(
      (await menuRequest("/api/login", { method: "POST" })).status,
      405,
    );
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
    for (const path of ["state", "history", "bank", "pay"]) {
      assert.equal(
        (await menuRequest("/api/" + path, { headers: { cookie } })).status,
        404,
      );
    }
    assert.deepEqual(
      catalog.items,
      state.menu.map(({ active, ...item }) => item),
    );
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
    assert.deepEqual(await readMenu(), catalog);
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
    const image =
      "data:image/webp;base64," +
      readFileSync("public/assets/4.webp").toString("base64");
    await call("edit", { ...first, price: 25000, image });
    const visible = (await readMenu()).items.find((p) => p.id === first.id);
    assert.equal(visible.price, 25000);
    const upload = "/assets/" + visible.photo;
    assert.equal((await menuRequest(upload)).status, 200);
    assert.equal((await call("edit", { ...first, active: false })).status, 200);
    const edited = (await readState()).menu.find((p) => p.id === first.id);
    assert.equal(edited.active, false);
    assert.ok(!(await readMenu()).items.some((p) => p.id === first.id));
    assert.equal((await menuRequest(upload)).status, 404);
    assert.equal((await fetch(origin + upload)).status, 200);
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
test("HTML và JS không chứa CSS, script hoặc trình xử lý nội tuyến", () => {
  const js = readFileSync("public/app.js", "utf8");
  for (const file of ["index.html", "lumi.html"]) {
    const html = readFileSync("public/" + file, "utf8");
    assert.match(html, /<script src="\/app.js"><\/script>/);
    assert.doesNotMatch(
      html.replace('<script src="/app.js"></script>', "") + js,
      /<(?:script|style)\b|\sstyle\s*=|\son(?:click|load|error|submit)\s*=/i,
    );
  }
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
