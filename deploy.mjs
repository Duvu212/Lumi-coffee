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
const cli = (args, cwd = root) => {
  const r = spawnSync("npx", ["--yes", "vercel@69.2.0", ...args], {
    shell: process.platform === "win32",
    cwd,
    stdio: "inherit",
  });
  if (r.error || r.status !== 0)
    throw Error(
      "Vercel chưa hoàn tất bước " +
        args[0] +
        ". Kiểm tra thông báo trên rồi chạy lại.",
    );
};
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
    console.log(
      "Mở tên miền chính .vercel.app của dự án. Kiểm tra thực đơn và doanh thu trước khi bán.",
    );
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
