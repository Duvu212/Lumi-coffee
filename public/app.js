let online = false,
  startedAt,
  receiptConfig,
  tableCount,
  table = "";
const seat = (o) => (o.table ? "Thẻ " + esc(o.table) : o.mode);
const stages = ["Chờ làm", "Đang làm", "Đã chuẩn bị", "Đã giao", "Đã hủy"];
const $ = (s) => document.querySelector(s),
  main = $("main"),
  dlg = $("dialog"),
  head = $("header");
const logo =
  '<div class="logo"><img src="/assets/lumi.png" alt="Lumi Coffee"></div>';
const groups = [
  "Cà phê",
  "Trà hoa quả",
  "Trà & trà sữa",
  "Bánh & ăn vặt",
  "Topping",
];
const money = (n) => n.toLocaleString("vi-VN") + " ₫";
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
const img = (p) => {
  const path =
    typeof p.photo === "number"
      ? "/assets/" + p.photo + ".webp"
      : "/api/photo?id=" + encodeURIComponent(p.photo);
  return '<img loading="lazy" alt="" src="' + path + '">';
};
const btn = (a, t, c = "") =>
  '<button type="button" data-a="' +
  a +
  '" class="' +
  c +
  '">' +
  t +
  "</button>";
const data = (f) => Object.fromEntries(new FormData(f));
const sum = () => cart.reduce((a, l) => a + l.qty * l.price, 0);
let menu,
  bank,
  cart = [],
  mode = "Tại quán",
  group = -1,
  editing = false,
  ref;
async function api(path, values) {
  let r, result;
  try {
    r = await fetch(
      "/api/" + path,
      values
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(values),
          }
        : {},
    );
    result = await r.json();
  } catch {
    throw Error(
      path === "pay"
        ? "Chưa xác minh được kết quả thanh toán. Khi có kết nối, tải lại quầy và kiểm tra Đơn hàng trước khi thu tiếp."
        : "Không kết nối được với máy chủ Lumi. Kiểm tra cửa sổ chạy quầy.",
    );
  }
  if (!r.ok) throw Object.assign(Error(result.error), { status: r.status });
  return result;
}
window.onunhandledrejection = (e) => alert(e.reason.message);
function modal(html) {
  dlg.innerHTML = btn("close", "×", "close") + html;
  if (!dlg.open) dlg.showModal();
}
function form(html, save, fn) {
  modal(
    "<form>" +
      html +
      '<div class="red" role="alert"></div><button class="primary">' +
      save +
      "</button></form>",
  );
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    const submit = e.target.querySelector(".primary");
    const error = e.target.querySelector('[role="alert"]');
    if (submit.disabled) return;
    submit.disabled = true;
    error.textContent = "";
    try {
      await fn(data(e.target));
    } catch (err) {
      error.textContent = err.message;
    } finally {
      submit.disabled = false;
    }
  };
}
function field(label, key, v = "", attrs = "required") {
  return (
    "<label>" +
    label +
    '<input name="' +
    key +
    '" value="' +
    esc(v) +
    '" ' +
    attrs +
    "></label>"
  );
}
async function start() {
  main.className = "login";
  main.innerHTML =
    '<p class="connecting" role="status">Đang kết nối quầy Lumi Coffee…</p>';
  let s;
  try {
    s = await api("state");
  } catch (err) {
    main.className = "login";
    main.innerHTML =
      '<section class="unavailable"><h1>Lumi Coffee</h1><p role="alert">' +
      esc(err.message) +
      '</p><button class="primary">Thử lại</button></section>';
    main.querySelector("button").onclick = () => location.reload();
    return;
  }
  main.className = "";
  main.replaceChildren();
  online = !!s.cloud;
  document.body.classList.toggle("online", online);
  if (!s.menu) {
    main.className = "login opened";
    document.title = "Đăng nhập tại quầy · Lumi Coffee";
    main.innerHTML = `
      <div class="opening">
        <div class="scene">
          <div class="sunrise" aria-hidden="true"></div>
          <button type="button" id="cup" aria-expanded="true" aria-controls="credentials" aria-label="Đóng nắp tách cà phê">
            <span class="steam" aria-hidden="true"><i></i><i></i><i></i></span>
            <span class="paper"><img src="/assets/lumi.png" alt="Lumi Coffee"></span>
            <span class="rim"></span><span class="lid"></span>
          </button>
          <div class="prompt">Nhấn để đóng nắp</div>
        </div>
        <section id="credentials" aria-hidden="false">
          <button type="button" id="shut" aria-label="Đóng nắp tách cà phê">×</button>
          <div class="sign">LUMI COFFEE</div>
          <h1>Đăng nhập tại quầy</h1>
          ${s.setup ? '<p class="firstRun">Lần đầu mở quầy, hãy tạo tài khoản chủ quán. Dùng mật khẩu riêng, khác mật khẩu Gmail.</p>' : ""}
          <form method="post">
            ${field("Gmail", "email", "", "type=email maxlength=120 autocomplete=username autocapitalize=none required")}
            ${field("Mật khẩu riêng của Lumi", "password", "", "type=password required maxlength=128 " + (s.setup ? 'autocomplete=new-password minlength=10 placeholder="Ít nhất 10 ký tự"' : "autocomplete=current-password"))}
            ${s.setup && online ? field("Mã kích hoạt chủ quán", "setupKey", "", "type=password required minlength=20 maxlength=256 autocomplete=off spellcheck=false") : ""}
            <div id="loginError" role="alert"></div>
            <button class="primary">${s.setup ? "Tạo tài khoản và mở quầy" : "Mở quầy"}</button>
          </form>
        </section>
      </div>`;
    const cup = $("#cup"),
      panel = $("#credentials"),
      login = $("form");
    function toggle(open) {
      main.classList.toggle("opened", open);
      cup.setAttribute("aria-expanded", String(open));
      cup.setAttribute(
        "aria-label",
        (open ? "Đóng" : "Mở") + " nắp tách cà phê",
      );
      $(".prompt").textContent = open
        ? "Nhấn để đóng nắp"
        : "Nhấn để mở nắp tách cà phê";
      if (!open) cup.focus();
      panel.inert = !open;
      panel.setAttribute("aria-hidden", String(!open));
      if (open) login.elements.email.focus({ preventScroll: true });
      else {
        login.elements.password.value = "";
        if (login.elements.setupKey) login.elements.setupKey.value = "";
        $("#loginError").textContent = "";
      }
    }
    cup.onclick = () => toggle(panel.inert);
    $("#shut").onclick = () => toggle(false);
    main.onkeydown = (e) => {
      if (e.key === "Escape" && !panel.inert) toggle(false);
    };
    login.onsubmit = async (e) => {
      e.preventDefault();
      const submit = login.querySelector("button");
      if (panel.inert || submit.disabled) return;
      submit.disabled = true;
      try {
        const credentials = data(login);
        if (credentials.setupKey)
          credentials.setupKey = credentials.setupKey.trim();
        await api("login", credentials);
        location.reload();
      } catch (err) {
        $("#loginError").textContent = err.message;
        submit.disabled = false;
      }
    };
    return;
  }
  receiptConfig = s.hoaDon;
  tableCount = s.soBan;
  menu = s.menu;
  bank = s.bank;
  version = s.version;
  if (s.draft) {
    cart = s.draft.lines;
    ref = s.draft.ref;
    mode = s.draft.mode;
    table = s.draft.table || "";
    startedAt = s.draft.startedAt;
    restored = true;
  }
  render();
}
function render() {
  main.classList.remove("reviewOrder");
  head.innerHTML =
    logo +
    btn("pos", "Bán hàng", editing ? "" : "on") +
    btn("orders", "Đơn hàng") +
    btn("manage", "Thực đơn", editing ? "on" : "") +
    btn("history", "Doanh thu") +
    btn("settings", "Ngân hàng") +
    btn("shop", "Cài đặt") +
    "<span></span>" +
    btn("out", "Đăng xuất");
  main.innerHTML =
    '<section><div class="row"><h1>' +
    (editing ? "Quản lý thực đơn" : "Chọn món") +
    '</h1><input id="search" type="search" aria-label="Tìm tên món" placeholder="Tìm tên món…">' +
    (editing ? btn("new", "＋ Thêm món", "dark") : "") +
    '</div><nav aria-label="Nhóm món">' +
    ["Tất cả", ...groups]
      .map((g, i) => btn("g:" + (i - 1), g, i - 1 === group ? "on" : ""))
      .join("") +
    '</nav><div class="grid"></div></section>' +
    (editing ? "" : "<aside></aside>");
  if (online && !editing) {
    main
      .querySelector("section .row")
      .insertAdjacentHTML("beforeend", btn("basket", "Xem đơn", "jumpOrder"));
  }
  syncCategories();
  $("#search").oninput = cards;
  cards();
  if (!editing) basket();
}
function syncCategories() {
  document.querySelectorAll("main section nav button").forEach((el, i) => {
    el.classList.toggle("on", group === i - 1);
    el.setAttribute("aria-pressed", String(group === i - 1));
  });
}
const norm = (s) =>
  s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
