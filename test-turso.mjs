// Chạy driver HTTP với SQLite thật trong RAM, kể cả bước chuyển tiếp baton.
import assert from "node:assert/strict";
import test from "node:test";
import { createHash, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { checkCounter, productionURL } from "./deploy.mjs";

test("Chỉ chọn tên miền Production .vercel.app đã xác minh", () => {
  const good = { name: "lumi-example.vercel.app", verified: true };
  const skip = [
    { ...good, name: "other.vercel.app.invalid" },
    { ...good, name: "sub.other.vercel.app" },
    { ...good, verified: false },
    { ...good, gitBranch: "feature" },
    { ...good, target: "preview" },
    { ...good, redirect: "elsewhere.example" },
    { ...good, customEnvironmentId: "env_test" },
  ];
  assert.throws(() => productionURL(skip), /Production/);
  assert.equal(productionURL([...skip, good]), "https://" + good.name);
});

test("Chỉ báo quầy sẵn sàng nếu trang và dữ liệu trực tuyến cùng hoạt động", async () => {
  const host = "https://lumi-example.vercel.app";
  const check = (body, status = 200) =>
    checkCounter(host, async (url, options) => {
      assert.equal(options.redirect, "error");
      if (url === host + "/") return new Response("<title>Lumi Coffee</title>");
      assert.equal(url, host + "/api/state");
      return Response.json(body, { status });
    });
  assert.equal(await check({ setup: false, cloud: true }), false);
  assert.equal(await check({ setup: true, cloud: true }), true);
  await assert.rejects(check({ setup: false }), /dữ liệu/);
  await assert.rejects(check({ error: "Thiếu Turso" }, 503), /Thiếu Turso/);
  await assert.rejects(
    checkCounter(host, async () => new Response("Login")),
    /quyền/,
  );
});
export function simulation() {
  const sql = new DatabaseSync(":memory:");
  let next = 0;
  const streams = new Set();
  const cell = (x) =>
    x === null
      ? { type: "null" }
      : typeof x === "number"
        ? { type: "integer", value: String(x) }
        : typeof x === "string"
          ? { type: "text", value: x }
          : { type: "blob", base64: Buffer.from(x).toString("base64") };
  const unpack = (a) =>
    a.type === "integer"
      ? Number(a.value)
      : a.type === "blob"
        ? Buffer.from(a.base64, "base64")
        : (a.value ?? null);
  async function transport(url, opts) {
    assert.equal(opts.headers.Authorization, "Bearer test-only");
    const msg = JSON.parse(opts.body);
    assert.equal(
      url,
      msg.baton
        ? "https://primary.turso.io/v3/pipeline"
        : "https://fake.turso.io/v3/pipeline",
    );
    if (msg.baton) assert.ok(streams.delete(msg.baton));
    let baton = "request-" + ++next;
    const results = msg.requests.map((req) => {
      if (req.type === "close") {
        baton = null;
        return { type: "ok", response: { type: "close" } };
      }
      try {
        const statement = sql.prepare(req.stmt.sql);
        const args = req.stmt.args.map(unpack);
        const cols = statement.columns().map(({ name }) => ({ name }));
        const rows = cols.length
          ? statement.all(...args).map((row) => Object.values(row).map(cell))
          : [];
        const result = cols.length ? {} : statement.run(...args);
        return {
          type: "ok",
          response: {
            type: "execute",
            result: {
              rows,
              cols,
              affected_row_count: result.changes ?? 0,
              last_insert_rowid: String(result.lastInsertRowid ?? 0),
            },
          },
        };
      } catch (e) {
        return { type: "error", error: { code: e.message } };
      }
    });
    if (baton) streams.add(baton);
    return Response.json({
      baton,
      base_url: baton ? "https://primary.turso.io" : null,
      results,
    });
  }
  return { transport, sql, streams };
}
import { createServer } from "node:http";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import handler from "./api/[action].js";

test("Bản Vercel khóa khởi tạo, chia sẻ dữ liệu hai máy và chống ghi đè", async (t) => {
  const { sql, transport, streams } = simulation();
  const real = globalThis.fetch;
  globalThis.fetch = transport;
  const server = createServer(handler);
  t.after(() => {
    server.close();
    sql.close();
    globalThis.fetch = real;
  });
  process.env.VERCEL_ENV = "production";
  delete process.env.TURSO_AUTH_TOKEN;
  delete process.env.LUMI_SETUP_KEY;
  delete process.env.LUMI_SETUP_SHA256;
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  function device() {
    let cookie = "";
    return async (path, b, status = 200, extra = {}) => {
      const r = await real(origin + "/api/" + path, {
        method: b ? "POST" : "GET",
        headers: {
          origin: origin.replace("http:", "https:"),
          cookie,
          "content-type": "application/json",
          ...extra,
        },
        body: JSON.stringify(b),
      });
      const c = r.headers.get("set-cookie");
      if (c) {
        assert.match(c, /HttpOnly; SameSite=Strict; Max-Age=\d+; Secure/);
        cookie = c.split(";")[0];
      }
      const data = r.headers.get("content-type").startsWith("image/")
        ? Buffer.from(await r.arrayBuffer())
        : await r.json();
      assert.equal(r.status, status, path + " " + (data.error || ""));
      return data;
    };
  }
  const a = device(),
    b = device();
  await a("state", undefined, 503);
  process.env.TURSO_DATABASE_URL = "libsql://fake.turso.io";
  process.env.TURSO_AUTH_TOKEN = "test-only";
  await a("state", undefined, 503);
  const setupKey = randomBytes(24).toString("base64url");
  const hash = createHash("sha256").update(setupKey).digest("hex");
  process.env.LUMI_SETUP_SHA256 = hash;
  process.env.LUMI_SETUP_HOST = "wrong.example";
  process.env.LUMI_SETUP_EXPIRES = new Date(Date.now() + 60000).toISOString();
  await a("state", undefined, 503);
  process.env.LUMI_SETUP_HOST = new URL(origin).host;
  process.env.LUMI_SETUP_EXPIRES = new Date(0).toISOString();
  await a("state", undefined, 503);
  process.env.LUMI_SETUP_EXPIRES = new Date(Date.now() + 60000).toISOString();
  process.env.VERCEL_ENV = "preview";
  await a("state", undefined, 403);
  process.env.VERCEL_ENV = "production";
  await a("demo", undefined, 401);
  await b("pay", {}, 401);
  const admin = { email: "test.lumi@gmail.com", password: "OnlyLocalTest!" };
  await a("login", admin, 403);
  await a("login", { ...admin, setupKey: hash }, 403);
  process.env.LUMI_SETUP_KEY = "test-local-setup-secret-123";
  await a("login", { ...admin, setupKey }, 403);
  delete process.env.LUMI_SETUP_KEY;
  await a("login", { ...admin, setupKey }, 403, {
    origin: "https://example.org",
  });
  assert.deepEqual(await a("state"), { setup: true, cloud: true });
  await a("login", { ...admin, setupKey });
  await b("login", { ...admin, setupKey }, 409);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM sales").get().n, 0);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM users").get().n, 1);
  delete process.env.LUMI_SETUP_HOST;
  delete process.env.LUMI_SETUP_SHA256;
  delete process.env.LUMI_SETUP_EXPIRES;
  assert.deepEqual(await b("state"), { setup: false, cloud: true });
  await b("history", undefined, 401);
  await b("login", admin);
  const first = await a("state");
  assert.equal(first.menu.length, 33);
  const image = readFileSync("public/assets/4.webp");
  const list = await a("edit", {
    ...first.menu[0],
    image: "data:image/webp;base64," + image.toString("base64"),
    price: 27500,
  });
  assert.equal((await b("state")).menu[0].price, 27500);
  const photo = "photo?id=" + list[0].photo;
  assert.deepEqual(await b(photo), image);
  await device()(photo, undefined, 401);
  const recipient = {
    bank: "Lumi Test",
    owner: "LUMI",
    account: "001234567",
    bin: "970422",
  };
  const config = await a("bank", {
    ...recipient,
    qrImage: "data:image/webp;base64," + image.toString("base64"),
  });
  assert.deepEqual((await b("state")).bank, config);
  const qr = "photo?id=" + config.qrPhoto;
  assert.deepEqual(await b(qr), image);
  await device()(qr, undefined, 401);
  const draft = {
    mode: "Tại quán",
    table: "5",
    ref: "LUMI000000000001",
    total: 27500,
    lines: [{ id: "1", qty: 1, note: "", variant: 0, extras: [] }],
  };
  await a("draft", { version: 0, draft });
  assert.equal((await b("state")).draft.total, 27500);
  await b("draft", { version: 0, draft: null }, 409);
  const pay = { ...draft, version: 1, method: "Tiền mặt", cash: 30000 };
  const transfer = await b("show", { ...pay, method: "Chuyển khoản" });
  assert.equal(transfer.bank.qrPhoto, config.qrPhoto);
  assert.equal(transfer.qr, undefined);
  assert.equal((await b("show", pay)).bank, undefined);
  await b("bank", {
    ...recipient,
    qrImage:
      "data:image/png;base64," +
      readFileSync("public/assets/lumi.png").toString("base64"),
  });
  await a(qr, undefined, 404);
  assert.notEqual((await a("state")).bank.qrPhoto, config.qrPhoto);
  await b("pay", { ...pay, cash: 1 }, 400);
  assert.equal((await a("state")).version, 1);
  await b("pay", pay);
  await a("pay", pay, 400);
  const [sale] = await a("history");
  assert.equal(sale.total, 27500);
  await a("stage", { id: sale.id, from: 0, to: 1 });
  assert.equal((await b("history"))[0].stage, 1);
  const { backupId } = await b("backup", {});
  assert.equal(
    sql
      .prepare("SELECT count(*) AS n FROM backup_sales WHERE backup=?")
      .get(backupId).n,
    1,
  );
  await a("logout", {});
  await a("history", undefined, 401);
  assert.equal((await b("history")).length, 1);
  assert.equal(streams.size, 0);
  process.env.VERCEL_ENV = "preview";
  await b("state", undefined, 403);
});

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate, download } from "./transfer.mjs";
import { openStore } from "./storage.mjs";
import { tursoStore } from "./turso.mjs";
test("Chuyển quầy cũ, từ chối ghi đè và tải bản sao trực tuyến về SQLite", async (t) => {
  const { sql, transport, streams } = simulation();
  const dir = mkdtempSync(join(tmpdir(), "lumi-transfer-"));
  t.after(() => {
    sql.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const source = openStore(dir);
  source.db
    .exec(`INSERT INTO users VALUES(1,'test@gmail.com','Admin','admin','test-hash');
    INSERT INTO sessions VALUES('ignored',1,123456789);
    INSERT INTO sales VALUES(15,'LUMI000000000015',1234,'{"total":55000}');
    INSERT INTO settings VALUES('bank','{"account":"0001234"}');
    INSERT INTO settings VALUES('counterDraft','{"version":2,"draft":null}');`);
  const pic = readFileSync("public/assets/lumi.png");
  const qrId = "qr-" + createHash("sha256").update(pic).digest("hex");
  source.db
    .prepare("INSERT INTO photos VALUES(?,?,?)")
    .run(qrId, "image/png", pic);
  source.db
    .prepare(
      "UPDATE settings SET value = json_set(value, '$.qrPhoto', ?) WHERE key='bank'",
    )
    .run(qrId);
  source.db.close();
  const remote = tursoStore(
    {
      TURSO_DATABASE_URL: "libsql://fake.turso.io",
      TURSO_AUTH_TOKEN: "test-only",
    },
    transport,
  );
  const path = join(dir, "lumi.sqlite");
  assert.equal(await migrate(path, remote), 1);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 0);
  await assert.rejects(migrate(path, remote), /đã có tài khoản/);
  const { backupId } = await remote.snapshot(remote.defaults);
  sql.exec("UPDATE sales SET details='{}'");
  const output = join(dir, "download");
  await download(remote, backupId, output);
  const restored = openStore(output);
  assert.deepEqual(
    Buffer.from(
      restored.db.prepare("SELECT bytes FROM photos WHERE id=?").get(qrId)
        .bytes,
    ),
    pic,
  );
  assert.equal(
    restored.db.prepare("SELECT password FROM users").get().password,
    "test-hash",
  );
  assert.equal(
    restored.db.prepare("SELECT details FROM sales WHERE id=15").get().details,
    '{"total":55000}',
  );
  assert.equal(
    JSON.parse(
      restored.db.prepare("SELECT value FROM settings WHERE key='bank'").get()
        .value,
    ).account,
    "0001234",
  );
  restored.db.close();
  assert.equal(streams.size, 0);
});
