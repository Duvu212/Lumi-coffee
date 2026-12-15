import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
test("Quầy, màn khách, doanh thu và menu công khai", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lumi-test-"));
  const proc = spawn(process.execPath, ["server.mjs"], {
    env: { ...process.env, LUMI_PORT: "37241", LUMI_DATA_DIR: dir },
  });
  try {
    await once(proc.stdout, "data");
    const origin = "http://127.0.0.1:37241";
    const guest = "http://127.0.0.1:37242/";
    const site = "http://127.0.0.1:37243/";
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
    const home = await fetch(site);
    assert.match(await home.text(), /body class="site"/);
    assert.equal(
      home.headers.get("content-security-policy"),
      "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    );
    for (const path of ["api/state", "api/history", "display"])
      assert.equal((await fetch(site + path)).status, 404);
    assert.equal(
      (await fetch(site + "catalog", { method: "POST" })).status,
      405,
    );
    const readCatalog = async () => (await fetch(site + "catalog")).json();
    const catalog = await readCatalog();
    assert.deepEqual(Object.keys(catalog.shop).sort(), [
      "diaChi",
      "dienThoai",
      "gioMoCua",
      "tenQuan",
    ]);
    assert.equal(catalog.menu.length, 33);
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
    assert.equal((await (await call("state")).json()).menu.length, 33);
    assert.equal((await fetch(guest + "api/history")).status, 404);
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
    const display = async () =>
      (await (await fetch(guest + "display")).json()).order;
    assert.equal((await display()).total, 76000);
    assert.deepEqual(await readCatalog(), catalog);
    const preview = await call("show", { ...order, share: false });
    assert.equal((await preview.json()).total, 76000);
    assert.equal(await display(), null);
    const bank = { bank: "Demo", owner: "TEST", account: "001122", bin: "970403" };
    assert.equal((await call("bank", bank)).status, 200);
    const transfer = await call("show", {
      ...order,
      method: "Chuyển khoản",
      share: false,
    });
    assert.ok((await transfer.json()).qr.length > 0);
    assert.equal(await display(), null);
    assert.equal((await call("show", order)).status, 200);
    assert.equal((await display()).total, order.total);
    assert.equal((await call("pay", order)).status, 200);
    assert.equal(await display(), null);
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
    const first = catalog.menu[0];
    assert.equal((await call("edit", { ...first, active: false })).status, 200);
    assert.ok(!(await readCatalog()).menu.some((p) => p.id === first.id));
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
  for (const dir of ["public", "dist"]) {
    const js = readFileSync(dir + "/app.js", "utf8");
    assert.doesNotMatch(js, /Màn hình khách|LumiGuest|btn\("display"/);
    assert.match(js, /Đăng nhập tại quầy/);
    assert.match(js, /Đơn tại quầy/);
  }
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