function cards() {
  $(".grid").innerHTML =
    menu
      .filter(
        (p) =>
          (editing || p.active) &&
          (group < 0 || group === p.group) &&
          norm(p.name).includes(norm($("#search").value)),
      )
      .map((p) =>
        btn(
          "p:" + p.id,
          img(p) +
            (p.active ? (p.hit ? "<i>Bán chạy</i>" : "") : "<i>Đã ẩn</i>") +
            "<strong>" +
            esc(p.name) +
            "</strong><b>" +
            money(p.price) +
            "</b><u>" +
            (editing ? "Sửa" : "＋") +
            "</u>",
          "card",
        ),
      )
      .join("") || "Chưa có món phù hợp.";
}
// Một quầy có một đơn nháp. Các lần lưu nối tiếp nhau để thao tác gõ nhanh
// không thể ghi đè thay đổi mới hơn bằng một phản hồi cũ.
let version,
  saveError,
  dirty = false,
  pendingWrite = Promise.resolve(),
  restored = false;
function saveStatus() {
  const el = $("#draftStatus");
  if (!el) return;
  el.classList.toggle("red", !!saveError);
  if (saveError) {
    const reload = saveError.status === 409 || saveError.status === 401;
    el.innerHTML =
      "Chưa lưu. " +
      esc(saveError.message) +
      (reload ? btn("getLatest", "Tải lại quầy") : btn("retry", "Thử lưu lại"));
  } else if (
    cart.length &&
    mode === "Tại quán" &&
    table &&
    !validTable(table)
  ) {
    el.classList.add("red");
    el.textContent = "Thẻ chưa lưu. Nhập số từ 1 đến " + tableCount + ".";
  } else {
    el.textContent = dirty
      ? "Đang lưu…"
      : !cart.length
        ? ""
        : restored
          ? "Đã khôi phục đơn nháp"
          : "Đã lưu đơn nháp";
  }
}
function saveBasket() {
  restored = false;
  if (cart.length) {
    ref ??=
      "LUMI" +
      crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
  } else {
    ref = null;
    startedAt = undefined;
  }
  const draft = cart.length
    ? {
        ref,
        mode,
        table: mode === "Tại quán" && validTable(table) ? table : null,
        total: sum(),
        lines: cart.map(({ id, variant, extras, note, qty }) => ({
          id,
          variant,
          extras,
          note,
          qty,
        })),
      }
    : null;
  dirty = true;
  saveError = null;
  saveStatus();
  const task = pendingWrite.then(async () => {
    try {
      const saved = await api("draft", { version, draft });
      version = saved.version;
      if (task === pendingWrite) dirty = false;
    } catch (err) {
      if (task === pendingWrite) saveError = err;
    }
    if (task === pendingWrite) saveStatus();
  });
  pendingWrite = task;
}
async function savedBasket() {
  await pendingWrite;
  if (dirty) {
    if (saveError) alert("Đơn chưa lưu. " + saveError.message);
    return false;
  }
  return true;
}
window.addEventListener("beforeunload", (event) => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = true;
  }
});
function validTable(v) {
  return /^[0-9]{1,3}$/.test(v) && +v > 0 && +v <= tableCount;
}

