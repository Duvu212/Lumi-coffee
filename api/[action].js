import { runCounter } from "../counter.mjs";
import { tursoStore } from "../turso.mjs";
import { menuSeed } from "../menu-seed.mjs";

let ready;
function reject(status, message) {
  throw Object.assign(Error(message), { status });
}

async function payload(req) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json")
    reject(415, "Cần dữ liệu JSON.");
  const limit = 2150000;
  if (Number(req.headers["content-length"]) > limit)
    reject(413, "Dữ liệu quá lớn.");
  let body = req.body;
  if (body === undefined) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit) reject(413, "Dữ liệu quá lớn.");
      chunks.push(chunk);
    }
    body = Buffer.concat(chunks).toString("utf8");
  }
  if (typeof body === "string" || Buffer.isBuffer(body)) {
    try {
      body = JSON.parse(String(body));
    } catch {
      reject(400, "JSON không hợp lệ.");
    }
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    reject(400, "Dữ liệu không hợp lệ.");
  if (Buffer.byteLength(JSON.stringify(body)) > limit)
    reject(413, "Dữ liệu quá lớn.");
  return body;
}

// Vercel nạp một hàm Node, không mở cổng và không khởi động server.mjs.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    // Chỉ trả thực đơn mẫu trong repo. Không khởi tạo hoặc truy vấn quầy thật.
    if (req.method === "GET" && req.url.split("?")[0] === "/api/demo")
      return res.end(JSON.stringify(menuSeed));
    if (process.env.VERCEL_ENV === "preview")
      reject(403, "Chỉ dùng địa chỉ chính thức của quầy.");
    const path = new URL(req.url, "https://localhost").pathname.match(
      /^\/api\/([a-z]+)$/,
    )?.[1];
    if (!path) reject(404, "Đường dẫn không hợp lệ.");
    if (!["GET", "POST"].includes(req.method))
      reject(405, "Phương thức không được hỗ trợ.");
    const post = req.method === "POST";
    if (
      post &&
      (!req.headers.host ||
        req.headers.origin !== "https://" + req.headers.host)
    )
      reject(403, "Nguồn yêu cầu không hợp lệ.");
    const body = post ? await payload(req) : {};
    const store = tursoStore(process.env);
    ready ??= store.init().catch((err) => {
      ready = undefined;
      throw err;
    });
    await ready;
    const result = await runCounter(req, res, path, body, store);
    if (!res.writableEnded) res.end(JSON.stringify(result));
  } catch (err) {
    if (res.writableEnded) return;
    res.removeHeader("Set-Cookie");
    res.statusCode = err.status || 503;
    if (!err.status)
      console.error("Lumi API:", err.name, err.code || "database unavailable");
    res.end(
      JSON.stringify({
        error: err.status
          ? err.message
          : "Chưa thể kết nối dữ liệu quầy. Hãy thử lại.",
      }),
    );
  }
}
