// Chạy trên máy quầy đã đăng nhập Vercel. Không tải thư mục làm việc lên Vercel.
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const cli = (args, cwd = root, capture = false) => {
  const r = spawnSync("npx", ["--yes", "vercel@69.2.0", ...args], {
    shell: process.platform === "win32",
    cwd,
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
    encoding: "utf8",
  });
  if (r.error || r.status !== 0)
    throw Error(
      "Vercel chưa hoàn tất bước " +
        args[0] +
        ". Kiểm tra thông báo trên rồi chạy lại.",
    );
  if (capture) return JSON.parse(r.stdout);
};

// Dùng tên miền Production của dự án, tránh lưu URL tạm của từng bản build.
export function productionURL(domains) {
  const domain = domains.find(
    (d) =>
      d.verified === true &&
      !d.redirect &&
      !d.gitBranch &&
      !d.customEnvironmentId &&
      d.target !== "preview" &&
      /^[a-z0-9-]+\.vercel\.app$/.test(d.name),
  );
  if (!domain)
    throw Error("Chưa thấy tên miền Production. Kiểm tra Vercel → Settings → Domains.");
  return "https://" + domain.name;
}

export async function checkCounter(url, request = fetch) {
  const get = (path) =>
    request(url + path, {
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
  const page = await get("/");
  if (!page.ok || !(await page.text()).includes("<title>Lumi Coffee</title>"))
    throw Error("Chưa mở được trang Lumi Coffee. Kiểm tra quyền truy cập Production.");
  const res = await get("/api/state");
  const state = await res.json();
  if (!res.ok || state.cloud !== true || typeof state.setup !== "boolean")
    throw Error(
      res.status === 503 && typeof state.error === "string"
        ? state.error
        : "Chưa xác minh được kết nối dữ liệu quầy.",
    );
  return state.setup;
}

async function showLink({ projectId, orgId }) {
  // Chỉ truyền ID hợp lệ vào npx trên Windows.
  if (!/^prj_[a-zA-Z0-9]+$/.test(projectId) || !/^[a-zA-Z0-9_-]+$/.test(orgId || ""))
    throw Error("Hãy kiểm tra liên kết dự án trong .vercel/project.json.");
  const { domains } = cli(
    [
      "api", "/v9/projects/" + projectId + "/domains",
      "--query", "teamId=" + orgId,
      "--query", "production=true",
      "--query", "redirects=false",
      "--raw",
    ],
    root,
    true,
  );
  const url = productionURL(domains ?? []);
  console.log("Đang kiểm tra", url);
  const setup = await checkCounter(url);
  console.log("\nQUẦY THẬT · LINK DÙNG HẰNG NGÀY", url + "/?quay=1");
  console.log("QUẦY DÙNG THỬ", url);
  console.log(
    setup
      ? "Quầy chưa có Admin. Dùng mã tạo Admin nếu mở quầy mới. Nếu cần chuyển dữ liệu cũ, hãy chuyển trước khi đăng ký."
      : "Đăng nhập bằng tài khoản Lumi trên từng máy. Kiểm tra thực đơn và doanh thu trước khi bán.",
  );
}
async function ask(prompt) {
  const input = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    return (
      (await input.question(prompt + " [y/N] ")).trim().toLowerCase() === "y"
    );
  } finally {
    input.close();
  }
}
function prepare(path) {
  for (const name of [
    "public",
    "qr",
    "api",
    "vercel.json",
    "counter.mjs",
    "schema.mjs",
    "turso.mjs",
    "menu-seed.mjs",
    "payment.mjs",
  ]) {
    cpSync(join(root, name), join(path, name), { recursive: true });
  }
  cpSync(join(root, "package.json"), join(path, "package.json"));
  mkdirSync(join(path, ".vercel"));
  cpSync(
    join(root, ".vercel/project.json"),
    join(path, ".vercel/project.json"),
  );
}
async function main() {
  const file = join(root, ".vercel/project.json");
  const checkOnly = process.argv.includes("--check");
  if (checkOnly && !existsSync(file))
    throw Error("Thư mục này chưa liên kết Vercel. Hãy chạy npm run deploy trước.");
  const status = spawnSync(
    "npx",
    ["--yes", "vercel@69.2.0", "whoami", "--non-interactive"],
    { cwd: root, stdio: "ignore", shell: process.platform === "win32" },
  );
  if (status.status !== 0) cli(["login"]);
  if (!existsSync(file)) {
    console.log(
      "Chọn đúng tài khoản Vercel và tạo hoặc chọn dự án riêng cho Lumi Coffee.",
    );
    cli(["link"]);
  }
  const info = JSON.parse(readFileSync(file, "utf8"));
  console.log("Dự án Vercel", info.projectName || info.projectId);
  if (checkOnly) return showLink(info);
  if (await ask("Tạo và liên kết Turso mới? Bỏ qua nếu dự án đã có Turso.")) {
    cli([
      "integration",
      "add",
      "tursocloud/database",
      "--environment",
      "production",
      "--no-env-pull",
    ]);
  }
  const source = resolve(
    process.env.LUMI_DATA_DIR || join(root, "data"),
    "lumi.sqlite",
  );
  if (
    existsSync(source) &&
    (await ask(
      "Chuyển dữ liệu từ " +
        source +
        " vào Turso trống của dự án này? Bao gồm tài khoản, ngân hàng, Wi-Fi, ảnh và hóa đơn.",
    ))
  ) {
    cli([
      "env",
      "run",
      "--environment",
      "production",
      "--",
      "node",
      "transfer.mjs",
      "upload",
    ]);
  } else if (
    await ask(
      "Thiết lập mã tạo Admin cho quầy trực tuyến mới? Bỏ qua nếu đã có tài khoản.",
    )
  ) {
    console.log("Nhập mã bí mật 20–256 ký tự và giữ lại để tạo Admin lần đầu.");
    cli([
      "env",
      "add",
      "LUMI_SETUP_KEY",
      "--environment",
      "production",
      "--sensitive",
    ]);
  }
  const staging = mkdtempSync(join(tmpdir(), "lumi-coffee-"));
  try {
    prepare(staging);
    cli(["deploy", "--prod", "--yes"], staging);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  console.log("Đã gửi bản triển khai. Có thể kiểm tra lại bằng npm run deploy -- --check.");
  await showLink(info);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