function tableFields(current, prefix = "") {
  return `<label class="tableFields">Số thẻ bàn · 1–${tableCount}
 <input id="${prefix}customTable" name="customTable" inputmode="numeric" maxlength="${Math.max(2, String(tableCount).length)}" pattern="[0-9]{1,3}" autocomplete="off" required placeholder="Nhập số trên thẻ" value="${esc(current)}"></label>`;
}
function bindTable(change, prefix = "") {
  const entry = $("#" + prefix + "customTable");
  entry.oninput = () => {
    entry.setCustomValidity(
      !entry.value || validTable(entry.value)
        ? ""
        : "Nhập số thẻ từ 1 đến " + tableCount,
    );
    change(entry.value);
  };
}
function basket() {
  $("aside").innerHTML =
    '<div class="row"><h2>Đơn tại quầy</h2>' +
    btn("reset", "Xóa đơn") +
    '</div><small id="draftStatus" role="status"></small><nav>' +
    ["Tại quán", "Mang đi"]
      .map((m) => btn("mode:" + m, m, m === mode ? "on" : ""))
      .join("") +
    "</nav>" +
    (mode === "Tại quán" ? tableFields(table) : "") +
    "<article>" +
    (cart
      .map(
        (l, i) =>
          '<div class="line"><strong>' +
          esc(l.name) +
          "</strong><small>" +
          esc(l.note) +
          '</small><div class="row">' +
          btn("minus:" + i, "−") +
          l.qty +
          btn("plus:" + i, "+") +
          btn("line:" + i, "Sửa") +
          "<span></span>" +
          money(l.qty * l.price) +
          "</div></div>",
      )
      .join("") ||
      "<center><img class=emptyLogo src=/assets/lumi.png alt=Lumi><p>Chọn món để bắt đầu</p></center>") +
    '</article><div class="row"><h3>Tổng cộng</h3><h2>' +
    money(sum()) +
    "</h2></div>" +
    btn("checkout", "Thanh toán　→", "primary");
  saveStatus();
  if (online) {
    const count = cart.reduce((n, l) => n + l.qty, 0);
    const jump = $(".jumpOrder");
    jump.hidden = !count;
    jump.textContent = "Xem đơn (" + count + ") · " + money(sum());
    $("[data-a=checkout]").disabled = !count;
    $("[data-a=reset]").disabled = !count;
    $("aside").insertAdjacentHTML(
      "afterbegin",
      btn("toMenu", "← Chọn thêm món", "toMenu"),
    );
    if (!count) main.classList.remove("reviewOrder");
  }
  if ($("#customTable"))
    bindTable((v) => {
      table = v;
      if (cart.length) saveBasket();
    });
}
function choose(p, index) {
  const existing = cart[index];
  const opts = p.options.split(",");
  const extras = menu.filter((t) => t.group === 4 && t.active && p.group < 3);
  modal(
    '<div class="row pick">' +
      img(p) +
      "<h2>" +
      esc(p.name) +
      "</h2></div><form>" +
      (p.options
        ? opts
            .map(
              (v, i) =>
                '<label><input type=radio name=variant value="' +
                i +
                '" ' +
                (i === (existing?.variant ?? 0) ? "checked" : "") +
                ">" +
                esc(v) +
                "</label>",
            )
            .join("")
        : "") +
      (extras.length ? "<h3>Thêm topping</h3>" : "") +
      extras
        .map(
          (t) =>
            '<label><input type=checkbox name="' +
            t.id +
            '"' +
            (existing?.extras.includes(t.id) ? " checked" : "") +
            ">" +
            esc(t.name) +
            "　+" +
            money(t.price) +
            "</label>",
        )
        .join("") +
      field(
        "Ghi chú pha chế",
        "note",
        existing?.note ?? "",
        'maxlength=100 placeholder="Ít đá, ít đường…"',
      ) +
      field(
        "Số lượng",
        "qty",
        existing?.qty ?? 1,
        "type=number min=1 max=99 required",
      ) +
      '<button class="primary"></button></form>',
  );
  const f = $("form");
  function line() {
    const d = data(f),
      v = +d.variant || 0,
      o = opts[v],
      ts = extras.filter((t) => d[t.id]);
    const price =
      p.price +
      Number(o.match(/\+(\d+)$/)?.[1] || 0) +
      ts.reduce((a, t) => a + t.price, 0);
    return {
      id: p.id,
      variant: v,
      qty: +d.qty,
      extras: ts.map((t) => t.id),
      note: d.note,
      price,
      name: [p.name, o.replace(/\s*\+\d+$/, ""), ...ts.map((t) => t.name)]
        .filter(Boolean)
        .join(" · "),
    };
  }
  f.oninput = () => {
    const l = line();
    $("form button").textContent =
      (existing ? "Lưu thay đổi　" : "Thêm vào đơn　") + money(l.qty * l.price);
  };
  f.oninput();
  f.onsubmit = (e) => {
    e.preventDefault();
    if (!cart.length) startedAt = Date.now();
    if (existing) cart[index] = line();
    else {
      if (cart.length >= 100) return alert("Mỗi đơn tối đa 100 dòng món.");
      cart.push(line());
    }
    saveBasket();
    dlg.close();
    basket();
  };
}
function edit(p = { active: true, group: Math.max(group, 0) }) {
  form(
    "<h2>" +
      (p.id ? "Sửa món" : "Thêm món") +
      "</h2>" +
      field("Tên món", "name", p.name) +
      "<select name=group>" +
      groups
        .map(
          (g, i) =>
            '<option value="' +
            i +
            '" ' +
            (p.group === i ? "selected" : "") +
            ">" +
            g +
            "</option>",
        )
        .join("") +
      "</select>" +
      field("Giá gốc (đ)", "price", p.price, "type=number min=1 required") +
      field(
        "Tùy chọn, ví dụ Vừa,Lớn +10000",
        "options",
        p.options,
        "maxlength=250",
      ) +
      field(
        "Thay ảnh (tối đa 1,5 MB)",
        "file",
        "",
        'type=file accept="image/jpeg,image/webp,image/png"',
      ) +
      ["active", "hit"]
        .map(
          (k, i) =>
            '<label><input type=checkbox name="' +
            k +
            '" ' +
            (p[k] ? "checked" : "") +
            ">" +
            (i ? "Bán chạy" : "Đang bán") +
            "</label>",
        )
        .join(""),
    "Lưu món",
    async (d) => {
      if (d.file.size)
        d.image = await new Promise((ok, no) => {
          const r = new FileReader();
          r.onload = () => ok(r.result);
          r.onerror = no;
          r.readAsDataURL(d.file);
        });
      delete d.file;
      menu = await api("edit", { ...d, id: p.id });
      dlg.close();
      cards();
    },
  );
}
function lines(o) {
  return (
    o.lines
      .map(
        (l) =>
          '<div class="line"><div class="row"><strong>' +
          l.qty +
          " × " +
          esc(l.name) +
          "</strong><b>" +
          money(l.price * l.qty) +
          "</b></div><small>" +
          esc(l.note) +
          "</small></div>",
      )
      .join("") +
    '<div class="row"><h3>Tổng cộng</h3><h2>' +
    money(o.total) +
    "</h2></div>"
  );
}
// Vẽ ảnh xem trước bằng canvas để không cần mở quyền data: hoặc blob: trong CSP.
async function prepareQr(file) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    !file.size ||
    file.size > 5_000_000
  )
    throw Error("Chọn ảnh PNG, JPG hoặc WebP, tối đa 5 MB.");
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw Error("Không đọc được ảnh. Hãy chọn lại ảnh QR từ ngân hàng.");
  }
  const canvas = document.createElement("canvas");
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    if (Math.min(canvas.width, canvas.height) < 100)
      throw Error("Ảnh quá nhỏ. Hãy chọn mã QR rõ nét, đủ bốn góc.");
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }
  let image = canvas.toDataURL("image/png");
  if (image.length > 2_000_000) image = canvas.toDataURL("image/jpeg", 0.95);
  if (image.length > 2_000_000 || image === "data:,")
    throw Error("Ảnh quá lớn. Hãy cắt gọn vùng chứa QR rồi tải lại.");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Xem trước mã QR nhận tiền");
  return { image, canvas };
}
function qrImage(id) {
  return (
    '<img alt="Mã QR nhận tiền của quán" src="/api/photo?id=' +
    encodeURIComponent(id) +
    '">'
  );
}

