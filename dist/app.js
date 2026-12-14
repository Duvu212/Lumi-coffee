let startedAt,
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
const img = (p) =>
  '<img alt="" src="/assets/' +
  p.photo +
  (typeof p.photo === "number" ? ".webp" : "") +
  '">';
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
  ref,
  guestPort;
async function api(path, values) {
  const r = await fetch(
    "/api/" + path,
    values
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
        }
      : {},
  );
  const result = await r.json();
  if (!r.ok) throw Error(result.error);
  return result;
}
window.onunhandledrejection = (e) => alert(e.reason.message);
function modal(html) {
  dlg.innerHTML = btn("close", "×", "close") + html;
  if (!dlg.open) dlg.showModal();
}
function form(html, save, fn) {
  modal(
    "<form>" + html + '<button class="primary">' + save + "</button></form>",
  );
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    await fn(data(e.target));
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
  const s = await api("state");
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
  guestPort = s.guest;
  render();
}
function render() {
  head.innerHTML =
    logo +
    btn("pos", "Bán hàng", editing ? "" : "on") +
    btn("orders", "Đơn hàng") +
    btn("manage", "Thực đơn", editing ? "on" : "") +
    btn("history", "Doanh thu") +
    btn("settings", "Ngân hàng") +
    "<span></span>" +
    btn("display", "▣　Màn hình khách ↗", "gold") +
    btn("out", "Đăng xuất");
  main.innerHTML =
    '<section><div class="row"><h1>' +
    (editing ? "Quản lý thực đơn" : "Chọn món") +
    '</h1><input id="search" placeholder="Tìm tên món…">' +
    (editing ? btn("new", "＋ Thêm món", "dark") : "") +
    "</div><nav>" +
    ["Tất cả", ...groups]
      .map((g, i) => btn("g:" + (i - 1), g, i - 1 === group ? "on" : ""))
      .join("") +
    '</nav><div class="grid"></div></section>' +
    (editing ? "" : "<aside></aside>");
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
function tableFields(current, prefix = "") {
  return `<label class="tableFields">Số thẻ bàn · 1–${tableCount}
 <input id="${prefix}customTable" name="customTable" inputmode="numeric" maxlength="2" pattern="[0-9]{1,2}" autocomplete="off" required placeholder="Nhập số trên thẻ" value="${esc(current)}"></label>`;
}
function bindTable(change, prefix = "") {
  const entry = $("#" + prefix + "customTable");
  entry.oninput = () => {
    entry.setCustomValidity(
      !entry.value ||
        (/^[0-9]{1,2}$/.test(entry.value) &&
          +entry.value > 0 &&
          +entry.value <= tableCount)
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
    "</div><nav>" +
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
  if ($("#customTable")) bindTable((v) => (table = v));
}
function choose(p) {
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
                (!i ? "checked" : "") +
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
            '">' +
            esc(t.name) +
            "　+" +
            money(t.price) +
            "</label>",
        )
        .join("") +
      field(
        "Ghi chú pha chế",
        "note",
        "",
        'maxlength=100 placeholder="Ít đá, ít đường…"',
      ) +
      field("Số lượng", "qty", 1, "type=number min=1 max=99 required") +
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
    $("form button").textContent = "Thêm vào đơn　" + money(l.qty * l.price);
  };
  f.oninput();
  f.onsubmit = (e) => {
    e.preventDefault();
    if (!cart.length) startedAt = Date.now();
    cart.push(line());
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
let pending = false,
  seq = 0;
dlg.oncancel = (e) => {
  e.preventDefault();
  closeBox();
};
function closeBox() {
  seq++;
  if (pending) {
    pending = false;
    api("clear", {});
  }
  dlg.close();
}
async function checkout(method) {
  if (
    mode === "Tại quán" &&
    (!/^[0-9]{1,2}$/.test(table) || +table < 1 || +table > tableCount)
  ) {
    $("#customTable").focus();
    return alert(
      "Nhập số thẻ từ 1 đến " + tableCount + " trước khi thanh toán.",
    );
  }
  const id = ++seq;
  ref ??=
    "LUMI" + crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
  const b = { lines: cart, total: sum(), ref, method, mode, table, startedAt };
  const o = await api("show", b);
  if (id !== seq) return;
  pending = true;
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
      (o.qr
        ? qr(o) + "<p>Kiểm tra báo có trên ứng dụng ngân hàng.</p>"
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
    const el = e.currentTarget;
    el.disabled = true;
    try {
      const sale = await api("pay", { ...b, cash: cash ? +cash.value : null });
      pending = false;
      cart = [];
      table = "";
      ref = null;
      mode = "Tại quán";
      basket();
      receipt(sale);
    } finally {
      el.disabled = false;
    }
  };
}
const date = (t) => new Date(t).toLocaleString("vi-VN");
function receipt(o) {
  const c = receiptConfig;
  const line = (v) => (v ? "<div>" + esc(v) + "</div>" : "");
  const pad = (n) => String(n).padStart(2, "0");
  function stamp(ms) {
    const d = new Date(ms);
    return (
      pad(d.getDate()) +
      "/" +
      pad(d.getMonth() + 1) +
      "/" +
      d.getFullYear() +
      " " +
      pad(d.getHours()) +
      ":" +
      pad(d.getMinutes())
    );
  }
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
  const list = await api("history");
  modal('<h2>Doanh thu</h2><input type=date><div id="sales"></div>');
  const inp = $("dialog input");
  const day = (t) => new Date(t).toLocaleDateString("sv-SE");
  inp.value = day(Date.now());
  inp.onchange = () => {
    const rows = list.filter(
      (o) => day(o.created) === inp.value && o.stage !== 4,
    );
    $("#sales").innerHTML =
      "<h2>" +
      money(rows.reduce((a, o) => a + o.total, 0)) +
      " · " +
      rows.length +
      " đơn</h2>" +
      rows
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
        .join("");
    document
      .querySelectorAll("[data-a=bill]")
      .forEach((el, i) => (el.onclick = () => receipt(rows[i])));
  };
  inp.onchange();
}
document.onclick = async (e) => {
  const action = e.target.closest("[data-a]")?.dataset.a;
  if (!action) return;
  const [a, k] = action.split(":");
  switch (a) {
    case "close":
      closeBox();
      break;
    case "display":
      window.open(
        "http://127.0.0.1:" + guestPort,
        "LumiGuest",
        "popup,width=1150,height=780",
      );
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
      render();
      break;
    case "new":
      edit();
      break;
    case "p":
      (editing ? edit : choose)(menu.find((p) => p.id === k));
      break;
    case "mode":
      mode = k;
      basket();
      break;
    case "plus":
      if (cart[k].qty < 99) cart[k].qty++;
      basket();
      break;
    case "minus":
      if (!--cart[k].qty) cart.splice(k, 1);
      basket();
      break;
    case "reset":
      if (confirm("Xóa đơn hiện tại?")) {
        cart = [];
        table = "";
        ref = null;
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
      if (!cart.length || confirm("Bỏ đơn chưa thu và đăng xuất?")) {
        await api("logout", {});
        location.reload();
      }
  }
};
let page = 0,
  last = "",
  tick = 0;
async function display() {
  try {
    const r = await fetch("/display", { signal: AbortSignal.timeout(3000) });
    const { order: o, menu: m } = await r.json();
    const pages = groups.flatMap((name, i) => {
      const ps = m.filter((p) => p.group === i);
      const size = ps.length === 9 ? 5 : 8;
      return Array.from({ length: Math.ceil(ps.length / size) }, (_, j) => ({
        name,
        ps: ps.slice(j * size, j * size + size),
      }));
    });
    if (++tick % 12 === 0) page++;
    const slide = pages[page % pages.length];
    const key = JSON.stringify(o || slide);
    if (key !== last) {
      last = key;
      head.innerHTML =
        logo +
        "<span></span>" +
        (o ? "Đơn của bạn" : esc(slide?.name || "Lumi Coffee"));
      main.innerHTML = o
        ? "<section><h1>" +
          seat(o) +
          "</h1>" +
          lines(o) +
          "</section><section><h2>" +
          o.method +
          "</h2>" +
          qr(o) +
          "<h1>" +
          money(o.total) +
          "</h1></section>"
        : '<div class="grid">' +
          (slide?.ps || [])
            .map(
              (p) =>
                '<div class="card">' +
                img(p) +
                (p.hit ? "<i>Bán chạy</i>" : "") +
                "<strong>" +
                esc(p.name) +
                "</strong><b>" +
                money(p.price) +
                "</b><small>" +
                esc(p.options.replaceAll(",", " / ")) +
                "</small></div>",
            )
            .join("") +
          "</div>";
      if (o) draw(o);
    }
  } catch {
    last = "";
    main.textContent = "Đang kết nối lại…";
  }
  setTimeout(display, 900);
}
if (document.body.className === "guest") {
  document.title = "Lumi • Menu";
  display();
} else if (document.body.classList.contains("site")) openCafe();
else start();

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

// Trang khách đọc cùng danh sách món với quầy. Chỉ lưu mã món yêu thích trên thiết bị.
async function openCafe() {
  document.title = "Lumi Coffee · Thực đơn";
  main.innerHTML = '<p role="status">Đang tải thực đơn…</p>';
  let catalog;
  try {
    const response = await fetch("/catalog.json");
    if (!response.ok) throw Error();
    catalog = await response.json();
  } catch {
    main.innerHTML =
      '<p role="alert">Chưa tải được thực đơn.</p><button type="button">Thử lại</button>';
    main.querySelector("button").onclick = openCafe;
    return;
  }
  const { menu: items, shop } = catalog;
  const title = shop.tenQuan || "Lumi Coffee";
  const paths = {
    heart:
      "M20.8 4.8a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z",
    search: "M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-2 6 6 6",
    down: "M12 3v17m-7-7 7 7 7-7",
    up: "M12 21V4m-7 7 7-7 7 7",
    left: "M20 12H4m7-7-7 7 7 7",
    right: "M4 12h16m-7-7 7 7-7 7",
    close: "M5 5l14 14M5 19 19 5",
    pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  };
  const icon = (k) =>
    `<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="${paths[k]}"/></svg>`;
  const key = "lumi.favourites";
  let liked = new Set();
  try {
    const ids = JSON.parse(localStorage.getItem(key) || "[]");
    liked = new Set(items.filter((p) => ids.includes(p.id)).map((p) => p.id));
  } catch {}
  let groupId = -1,
    onlySaved = false,
    index = 0;
  const featured = [
    ...items.filter((p) => p.hit),
    ...items.filter((p) => !p.hit && p.group < 4),
  ].slice(0, 5);
  const photo = (p) =>
    "/assets/" + (typeof p.photo === "number" ? p.photo + ".webp" : p.photo);
  const address = shop.diaChi?.trim(),
    hours = shop.gioMoCua?.trim(),
    phone = shop.dienThoai?.trim();
  const directions = address
    ? "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent(address)
    : "";
  const mark =
    '<img width="100" height="51" src="/assets/lumi.png" alt="Lumi Coffee">';
  head.innerHTML = `<a class="skip" href="#menu">Đến thực đơn</a><div class="wrap bar">
  <a href="#home" aria-label="Lumi Coffee, trang chủ">${mark}</a>
  <nav aria-label="Điều hướng chính"><a href="#home">Trang chủ</a><a href="#menu">Menu</a><a href="#visit">Ghé Lumi</a></nav>
  <button id="saved" aria-pressed="false">${icon("heart")}<span>Đã lưu</span><b></b></button></div>`;
  main.innerHTML = `
 <section id="home" tabindex="-1" class="welcome"><div class="wrap intro">
  <div class="pitch"><p class="overline">Cà phê &nbsp; / &nbsp; Trà &nbsp; / &nbsp; Bánh</p>
   <h1>${title === "Lumi Coffee" ? "Lumi <em>Coffee</em>" : esc(title)}</h1>
   <p>Một góc yên tĩnh để tập trung, một bàn dài để bạn bè gặp nhau. Hôm nay bạn uống gì?</p>
   <a class="cta" href="#menu">Xem menu ${icon("down")}</a>
  </div>
  <div class="spot" role="group" aria-label="Món gợi ý">
   <div class="arch"><img id="heroPhoto" fetchpriority="high" width="448" height="380" alt=""></div>
   <div class="spotControls">${featured.length > 1 ? '<button id="prev" aria-label="Món trước">' + icon("left") + "</button>" : ""}
   <div id="feature" aria-live="polite"></div>
   ${featured.length > 1 ? '<button id="next" aria-label="Món tiếp theo">' + icon("right") + "</button>" : ""}</div>
  </div>
 </div></section>
 <section class="wrap listing" id="menu" tabindex="-1">
   <div class="menuHead"><h2>Thực đơn</h2><label class="find">${icon("search")}<input type="search" id="query" aria-label="Tìm món" placeholder="Tìm món bạn thích…" maxlength="80"></label></div>
   <div class="categories" role="group" aria-label="Nhóm món">${["Tất cả", ...groups].map((g, i) => `<button data-group="${i - 1}" aria-pressed="${!i}">${g}</button>`).join("")}</div>
   <div id="match" role="status"></div><div class="products"></div>
 </section>
 <section id="visit" tabindex="-1"><div class="wrap visitInner">
  <div><h2>Ghé Lumi</h2><p>Chọn món và thanh toán tại quầy. Bạn có thể ngồi lại hoặc mang đi.</p></div>
  <div class="contacts">
   ${address ? `<div>${esc(address)}</div>` : ""}
   ${hours ? `<div>Giờ mở cửa · ${esc(hours)}</div>` : ""}
   ${phone ? `<a href="tel:${phone.replace(/[^0-9+]/g, "")}">${esc(phone)}</a>` : ""}
   ${address ? `<a class="cta" href="${directions}" target="_blank" rel="noopener noreferrer">${icon("pin")} Chỉ đường</a>` : ""}
  </div>
  <a href="#home" class="toTop" aria-label="Về đầu trang">${icon("up")}</a>
 </div></section>`;
  const saved = $("#saved"),
    query = $("#query"),
    grid = $(".products"),
    match = $("#match");
  function feature(step) {
    if (!featured.length) {
      $("#heroPhoto").src = "/assets/34.webp";
      $(".spotControls").hidden = true;
      return;
    }
    index = (index + step + featured.length) % featured.length;
    const p = featured[index];
    $("#heroPhoto").src = photo(p);
    $("#heroPhoto").alt = p.name;
    $("#feature").textContent = p.name + " · " + money(p.price);
  }
  feature(0);
  if ($("#next")) {
    $("#prev").onclick = () => feature(-1);
    $("#next").onclick = () => feature(1);
  }
  function stats() {
    saved.querySelector("b").textContent = liked.size;
    saved.setAttribute(
      "aria-label",
      (onlySaved ? "Hiện tất cả món" : "Xem món đã lưu") +
        ", " +
        liked.size +
        " món",
    );
    saved.setAttribute("aria-pressed", onlySaved);
  }
  function toggleLike(p) {
    if (liked.has(p.id)) liked.delete(p.id);
    else liked.add(p.id);
    try {
      localStorage.setItem(key, JSON.stringify([...liked]));
    } catch {}
    stats();
  }
  function drawList() {
    stats();
    const term = norm(query.value.trim());
    const visible = items.filter(
      (p) =>
        (!onlySaved || liked.has(p.id)) &&
        (groupId === -1 || p.group === groupId) &&
        norm(p.name + " " + p.options).includes(term),
    );
    const filtered = onlySaved || term || groupId !== -1;
    match.textContent = onlySaved
      ? "Đã lưu · " + visible.length + " món"
      : filtered
        ? visible.length + " món"
        : "";
    grid.innerHTML =
      visible
        .map(
          (p) => `<article class="product">
    <button class="details" data-item="${p.id}" aria-label="Xem ${esc(p.name)}, ${money(p.price)}">
      <img src="${photo(p)}" loading="lazy" alt="" width="448" height="380">
      ${p.hit ? '<span class="best">Bán chạy</span>' : ""}
      <span class="productName">${esc(p.name)}</span><b>${money(p.price)}</b>
    </button>
    <button class="like" data-like="${p.id}" aria-label="Lưu ${esc(p.name)}" aria-pressed="${liked.has(p.id)}">${icon("heart")}</button></article>`,
        )
        .join("") ||
      `<div class="empty"><p>${!items.length ? "Quán đang cập nhật thực đơn." : onlySaved && !liked.size ? "Bạn chưa lưu món nào. Nhấn hình trái tim trên món bạn thích." : "Không tìm thấy món phù hợp."}</p>${filtered ? '<button class="cta">Xem tất cả món</button>' : ""}</div>`;
    if ($(".empty button"))
      $(".empty button").onclick = () => {
        reset();
        query.focus();
      };
  }
  function select(id) {
    groupId = id;
    for (const el of document.querySelectorAll("[data-group]"))
      el.setAttribute("aria-pressed", Number(el.dataset.group) === id);
    drawList();
  }
  function reset(savedOnly = false) {
    onlySaved = savedOnly;
    query.value = "";
    select(-1);
  }
  function goMenu() {
    location.hash = "menu";
    $("#menu").focus();
    $("#menu").scrollIntoView();
  }
  saved.onclick = () => {
    reset(!onlySaved);
    goMenu();
  };
  $(".categories").onclick = (e) => {
    if (e.target.dataset.group) select(+e.target.dataset.group);
  };
  query.oninput = drawList;
  for (const a of document.querySelectorAll('a[href="#menu"]'))
    a.onclick = () => reset();
  grid.onclick = (e) => {
    const el = e.target.closest("button");
    if (!el) return;
    const p = items.find((v) => v.id === (el.dataset.like || el.dataset.item));
    if (!p) return;
    if (el.dataset.like) {
      toggleLike(p);
      if (onlySaved) {
        drawList();
        (grid.querySelector("button") || query).focus();
      } else el.setAttribute("aria-pressed", liked.has(p.id));
      return;
    }
    const variants = p.options
      ? p.options
          .split(",")
          .map((v) => {
            const extra = v.match(/\+(\d+)$/);
            return `<li>${esc(v.replace(/\s*\+\d+$/, ""))}<b>${money(p.price + Number(extra?.[1] || 0))}</b></li>`;
          })
          .join("")
      : "";
    dlg.setAttribute("aria-labelledby", "dishTitle");
    dlg.innerHTML = `<button id="dismiss" aria-label="Đóng chi tiết">${icon("close")}</button>
    <img src="${photo(p)}" alt=""><div class="dishBody"><p>${groups[p.group]}</p>
    <h2 id="dishTitle">${esc(p.name)}</h2><strong>${money(p.price)}</strong>
    ${variants ? "<ul>" + variants + "</ul>" : ""}
    <p>Gọi món tại quầy Lumi Coffee.</p></div>`;
    $("#dismiss").onclick = () => dlg.close();
    dlg.showModal();
  };
  drawList();
  if (["#visit", "#home", "#menu"].includes(location.hash))
    $(location.hash).scrollIntoView();
}
