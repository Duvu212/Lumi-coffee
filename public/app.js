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
const photoUrl = (p) =>
  "/assets/" + p.photo + (typeof p.photo === "number" ? ".webp" : "");
const img = (p) => '<img alt="" src="' + photoUrl(p) + '">';
const optionPrice = (p, option) =>
  p.price + Number(option.match(/\+(\d+)$/)?.[1] || 0);
const optionName = (option) => option.replace(/\s*\+\d+$/, "");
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
      <a class="browse-link" href="/lumi">Xem menu</a>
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
    btn("out", "Đăng xuất");
  main.innerHTML =
    '<section><div class="row"><h1>' +
    (editing ? "Quản lý thực đơn" : "Chọn món") +
    '</h1><input id="search" aria-label="Tìm tên món" placeholder="Tìm tên món…">' +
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
    const price = optionPrice(p, o) + ts.reduce((a, t) => a + t.price, 0);
    return {
      id: p.id,
      variant: v,
      qty: +d.qty,
      extras: ts.map((t) => t.id),
      note: d.note,
      price,
      name: [p.name, optionName(o), ...ts.map((t) => t.name)]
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
let seq = 0;
dlg.oncancel = (e) => {
  e.preventDefault();
  closeBox();
};
function closeBox() {
  seq++;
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

if (document.body.classList.contains("cafe")) initMenu();
else start();

// Thực đơn dành cho khách. Không đọc trạng thái đăng nhập hoặc giỏ của quầy.
function menuIcon(name) {
  const paths = {
    heart:
      "M20.8 4.8a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 1 0-7.8 7.8L12 21l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z",
    search: "M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-2 6 6 6",
    down: "M12 3v17m-7-7 7 7 7-7",
    up: "M12 21V4m-7 7 7-7 7 7",
    close: "M5 5l14 14M5 19 19 5",
    pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
    clock: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2",
    grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    coffee:
      "M3 8h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6ZM17 9h2a3 3 0 1 1 0 6h-2M6 3v2m4-3v3m4-2v2",
    fruit: "M4 10h16l-2 11H6zM7 10l-1-6H3m10 6a5 5 0 1 1 7 0M9 15l2 2m4-4v1",
    leaf: "M20 3c-4 4-12 0-15 7a7 7 0 0 0 8 10c8-2 9-12 7-17ZM3 22l12-12",
    pastry:
      "M4 11c0-3 2-5 5-5l1 10c-3 0-6-1-6-5ZM20 11c0-3-2-5-5-5l-1 10c3 0 6-1 6-5ZM9 6c0-2 6-2 6 0M10 16q2 2 4 0M4 10C1 12 1 17 4 20l3-4M20 10c3 2 3 7 0 10l-3-4",
    bowl: "M2 11h20c0 5-4 9-10 9S2 16 2 11ZM5 11a3 3 0 0 1 6 0m1 0a3 3 0 0 1 6 0M8 8a3 3 0 1 1 6-1m2 1 5-5",
    star: "m12 2 3 6.5 7 .9-5.2 5 1.3 7-6.1-3.5-6.1 3.5 1.3-7-5.2-5 7-.9Z",
  };
  return `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}

async function initMenu() {
  const saved = $("#saved"),
    query = $("#query"),
    grid = $(".products"),
    filters = $(".categories"),
    results = $("#results"),
    section = $("#menu");
  for (const spot of document.querySelectorAll("[data-icon]"))
    spot.innerHTML = menuIcon(spot.dataset.icon);
  const navLinks = head.querySelectorAll("nav a");
  function markSection() {
    const menuTop = section.getBoundingClientRect().top;
    const id =
      menuTop > innerHeight * 0.3
        ? "#home"
        : $("#visit").getBoundingClientRect().bottom <= innerHeight + 2 &&
            (location.hash === "#visit" || menuTop < 0)
          ? "#visit"
          : "#menu";
    for (const link of navLinks) {
      if (link.hash === id) {
        if (!link.hasAttribute("aria-current"))
          link.setAttribute("aria-current", "location");
      } else link.removeAttribute("aria-current");
    }
  }
  let catalog;
  try {
    const response = await fetch("/lumi/menu.json", { credentials: "omit" });
    if (!response.ok) throw Error();
    catalog = await response.json();
  } catch {
    results.innerHTML =
      'Chưa tải được thực đơn. <button class="cta">Thử lại</button>';
    results.querySelector("button").onclick = () => location.reload();
    return;
  }

  const { items, shop } = catalog;
  const address = shop.diaChi?.trim(),
    hours = shop.gioMoCua?.trim(),
    phone = shop.dienThoai?.trim();
  const number = phone?.replace(/[^\d+]/g, "");
  if (shop.tenQuan && shop.tenQuan !== "Lumi Coffee") {
    $("#shopName").textContent = shop.tenQuan;
    document.title = shop.tenQuan + " · Thực đơn";
  }
  $(".contact").innerHTML = [
    hours &&
      `<div>${menuIcon("clock")}<span>Giờ mở cửa · ${esc(hours)}</span></div>`,
    address && `<div>${menuIcon("pin")}<span>${esc(address)}</span></div>`,
    number && `<a href="tel:${number}">${esc(phone)}</a>`,
    address &&
      `<a class="cta" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(address)}" target="_blank" rel="noopener noreferrer">${menuIcon("pin")}Chỉ đường</a>`,
  ]
    .filter(Boolean)
    .join("");

  const key = "lumi.favourites";
  let liked = new Set();
  try {
    const ids = JSON.parse(localStorage.getItem(key) || "[]");
    if (Array.isArray(ids))
      liked = new Set(items.filter((p) => ids.includes(p.id)).map((p) => p.id));
  } catch {}
  let selected = -1,
    favourites = false;
  const icons = ["grid", "coffee", "fruit", "leaf", "pastry", "bowl"];
  filters.innerHTML = ["Tất cả", ...groups]
    .map((g, i) =>
      i && !items.some((p) => p.group === i - 1)
        ? ""
        : `<button data-filter="${i - 1}">${menuIcon(icons[i])}${esc(g)}</button>`,
    )
    .join("");
  saved.disabled = query.disabled = false;

  function updateSaved() {
    saved.querySelector("b").textContent = liked.size;
    saved.setAttribute("aria-label", `Yêu thích, ${liked.size} món`);
    saved.setAttribute("aria-pressed", favourites);
  }
  function toggle(p) {
    if (liked.has(p.id)) liked.delete(p.id);
    else liked.add(p.id);
    try {
      localStorage.setItem(key, JSON.stringify([...liked]));
    } catch {}
    updateSaved();
  }
  // Ưu tiên các món bán chạy và giới thiệu mỗi nhóm chính ở hàng đầu.
  const picks = items.filter((p) => p.hit);
  for (let i = 0; i < 4; i++) {
    if (picks.some((p) => p.group === i)) continue;
    const first = items.find((p) => p.group === i);
    if (first) picks.push(first);
  }
  const ordered = [...picks, ...items.filter((p) => !picks.includes(p))];
  function renderList() {
    updateSaved();
    for (const button of filters.querySelectorAll("button"))
      button.setAttribute(
        "aria-pressed",
        Number(button.dataset.filter) === selected,
      );
    const term = norm(query.value.trim());
    const visible = (selected === -1 ? ordered : items).filter(
      (p) =>
        (!favourites || liked.has(p.id)) &&
        (selected === -1 || p.group === selected) &&
        norm(p.name + " " + p.options).includes(term),
    );
    $("#menuHeading").textContent = favourites ? "Món yêu thích" : "Thực đơn";
    results.textContent =
      term || selected !== -1 || favourites
        ? `${visible.length} món${favourites ? " đã lưu" : ""}`
        : "";
    if (favourites && visible.length)
      results.insertAdjacentHTML(
        "beforeend",
        '<button class="resetFilter">Xem tất cả món</button>',
      );
    grid.innerHTML = visible
      .map(
        (p) => `<article class="product">
      <button class="viewDish" data-dish="${esc(p.id)}" aria-haspopup="dialog">
        <span class="thumb">
          <img loading="lazy" width="448" height="380" alt="" src="${esc(photoUrl(p))}">
          ${p.hit ? `<span class="best">${menuIcon("star")} Bán chạy</span>` : ""}
        </span>
        <span class="dishName">${esc(p.name)}</span>
        <b>${money(p.price)}</b>
      </button>
      <button class="heart" data-like="${esc(p.id)}" aria-label="Yêu thích ${esc(p.name)}" aria-pressed="${liked.has(p.id)}">${menuIcon("heart")}</button>
    </article>`,
      )
      .join("");
    if (!visible.length) {
      const message = !items.length
        ? "Quán đang cập nhật thực đơn."
        : favourites && !liked.size
          ? "Chạm vào trái tim trên món bạn thích để lưu ở đây."
          : "Không tìm thấy món phù hợp. Thử tên khác hoặc xem tất cả món.";
      grid.innerHTML = `<div class="noMatch"><p>${message}</p>${items.length ? '<button class="cta resetFilter">Xem tất cả món</button>' : ""}</div>`;
    }
  }
  function reset(onlySaved = false) {
    favourites = onlySaved;
    query.value = "";
    selected = -1;
    renderList();
  }
  saved.onclick = () => {
    reset(!favourites);
    if (location.hash !== "#menu") location.hash = "menu";
    section.focus({ preventScroll: true });
    section.scrollIntoView();
  };
  for (const link of document.querySelectorAll('a[href="#menu"]'))
    link.onclick = () => reset();
  query.oninput = renderList;
  filters.onclick = (e) => {
    const el = e.target.closest("[data-filter]");
    if (!el) return;
    selected = Number(el.dataset.filter);
    renderList();
  };
  section.addEventListener("click", (e) => {
    const el = e.target.closest("button");
    if (!el) return;
    if (el.classList.contains("resetFilter")) {
      reset();
      query.focus();
      return;
    }
    const item = items.find(
      (p) => p.id === (el.dataset.like || el.dataset.dish),
    );
    if (!item) return;
    if (el.dataset.like) {
      toggle(item);
      if (favourites) {
        const next =
          el.closest("article").nextElementSibling?.querySelector(".heart") ||
          el.closest("article").previousElementSibling?.querySelector(".heart");
        const id = next?.dataset.like;
        renderList();
        const target = Array.from(grid.querySelectorAll(".heart")).find(
          (b) => b.dataset.like === id,
        );
        (target || grid.querySelector("button") || query).focus();
      } else el.setAttribute("aria-pressed", liked.has(item.id));
    } else {
      showDetails(
        item,
        items.filter((p) => item.group < 3 && p.group === 4),
      );
    }
  });
  renderList();
  if (["#menu", "#visit"].includes(location.hash))
    $(location.hash).scrollIntoView();
  markSection();
  addEventListener("hashchange", markSection);
  addEventListener("scroll", markSection, { passive: true });
  addEventListener("resize", markSection);
}