function bankForm() {
  let pendingImage;
  const previousBank = bank;
  form(
    '<h2>Tài khoản nhận tiền</h2><div class="bankGrid"><div>' +
      field("Ngân hàng", "bank", bank.bank, "required maxlength=50") +
      field(
        "BIN ngân hàng",
        "bin",
        bank.bin,
        'inputmode=numeric pattern="[0-9]{6}" maxlength=6 placeholder="6 chữ số" aria-describedby="binHint"',
      ) +
      '<small id="binHint"></small>' +
      field(
        "Số tài khoản",
        "account",
        bank.account,
        'required inputmode=numeric pattern="[0-9]{4,19}" minlength=4 maxlength=19',
      ) +
      field("Chủ tài khoản", "owner", bank.owner, "required maxlength=60") +
      '</div><div class="bankQr"><strong>QR nhận tiền</strong>' +
      '<div id="qrPreview"></div><input id="qrFile" type="file" accept="image/png,image/jpeg,image/webp" hidden>' +
      '<div class="qrActions">' +
      btn("pickQr", "Tải ảnh QR", "move") +
      btn("removeQr", "Gỡ ảnh", "red") +
      "</div>" +
      "<small>PNG, JPG hoặc WebP · Tối đa 5 MB</small></div></div>" +
      '<p id="qrAdvice"></p>',
    "Lưu thông tin",
    async (d) => {
      const result = await api("bank", {
        ...d,
        previousBank,
        qrImage: pendingImage,
      });
      bank = result;
      if (editor.isConnected && dlg.open) dlg.close();
    },
  );
  const editor = dlg.querySelector("form");
  const preview = $("#qrPreview"),
    file = $("#qrFile"),
    pick = $('[data-a="pickQr"]'),
    remove = $('[data-a="removeQr"]'),
    submit = editor.querySelector(".primary"),
    error = editor.querySelector('[role="alert"]');
  function display(canvas) {
    const custom =
      !!canvas || (pendingImage === undefined && !!previousBank.qrPhoto);
    if (canvas) preview.replaceChildren(canvas);
    else if (custom) {
      preview.innerHTML = qrImage(previousBank.qrPhoto);
      preview.querySelector("img").onerror = () => {
        preview.textContent = "Không tải được QR. Hãy mở lại quầy để kiểm tra.";
      };
    } else {
      preview.innerHTML =
        '<svg aria-hidden="true" viewBox="0 0 32 32"><path d="M3 3h10v10H3zM19 3h10v10H19zM3 19h10v10H3zM19 18v5h5v6M29 28v1M28 18v3M19 28v1M8 8v.1M24 8v.1M8 24v.1"/></svg><b>QR tự động theo đơn</b><small>Hoặc tải mã nhận tiền của quán</small>';
    }
    remove.hidden = !custom;
    pick.textContent = custom ? "Thay ảnh QR" : "Tải ảnh QR";
    editor.elements.bin.required = !custom;
    $("#binHint").textContent = custom
      ? "Có thể để trống khi dùng ảnh QR."
      : "Dùng để tạo mã QR theo từng đơn.";
    $("#qrAdvice").textContent = custom
      ? "Chọn mã nhận tiền để trống số tiền. Quét thử và đối chiếu ngân hàng, tên và số tài khoản trước khi lưu."
      : "QR tự động chứa số tiền và nội dung đơn. Kiểm tra đúng mã BIN và người nhận trước khi bán.";
  }
  pick.onclick = () => file.click();
  remove.onclick = () => {
    pendingImage = null;
    error.textContent = "";
    display();
  };
  file.onchange = async () => {
    const selected = file.files[0];
    if (!selected) return;
    file.value = "";
    error.textContent = "";
    pick.disabled = remove.disabled = submit.disabled = true;
    try {
      const { image, canvas } = await prepareQr(selected);
      if (!editor.isConnected) return;
      pendingImage = image;
      display(canvas);
    } catch (err) {
      error.textContent = err.message;
    } finally {
      pick.disabled = remove.disabled = submit.disabled = false;
    }
  };
  display();
}

