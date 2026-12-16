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
// Trên Vercel, khách dùng thử ở trang chính. Quầy thật dùng đường dẫn riêng.
const params = new URLSearchParams(location.search);
const demo =
  params.has("demo") ||
  (location.hostname.endsWith(".vercel.app") && !params.has("quay"));

let sampleMenu, trialDB, temporaryTrial, trialID;

function sampleCounter() {
  const items = structuredClone(sampleMenu);
  const now = Date.now();
  const dayStart = Date.parse(
    new Date(now).toLocaleDateString("sv-SE", { timeZone }) + "T00:00:00+07:00",
  );
  function example(id, index, qty, table, method, stage, minutes) {
    const item = items[index];
    const created = Math.max(dayStart, now - minutes * 60000);
    return {
      id,
      ref: "MAU" + id,
      stage,
      method,
      table,
      mode: table ? "Tại quán" : "Mang đi",
      created,
      startedAt: Math.max(dayStart, created - 40000),
      total: item.price * qty,
      cash: method === "Tiền mặt" ? item.price * qty : null,
      lines: [
        {
          id: item.id,
          name: item.name,
          price: item.price,
          qty,
          variant: 0,
          extras: [],
          note: "",
        },
      ],
    };
  }
  return {
    id: crypto.randomUUID(),
    menu: items,
    version: 0,
    draft: null,
    soBan: 50,
    hoaDon: {
      tenQuan: "Lumi Coffee",
      diaChi: "",
      dienThoai: "",
      tenWifi: "Lumi Demo",
      matKhauWifi: "wifi-mau",
      loiCamOn: "Xin cám ơn, hẹn gặp lại quý khách!",
      dongThem: "",
    },
    sales: [
      example(3, 9, 1, null, "Tiền mặt", 0, 2),
      example(2, 3, 2, "21", "Chuyển khoản", 1, 5),
      example(1, 16, 1, "12", "Tiền mặt", 3, 15),
    ],
  };
}