function showDetails(item, toppings) {
  const options = item.options ? item.options.split(",") : [];
  const variants = options
    .map(
      (v, i) => `<label>
    <input type="radio" name="variant" value="${i}" ${i ? "" : "checked"}>
    <span>${esc(optionName(v))}</span><b>${money(optionPrice(item, v))}</b>
  </label>`,
    )
    .join("");
  const extras = toppings
    .map(
      (t, i) => `<label>
    <input type="checkbox" name="topping" value="${i}">
    <span>${esc(t.name)}</span><b>+${money(t.price)}</b>
  </label>`,
    )
    .join("");
  dlg.innerHTML = `<button id="dismiss" aria-label="Đóng chi tiết" autofocus>${menuIcon("close")}</button>
    <div class="detailPhoto"><img src="${esc(photoUrl(item))}" alt=""></div>
    <div class="detailInfo">
      <p>${esc(groups[item.group])}</p><h2 id="dishName">${esc(item.name)}</h2>
      ${variants ? `<fieldset><legend>Lựa chọn</legend>${variants}</fieldset>` : ""}
      ${extras ? `<fieldset><legend>Thêm topping</legend>${extras}</fieldset>` : ""}
      <div class="estimate">Giá tạm tính <output aria-live="polite"></output></div>
      <p>Gọi món và thanh toán tại quầy.</p>
      <button class="backList">Quay lại thực đơn</button>
    </div>`;
  function updatePrice() {
    const option =
      options[dlg.querySelector("[name=variant]:checked")?.value] || "";
    let price = optionPrice(item, option);
    for (const extra of dlg.querySelectorAll("[name=topping]:checked"))
      price += toppings[extra.value].price;
    dlg.querySelector("output").textContent = money(price);
  }
  dlg.onchange = updatePrice;
  updatePrice();
  $("#dismiss").onclick = $(".backList").onclick = () => dlg.close();
  dlg.showModal();
  dlg.scrollTop = 0;
}