function qr(o) {
  const b = o.bank;
  const picture = b.qrPhoto
    ? qrImage(b.qrPhoto)
    : '<canvas role="img" aria-label="Mã QR chuyển khoản theo đơn"></canvas>';
  return (
    '<div class="transferGrid"><div class="scanCode">' +
    '<button type="button" id="zoomQr" aria-expanded="false">' +
    picture +
    "<span>Phóng to QR</span></button></div>" +
    "<dl><dt>Ngân hàng</dt><dd>" +
    esc(b.bank) +
    '</dd><dt>Số tài khoản</dt><dd class="accountNumber">' +
    esc(b.account) +
    "</dd><dt>Chủ tài khoản</dt><dd>" +
    esc(b.owner) +
    "</dd><dt>Nội dung chuyển khoản</dt><dd>" +
    esc(o.ref) +
    "</dd></dl></div>" +
    (b.qrPhoto
      ? '<p class="qrNote">Ảnh QR cố định. Kiểm tra số tiền <b>' +
        money(o.total) +
        "</b> và nhập nội dung chuyển khoản nếu còn trống.</p>"
      : "") +
    '<p class="bankCheck">Chỉ xác nhận khi đã thấy tiền vào tài khoản.</p>'
  );
}
function draw(o) {
  if (!o.bank) return;
  const zoom = $("#zoomQr");
  zoom.onclick = () => {
    const expanded = zoom.getAttribute("aria-expanded") !== "true";
    zoom.setAttribute("aria-expanded", String(expanded));
    zoom.querySelector("span").textContent = expanded
      ? "Thu nhỏ QR"
      : "Phóng to QR";
    dlg.scrollTop = 0;
  };
  if (o.bank.qrPhoto) {
    zoom.querySelector("img").onerror = () => {
      zoom.parentElement.textContent =
        "Không tải được QR. Kiểm tra kết nối và mở lại thanh toán.";
    };
    return;
  }
  const c = zoom.querySelector("canvas");
  c.width = c.height = (o.qr.length + 8) * 7;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = "black";
  o.qr.forEach((row, y) =>
    row.forEach((v, x) => {
      if (v) ctx.fillRect((x + 4) * 7, (y + 4) * 7, 7, 7);
    }),
  );
}
let seq = 0,
  paying = false;
