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
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runCounter } from "./counter.mjs";
import { menuSeed } from "./menu-seed.mjs";
const root = fileURLToPath(new URL(".", import.meta.url));
const data = resolve(process.env.LUMI_DATA_DIR || resolve(root, "data"));
const store = openStore(data);
store.defaults = { soBan: defaultTables, hoaDon: defaultReceipt };
const { db } = store;
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const check = (ok) => {
  if (!ok) fail(400, "Dữ liệu chưa hợp lệ");
};
const port = Number(process.env.LUMI_PORT || 3400);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("LUMI_PORT invalid");
const localOrigins = new Set([
  "http://localhost:" + port,
  "http://127.0.0.1:" + port,
]);
function send(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(value));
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

// Dùng một kết nối SQLite. Xếp hàng để các lệnh bất đồng bộ không xen giữa hai giao dịch.
let previous = Promise.resolve();
async function api(req, res, path) {
  if (!["GET", "POST"].includes(req.method))
    fail(405, "Phương thức không được hỗ trợ");
  const post = req.method === "POST";
  if (post) check(localOrigins.has(req.headers.origin));
  const b = post ? await body(req) : {};
  const result = previous.then(() => runCounter(req, res, path, b, store));
  previous = result.catch(() => {});
  return result;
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
      if (path === "api/demo" && req.method === "GET")
        return send(res, 200, menuSeed);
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
      if (path.startsWith("api/")) {
        const value = await api(req, res, path.slice(4));
        if (!res.writableEnded) send(res, 200, value);
        return;
      }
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