async function openTrial() {
  // Không gửi cookie phiên quản trị và chỉ đọc dữ liệu mẫu công khai.
  const r = await fetch("/api/demo", { credentials: "omit" });
  if (!r.ok) throw Error("Chưa tải được thực đơn mẫu. Hãy thử lại.");
  sampleMenu = await r.json();
  try {
    trialDB = await new Promise((resolve, reject) => {
      const request = indexedDB.open("lumi-coffee-demo", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("counter");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    trialDB.onversionchange = () => trialDB.close();
  } catch {
    // Trình duyệt chặn lưu trữ. Hiển thị rõ chế độ tạm trên thanh điều hướng.
    temporaryTrial = sampleCounter();
  }
}

// Giao dịch đọc và ghi nối tiếp giữa các tab. Chỉ báo lưu xong sau oncomplete.
async function trialRequest(path, values) {
  if (path === "state") await openTrial();
  const body = structuredClone(values);
  function apply(current) {
    if (path !== "state" && current?.id !== trialID)
      conflict("Dữ liệu mẫu đã được đặt lại. Tải lại quầy để tiếp tục.");
    const db = !current || path === "restart" ? sampleCounter() : current;
    const result = path === "restart" ? {} : trialAction(db, path, body);
    return { db, result };
  }
  if (temporaryTrial) {
    const { db, result } = apply(structuredClone(temporaryTrial));
    temporaryTrial = db;
    return structuredClone(result);
  }
  return new Promise((resolve, reject) => {
    const tx = trialDB.transaction("counter", "readwrite");
    const store = tx.objectStore("counter");
    const read = store.get("current");
    let response;
    tx.onabort = () =>
      reject(
        Error(
          "Chưa thể lưu vào trình duyệt. Kiểm tra dung lượng và quyền lưu dữ liệu.",
        ),
      );
    tx.oncomplete = () => resolve(response);
    read.onsuccess = () => {
      try {
        const { db, result } = apply(read.result);
        if (!read.result || (body && path !== "show")) store.put(db, "current");
        response = result;
      } catch (error) {
        reject(error);
        tx.abort();
      }
    };
  });
}

function conflict(message = "Đơn đã thay đổi ở tab khác. Hãy tải lại quầy.") {
  throw Object.assign(Error(message), { status: 409 });
}
function trialAction(db, path, b) {
  if (path === "state") {
    trialID = db.id;
    const { menu, draft, version, soBan, hoaDon } = db;
    return { menu, draft, version, soBan, hoaDon, bank: {} };
  }
  if (path === "history") return db.sales;
  if (path.startsWith("revenue?")) {
    const day = new URLSearchParams(path.split("?")[1]).get("day");
    const start = Date.parse(day + "T00:00:00+07:00");
    const orders = db.sales.filter(
      (o) =>
        o.stage !== 4 && o.created >= start && o.created < start + 86400000,
    );
    const total = orders.reduce((sum, o) => sum + o.total, 0);
    const cash = orders.reduce(
      (sum, o) => sum + (o.method === "Tiền mặt" ? o.total : 0),
      0,
    );
    return {
      day,
      orders,
      total,
      count: orders.length,
      cash,
      transfer: total - cash,
    };
  }

  function checkCard(value, except) {
    if (!/^\d{1,3}$/.test(value) || !+value || +value > db.soBan)
      throw Error("Nhập số thẻ từ 1 đến " + db.soBan + ".");
    const used = db.sales.find(
      (o) => o.id !== except && o.stage < 3 && o.table === String(+value),
    );
    if (used)
      throw Error("Thẻ " + value + " đang dùng cho đơn #" + used.id + ".");
    return String(+value);
  }
  if (path === "draft") {
    if (b.version !== db.version) conflict();
    let pending = null;
    if (b.draft) {
      const lines = b.draft.lines.map((line) => {
        const item = db.menu.find((p) => p.id === line.id && p.active);
        if (!item) conflict("Thực đơn đã đổi. Hãy tải lại quầy.");
        return makeLine(
          item,
          line.variant,
          line.extras,
          line.note,
          line.qty,
          db.menu,
        );
      });
      if (lines.reduce((sum, l) => sum + l.price * l.qty, 0) !== b.draft.total)
        conflict("Giá món đã thay đổi. Hãy tải lại quầy.");
      pending = {
        ...b.draft,
        lines,
        startedAt: db.draft?.startedAt || Date.now(),
      };
    }
    db.draft = pending;
    return { version: ++db.version };
  }
  if (path === "show" || path === "pay") {
    const order = db.draft;
    if (
      !order ||
      order.ref !== b.ref ||
      b.version !== db.version ||
      order.total !== b.total
    )
      conflict();
    const table = order.mode === "Tại quán" ? checkCard(order.table) : null;
    const sale = { ...order, table, method: b.method };
    if (path === "show") return sale;
    if (
      b.method === "Tiền mặt" &&
      (!Number.isSafeInteger(b.cash) || b.cash < sale.total)
    )
      throw Error("Chưa đủ tiền.");
    sale.cash = b.method === "Tiền mặt" ? b.cash : null;
    sale.id = (db.sales[0]?.id || 0) + 1;
    sale.created = Date.now();
    sale.stage = 0;
    db.sales.unshift(sale);
    db.draft = null;
    return { ...sale, version: ++db.version };
  }
  if (path === "stage" || path === "table") {
    const o = db.sales.find((s) => s.id === b.id);
    if (!o) conflict();
    if (path === "table") {
      if (o.stage >= 3 || !o.table || o.table !== b.previous) conflict();
      o.table = checkCard(b.table, o.id);
    } else {
      if (o.stage !== b.from || o.stage === 4) conflict();
      if (b.to === 4) {
        if (!b.reason?.trim() || b.reason.length > 150)
          throw Error("Nhập lý do hủy, tối đa 150 ký tự.");
        o.reason = b.reason.trim();
      } else {
        if (Math.abs(b.to - o.stage) !== 1 || b.to < 0 || b.to > 3) conflict();
        if (o.table && o.stage === 3) checkCard(o.table, o.id);
      }
      o.stage = b.to;
    }
    return {};
  }
  if (path === "edit") {
    if (db.draft) conflict("Hãy hoàn tất đơn nháp trước khi sửa thực đơn.");
    const old = db.menu.find((item) => item.id === b.id);
    if (b.id && !old) conflict();
    const item = {
      id: old?.id || crypto.randomUUID(),
      name: b.name.trim(),
      group: +b.group,
      price: +b.price,
      photo: +b.photo,
      options: b.options
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .join(","),
      hit: !!b.hit,
      active: !!b.active,
    };
    if (
      !item.name ||
      item.name.length > 70 ||
      !Number.isInteger(item.price) ||
      item.price < 1 ||
      item.price > 10000000
    )
      throw Error("Kiểm tra tên và giá món.");
    if (
      item.options &&
      (item.group === 4 ||
        !item.options.split(",").every((v) => /^[^+]+(\+\d{1,7})?$/.test(v)))
    )
      throw Error("Kiểm tra tùy chọn. Topping không có biến thể.");
    if (old) Object.assign(old, item);
    else db.menu.push(item);
    return db.menu;
  }
  if (path === "shop") {
    if (!b.hoaDon.tenQuan.trim()) throw Error("Nhập tên quán.");
    if (b.hoaDon.matKhauWifi.trim() && !b.hoaDon.tenWifi.trim())
      throw Error("Nhập tên Wi-Fi.");
    if (
      +db.draft?.table > b.soBan ||
      db.sales.some((o) => o.stage < 3 && +o.table > b.soBan)
    )
      throw Error("Còn đơn đang sử dụng thẻ lớn hơn giới hạn mới.");
    db.soBan = b.soBan;
    db.hoaDon = b.hoaDon;
    return b;
  }
  throw Error("Thao tác này không có trong bản dùng thử.");
}

async function api(path, values) {
  if (demo) return trialRequest(path, values);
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
  let s;
  try {
    s = await api("state");
  } catch (err) {
    main.className = "login";
    main.innerHTML =
      '<section class="unavailable"><h1>Lumi Coffee</h1><p role="alert">' +
      esc(err.message) +
      '</p><button class="primary">Thử lại</button>' +
      (!demo && location.hostname.endsWith(".vercel.app")
        ? '<a class="returnTrial" href="/">Mở quầy dùng thử</a>'
        : "") +
      "</section>";
    main.querySelector("button").onclick = () => location.reload();
    return;
  }
  online = demo || !!s.cloud;
  document.body.classList.toggle("trial", demo);
  if (demo) document.title = "Lumi Coffee · Quầy dùng thử";
  document.body.classList.toggle("online", online);
  if (!s.menu) {
    main.className = "login";
    main.innerHTML = `
      <div class="opening">
        <div class="scene">
          <div class="sunrise" aria-hidden="true"></div>
          <button type="button" id="cup" aria-expanded="false" aria-controls="credentials" aria-label="Mở nắp tách cà phê">
            <span class="steam" aria-hidden="true"><i></i><i></i><i></i></span>
            <span class="paper"><img src="/assets/lumi.png" alt="Lumi Coffee"></span>
            <span class="rim"></span><span class="lid"></span>
          </button>
          <div class="prompt">Nhấn để mở nắp tách cà phê</div>
        </div>
        <section id="credentials" inert aria-hidden="true">
          <button type="button" id="shut" aria-label="Đóng nắp tách cà phê">×</button>
          <div class="sign">LUMI COFFEE</div>
          <h1>${s.setup ? "Tạo Admin duy nhất" : "Đăng nhập tại quầy"}</h1>
          <form>
            ${field("Gmail", "email", "", "type=email autocomplete=username required")}
            ${field("Mật khẩu riêng của Lumi", "password", "", "type=password required maxlength=128 " + (s.setup ? 'autocomplete=new-password minlength=10 placeholder="Ít nhất 10 ký tự"' : "autocomplete=current-password"))}
            ${s.setup && online ? field("Mã tạo Admin từ Vercel", "setupKey", "", "type=password required minlength=20 maxlength=256 autocomplete=off") : ""}
            <div id="loginError" role="alert"></div>
            <button class="primary">${s.setup ? "Tạo tài khoản" : "Mở quầy"}</button>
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
        await api("login", data(login));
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
    (demo ? '<div class="trialBadge">Dùng thử</div>' : "") +
    btn("pos", "Bán hàng", editing ? "" : "on") +
    btn("orders", "Đơn hàng") +
    btn("manage", "Thực đơn", editing ? "on" : "") +
    btn("history", "Doanh thu") +
    (demo ? "" : btn("settings", "Ngân hàng")) +
    btn("shop", "Cài đặt") +
    "<span></span>" +
    (demo
      ? btn(
          "restart",
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5v6h6M3 11a9 9 0 1 1 2 7"/></svg>Khôi phục mẫu',
          "restart",
        )
      : btn("out", "Đăng xuất"));
  main.innerHTML =
    '<section><div class="row"><h1>' +
    (editing ? "Quản lý thực đơn" : "Chọn món") +
    '</h1><input id="search" type="search" aria-label="Tìm tên món" placeholder="Tìm tên món…">' +
    (editing ? btn("new", "＋ Thêm món", "dark") : "") +
    "</div>" +
    (demo
      ? '<div class="trialInfo">' +
        (temporaryTrial
          ? "Trình duyệt chặn lưu trữ. Dữ liệu tạm sẽ mất khi tải lại."
          : "Dữ liệu mẫu chỉ lưu trên trình duyệt này. Thanh toán được mô phỏng.") +
        "</div>"
      : "") +
    '<nav aria-label="Nhóm món">' +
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
  if (demo) {
    document
      .querySelectorAll("main section nav button")
      .forEach((el, i) =>
        el.setAttribute("aria-pressed", String(group === i - 1)),
      );
  }
  $("#search").oninput = cards;
  cards();
  if (!editing) basket();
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
  if (demo) {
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
function makeLine(p, variant, extras, note, qty, items) {
  const opt = p.options.split(",")[variant];
  const toppings = extras.map((id) =>
    items.find((t) => t.id === id && t.group === 4 && t.active),
  );
  if (opt === undefined || toppings.includes(undefined))
    conflict("Thực đơn đã đổi. Hãy tải lại quầy.");
  const price =
    p.price +
    Number(opt.match(/\+(\d+)$/)?.[1] || 0) +
    toppings.reduce((a, t) => a + t.price, 0);
  return {
    id: p.id,
    variant,
    qty,
    extras,
    note,
    price,
    name: [p.name, opt.replace(/\s*\+\d+$/, ""), ...toppings.map((t) => t.name)]
      .filter(Boolean)
      .join(" · "),
  };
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
    const d = data(f);
    return makeLine(
      p,
      +d.variant || 0,
      extras.filter((t) => d[t.id]).map((t) => t.id),
      d.note,
      +d.qty,
      menu,
    );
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
      (demo
        ? '<label>Ảnh món mẫu<select name="photo">' +
          [...sampleMenu, { photo: 34, name: "Ly Lumi Coffee" }]
            .map(
              (item) =>
                '<option value="' +
                item.photo +
                '"' +
                (item.photo === (p.photo || 34) ? " selected" : "") +
                ">" +
                esc(item.name) +
                "</option>",
            )
            .join("") +
          "</select></label>"
        : field(
            "Thay ảnh (tối đa 1,5 MB)",
            "file",
            "",
            'type=file accept="image/jpeg,image/webp,image/png"',
          )) +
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
      if (d.file?.size)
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
function qr(o) {
  if (!o.qr) return "";
  const b = o.bank;
  return (
    "<center><canvas></canvas><strong>" +
    esc(b.owner) +
    "</strong><p>" +
    esc(b.bank) +
    " · " +
    esc(b.account) +
    "</p>" +
    o.ref +
    "</center>"
  );
}
function draw(o) {
  if (!o.qr) return;
  const c = $("canvas");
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
      (demo
        ? '<p class="trialHint">Thanh toán thử · Không thu tiền thật.</p>'
        : "") +
      (demo && method === "Chuyển khoản"
        ? "<p>Giả lập giao dịch chuyển khoản " +
          money(o.total) +
          ". Không cần quét mã hay chuyển tiền.</p>"
        : o.qr
          ? qr(o) + "<p>Kiểm tra báo có trên ứng dụng ngân hàng.</p>"
          : field("Khách đưa (đ)", "cash", o.total, "type=number min=0") +
            '<h3 id="change"></h3>') +
      btn(
        "confirm",
        demo ? "Xác nhận thanh toán thử" : "Xác nhận đã nhận tiền",
        "primary",
      ),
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
    ${demo ? '<div class="cancelled">BẢN MẪU · KHÔNG THU TIỀN</div>' : ""}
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
    "<h2>Cài đặt quầy</h2>" +
      (demo
        ? '<p class="trialHint">Chỉ dùng thông tin mẫu. Mọi người dùng cùng trình duyệt đều xem được dữ liệu này.</p>'
        : "") +
      '<div class="shopFields">' +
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
  if (demo) return;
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
      if (demo) {
        document
          .querySelectorAll("main section nav button")
          .forEach((el, i) => {
            el.classList.toggle("on", group === i - 1);
            el.setAttribute("aria-pressed", String(group === i - 1));
          });
        cards();
      } else render();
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
    case "restart":
      if (!demo) return;
      modal(
        "<h2>Khôi phục dữ liệu mẫu?</h2><p>Đơn hàng, doanh thu, thực đơn và cài đặt dùng thử trên trình duyệt này sẽ trở về mẫu ban đầu. Thao tác này không thể hoàn tác.</p>" +
          btn("close", "Giữ dữ liệu") +
          btn("confirmRestart", "Khôi phục mẫu", "primary"),
      );
      break;
    case "confirmRestart":
      if (!demo) return;
      await pendingWrite;
      await api("restart", {});
      dirty = false;
      location.reload();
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
      if (demo) {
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
      form(
        "<h2>Tài khoản nhận tiền</h2>" +
          field("Ngân hàng", "bank", bank.bank) +
          field("BIN ngân hàng (6 chữ số)", "bin", bank.bin) +
          field("Số tài khoản", "account", bank.account) +
          field("Chủ tài khoản", "owner", bank.owner) +
          "<p>Quét thử và kiểm tra đúng người nhận trước khi bán.</p>",
        "Lưu thông tin",
        async (d) => {
          await api("bank", d);
          bank = d;
          dlg.close();
        },
      );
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