dlg.oncancel = (e) => {
  e.preventDefault();
  closeBox();
};
function closeBox() {
  if (paying) return;
  seq++;
  dlg.close();
}
async function checkout(method) {
  if (paying) return;
  if (mode === "Tại quán" && !validTable(table)) {
    $("#customTable").focus();
    return alert(
      "Nhập số thẻ từ 1 đến " + tableCount + " trước khi thanh toán.",
    );
  }
  const id = ++seq;
  if (!(await savedBasket()) || id !== seq) return;
  const b = {
    lines: cart,
    total: sum(),
    ref,
    method,
    mode,
    table,
    startedAt,
    version,
  };
  const o = await api("show", b);
  if (id !== seq || dirty || paying || b.version !== version) return;
  modal(
    "<h2>" +
      seat(o) +
      " · " +
      money(o.total) +
      "</h2><nav>" +
      ["Tiền mặt", "Chuyển khoản"]
        .map((m) => btn("pay:" + m, m, m === method ? "on" : ""))
        .join("") +
      "</nav>" +
      (o.bank
        ? qr(o)
        : field("Khách đưa (đ)", "cash", o.total, "type=number min=0") +
          '<h3 id="change"></h3>') +
      btn("confirm", "Xác nhận đã nhận tiền", "primary"),
  );
  draw(o);
  const cash = $("[name=cash]");
  if (cash) {
    cash.oninput = () =>
      ($("#change").textContent =
        (cash.value < o.total ? "Còn thiếu " : "Trả lại ") +
        money(Math.abs(cash.value - o.total)));
    cash.oninput();
  }
  $("[data-a=confirm]").onclick = async (e) => {
    if (paying) return;
    const el = e.currentTarget;
    seq++;
    paying = true;
    dlg
      .querySelectorAll("button,input")
      .forEach((control) => (control.disabled = true));
    try {
      const sale = await api("pay", { ...b, cash: cash ? +cash.value : null });
      version = sale.version;
      restored = false;
      startedAt = undefined;
      cart = [];
      table = "";
      ref = null;
      mode = "Tại quán";
      basket();
      receipt(sale);
    } finally {
      paying = false;
      if (el.isConnected)
        dlg
          .querySelectorAll("button,input")
          .forEach((control) => (control.disabled = false));
    }
  };
}
const timeZone = "Asia/Ho_Chi_Minh";
const date = (t) => new Date(t).toLocaleString("vi-VN", { timeZone });
const billDate = new Intl.DateTimeFormat("en-GB", {
  timeZone,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
function receipt(o) {
  const c = receiptConfig;
  const line = (v) => (v ? "<div>" + esc(v) + "</div>" : "");
  const stamp = (ms) => billDate.format(ms).replace(",", "");
  const paid = stamp(o.created),
    day = paid.slice(0, 10);
  const number = (n) => n.toLocaleString("vi-VN");
  const transfer = o.method === "Chuyển khoản";
  const cash = transfer ? o.total : (o.cash ?? o.total);
  const summary = (label, n) => `<div><b>${label}</b><b>${number(n)}</b></div>`;
  const html = `<div id="receipt">
    <div class="billBrand">
      <strong>${esc(c.tenQuan || "Lumi Coffee")}</strong>
      ${line(c.diaChi)}${c.dienThoai ? line("SĐT: " + c.dienThoai) : ""}
    </div>
    <div class="billTitle">
      <h2>HOÁ ĐƠN THANH TOÁN</h2>
      <div>Số : HD${day.replaceAll("/", "")}-${String(o.id).padStart(4, "0")}</div>
      <strong>Ngày: ${day}</strong>
    </div>
    ${o.stage === 4 ? '<div class="cancelled">ĐÃ HỦY' + line(o.reason) + "</div>" : ""}
    <div>Giờ vào: ${o.startedAt ? stamp(o.startedAt) : "—"}</div>
    <div>Giờ ra: ${paid}</div>
    <div>Bàn: ${seat(o)}</div>
    <div>Khách hàng: Khách lẻ</div>
    <div>Thu ngân: Thu ngân</div>
    <table aria-label="Chi tiết đơn hàng">
      <thead><tr><th>Tên hàng</th><th>Đ.giá</th><th>SL</th><th>TT</th></tr></thead>
      <tbody>${o.lines.map((l) => `<tr><td>${esc(l.name)}${l.note ? "<small>" + esc(l.note) + "</small>" : ""}</td><td>${number(l.price)}</td><td>${l.qty}</td><td>${number(l.price * l.qty)}</td></tr>`).join("")}</tbody>
    </table>
    <div class="sums">
      ${summary("Tổng thành tiền", o.total)}
      ${summary("Tổng cộng", o.total)}
      ${summary("Tiền khách trả", cash)}
      ${summary("Tiền thừa", cash - o.total)}
    </div>
    ${transfer ? line("Chuyển khoản: " + o.ref) : ""}
    <footer>
      ${c.tenWifi && c.matKhauWifi?.trim() ? `<div class="wifi"><div>Wi-Fi: <b>${esc(c.tenWifi)}</b></div><div>Mật khẩu: <b>${esc(c.matKhauWifi)}</b></div></div>` : ""}
      ${line(c.loiCamOn)}${line(c.dongThem)}
    </footer>
  </div>`;
  modal(
    html +
      (o.stage === 0 && o.table
        ? '<p class="give">Trao thẻ số ' + esc(o.table) + " cho khách</p>"
        : "") +
      btn("print", "In hóa đơn", "primary") +
      btn("close", "Xong"),
  );
}
async function historyList() {
  modal(
    '<h2>Doanh thu</h2><label>Ngày bán<input type="date"></label><div id="sales" aria-live="polite"></div>',
  );
  const inp = $("dialog input"),
    sales = $("#sales");
  inp.value = new Date().toLocaleDateString("sv-SE", {
    timeZone,
  });
  inp.onchange = async () => {
    if (!inp.value) {
      sales.textContent = "Chọn ngày bán.";
      return;
    }
    sales.textContent = "Đang tải…";
    const report = await api("revenue?day=" + encodeURIComponent(inp.value));
    if (report.day !== inp.value) return;
    sales.innerHTML =
      "<h2>" +
      money(report.total) +
      " · " +
      report.count +
      " đơn</h2>" +
      '<div class="row">Tiền mặt<b>' +
      money(report.cash) +
      "</b></div>" +
      '<div class="row">Chuyển khoản<b>' +
      money(report.transfer) +
      "</b></div>" +
      (report.orders
        .map((o) =>
          btn(
            "bill",
            "#" +
              o.id +
              "　" +
              date(o.created) +
              " · " +
              seat(o) +
              "　" +
              o.method +
              "　" +
              money(o.total),
            "line",
          ),
        )
        .join("") || "<p>Chưa có đơn đã thu trong ngày.</p>");
    sales
      .querySelectorAll("[data-a=bill]")
      .forEach((el, i) => (el.onclick = () => receipt(report.orders[i])));
  };
  await inp.onchange();
}
function shopForm() {
  const c = receiptConfig;
  form(
    '<h2>Cài đặt quầy</h2><div class="shopFields">' +
      field("Tên quán", "tenQuan", c.tenQuan, "required maxlength=80") +
      field(
        "Số thẻ bàn tối đa",
        "soBan",
        tableCount,
        "type=number min=1 max=999 required",
      ) +
      field("Địa chỉ", "diaChi", c.diaChi, "maxlength=180") +
      field("Điện thoại", "dienThoai", c.dienThoai, "type=tel maxlength=30") +
      field("Wi-Fi cho khách", "tenWifi", c.tenWifi, "maxlength=64") +
      field(
        "Mật khẩu Wi-Fi",
        "matKhauWifi",
        c.matKhauWifi,
        "maxlength=128 autocomplete=off",
      ) +
      field("Lời cảm ơn", "loiCamOn", c.loiCamOn, "maxlength=180") +
      field("Dòng cuối hóa đơn", "dongThem", c.dongThem, "maxlength=180") +
      "</div><small>Để trống mật khẩu để ẩn Wi-Fi trên hóa đơn. Thông tin mới áp dụng cả khi in lại.</small>",
    "Lưu cài đặt",
    async ({ soBan, ...hoaDon }) => {
      const saved = await api("shop", { soBan: Number(soBan), hoaDon });
      receiptConfig = saved.hoaDon;
      tableCount = saved.soBan;
      if (!editing) basket();
      dlg.close();
    },
  );
  dlg.insertAdjacentHTML(
    "beforeend",
    '<div class="localData"><div class="row"><h3>Dữ liệu quầy</h3>' +
      btn("backup", "Sao lưu dữ liệu", "move") +
      '</div><small id="backupStatus" role="status">' +
      (online
        ? "Lưu một bản chụp dữ liệu trong cùng cơ sở dữ liệu Turso."
        : "Bản sao lưu vào thư mục data/backups trên máy thu ngân. Chỉ bao gồm dữ liệu đã lưu.") +
      "</small></div>" +
      btn("password", "Đổi mật khẩu đăng nhập"),
  );
}
async function backupData(button) {
  const status = $("#backupStatus");
  if (!(await savedBasket())) return;
  button.disabled = true;
  status.textContent = "Đang sao lưu…";
  try {
    const { file, backupId } = await api("backup", {});
    status.textContent = backupId
      ? "Đã sao lưu trên Turso. Mã bản sao " + backupId
      : "Đã sao lưu vào data/" + file + ". Hãy giữ tệp này ở nơi riêng tư.";
  } catch (err) {
    status.textContent = "Chưa sao lưu được. " + err.message;
  } finally {
    button.disabled = false;
  }
}
function passwordForm() {
  form(
    "<h2>Đổi mật khẩu đăng nhập</h2>" +
      field(
        "Mật khẩu Lumi hiện tại",
        "current",
        "",
        "type=password required maxlength=128 autocomplete=current-password",
      ) +
      field(
        "Mật khẩu mới (ít nhất 10 ký tự)",
        "password",
        "",
        "type=password required minlength=10 maxlength=128 autocomplete=new-password",
      ) +
      field(
        "Nhập lại mật khẩu mới",
        "again",
        "",
        "type=password required minlength=10 maxlength=128 autocomplete=new-password",
      ) +
      "<small>Các phiên đăng nhập khác sẽ bị đăng xuất.</small>",
    "Đổi mật khẩu",
    async ({ current, password, again }) => {
      if (password !== again) throw Error("Hai mật khẩu mới chưa khớp.");
      await api("password", { current, password });
      modal("<h2>Đã đổi mật khẩu</h2>" + btn("close", "Xong", "primary"));
    },
  );
}
document.onclick = async (e) => {
  const action = e.target.closest("[data-a]")?.dataset.a;
  if (!action) return;
  const [a, k] = action.split(":");
  switch (a) {
    case "close":
      closeBox();
      break;
    case "manage":
    case "pos":
      if (a === "manage" && cart.length)
        return alert("Hoàn tất hoặc xóa đơn trước khi sửa menu.");
      editing = a === "manage";
      group = -1;
      render();
      break;
    case "g":
      group = +k;
      syncCategories();
      cards();
      break;
    case "new":
      edit();
      break;
    case "p":
      (editing ? edit : choose)(menu.find((p) => p.id === k));
      break;
    case "line":
      choose(
        menu.find((p) => p.id === cart[k].id),
        +k,
      );
      break;
    case "retry":
      saveBasket();
      break;
    case "getLatest":
      if (
        confirm("Bỏ các thay đổi chưa lưu trên cửa sổ này và tải lại quầy?")
      ) {
        dirty = false;
        location.reload();
      }
      break;
    case "mode":
      mode = k;
      if (mode === "Mang đi") table = "";
      if (cart.length) saveBasket();
      basket();
      break;
    case "plus":
      if (cart[k].qty >= 99) return;
      cart[k].qty++;
      saveBasket();
      basket();
      break;
    case "minus":
      if (!--cart[k].qty) cart.splice(k, 1);
      saveBasket();
      basket();
      break;
    case "reset":
      if (confirm("Xóa đơn hiện tại?")) {
        cart = [];
        table = "";
        ref = null;
        saveBasket();
        basket();
      }
      break;
    case "checkout":
      if (cart.length) await checkout("Tiền mặt");
      break;
    case "pay":
      await checkout(k);
      break;
    case "print":
      window.print();
      break;
    case "orders":
      orders();
      break;
    case "history":
      historyList();
      break;
    case "toMenu":
      main.classList.remove("reviewOrder");
      $(".jumpOrder").focus({ preventScroll: true });
      window.scrollTo(0, 0);
      break;
    case "basket":
      if (online && window.matchMedia("(max-width: 999px)").matches) {
        main.classList.add("reviewOrder");
        $(".toMenu").focus({ preventScroll: true });
        window.scrollTo(0, 0);
        break;
      }
      $("aside").scrollIntoView();
      break;
    case "shop":
      if (await savedBasket()) shopForm();
      break;
    case "backup":
      await backupData(e.target.closest("button"));
      break;
    case "password":
      passwordForm();
      break;
    case "settings":
      bankForm();
      break;
    case "out":
      if (
        (await savedBasket()) &&
        (!cart.length || confirm("Đơn nháp đã được lưu. Đăng xuất khỏi quầy?"))
      ) {
        await api("logout", {});
        location.reload();
      }
  }
};
async function orders(filter = -1, search = "") {
  const all = await api("history");
  modal(
    '<div id="board"><h1>Đơn hàng</h1><input id="lookup" placeholder="Tìm mã đơn hoặc số thẻ"><nav></nav><div id="tickets"></div></div>',
  );
  const input = $("#lookup");
  input.value = search;
  function paint() {
    const match = (o) => (filter === -1 ? o.stage < 3 : o.stage === filter);
    const rows = all.filter(
      (o) =>
        match(o) &&
        norm("#" + o.id + " " + seat(o)).includes(norm(input.value.trim())),
    );
    if (filter < 3) rows.reverse();
    $("#board nav").innerHTML = ["Cần xử lý", ...stages]
      .map((name, i) =>
        btn(
          "filter:" + i,
          name +
            " (" +
            all.filter((o) => (i === 0 ? o.stage < 3 : o.stage === i - 1))
              .length +
            ")",
          filter === i - 1 ? "on" : "",
        ),
      )
      .join("");
    document.querySelectorAll("#board nav button").forEach(
      (el, i) =>
        (el.onclick = () => {
          filter = i - 1;
          paint();
        }),
    );
    $("#tickets").innerHTML =
      rows
        .map(
          (o) =>
            '<section class="ticket s' +
            o.stage +
            '"><div class="row"><h2>#' +
            o.id +
            " · " +
            seat(o) +
            "</h2><b>" +
            stages[o.stage] +
            "</b></div><small>" +
            date(o.created) +
            " · " +
            o.method +
            "</small>" +
            lines(o) +
            (o.stage === 4 ? "<p>Đã hủy · " + esc(o.reason) + "</p>" : "") +
            '<div class="row">' +
            btn("reprint:" + o.id, "Hóa đơn") +
            (o.mode === "Tại quán" && o.stage < 3
              ? btn("move:" + o.id, "Đổi thẻ", "move")
              : "") +
            (o.stage < 4 ? btn("void:" + o.id, "Hủy đơn", "red") : "") +
            "</div>" +
            (o.stage > 0 && o.stage < 4
              ? btn("back:" + o.id, "← " + stages[o.stage - 1])
              : "") +
            (o.stage < 3
              ? btn(
                  "next:" + o.id,
                  ["Bắt đầu làm", "Đã chuẩn bị", "Xác nhận đã giao"][o.stage],
                  "primary",
                )
              : "") +
            "</section>",
        )
        .join("") || "<p>Không có đơn phù hợp.</p>";
  }
  input.oninput = paint;
  $("#tickets").onclick = async (e) => {
    const el = e.target.closest("button");
    if (!el) return;
    const [a, id] = el.dataset.a.split(":");
    const o = all.find((x) => x.id === +id);
    if (a === "reprint") return receipt(o);
    if (a === "move") {
      form(
        "<h2>Đổi thẻ · Đơn #" +
          o.id +
          "</h2><p>Hiện tại · " +
          seat(o) +
          "</p>" +
          tableFields(o.table ?? "", "move") +
          btn("cancelMove", "Quay lại"),
        "Lưu thẻ",
        async (d) => {
          await api("table", {
            id: o.id,
            previous: o.table,
            table: d.customTable,
          });
          await orders(filter, "");
        },
      );
      bindTable(() => {}, "move");
      $("[data-a=cancelMove]").onclick = () => orders(filter, input.value);
      $("#movecustomTable").select();
      return;
    }
    let reason = "";
    if (a === "void") {
      reason = prompt(
        "Hủy đơn #" +
          id +
          " sẽ trừ " +
          money(o.total) +
          " khỏi doanh thu. Tiền không tự hoàn. Nhập lý do hủy (tối đa 150 ký tự):",
      )?.trim();
      if (
        !reason ||
        !confirm("Xác nhận hủy đơn #" + id + "? Không thể hoàn tác.")
      )
        return;
    }
    el.disabled = true;
    try {
      await api("stage", {
        id: o.id,
        from: o.stage,
        to: a === "void" ? 4 : o.stage + (a === "next" ? 1 : -1),
        reason,
      });
      await orders(filter, input.value);
    } finally {
      el.disabled = false;
    }
  };
  paint();
}

start();
