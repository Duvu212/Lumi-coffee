# Lumi Coffee • Quầy 01

## Mở trên Windows

1. Tắt máy chủ Lumi cũ bằng Ctrl+C. Giữ nguyên thư mục và bản sao lưu cũ.
2. Mở thư mục Lumi-Coffee-3.5. Cài Node.js 24 trở lên từ https://nodejs.org/ nếu chưa có. Chạy Start-Lumi.cmd hoặc mở thư mục Lumi bằng VS Code, chọn Terminal → New Terminal rồi chạy npm start. Không cần npm install.
3. Mở http://127.0.0.1:3400 bằng Chrome hoặc Edge. Lần đầu tạo một Admin bằng địa chỉ Gmail và mật khẩu riêng tối thiểu 10 ký tự. Gmail là tên tài khoản nội bộ, chưa có xác minh Google hoặc khôi phục qua email. Không dùng mật khẩu Gmail. Giữ cửa sổ máy chủ mở trong ca bán hàng.
4. Dùng Thực đơn để sửa giá gợi ý trước khi bán, thay ảnh minh họa hoặc bỏ chọn Đang bán để ẩn món. Latte và Cappuccino bật sẵn. Các lựa chọn ngăn bằng dấu phẩy, ví dụ Dĩa vừa,Dĩa lớn +15000. Các lựa chọn không ghi phụ thu dùng giá gốc. Topping là một nhóm riêng có thể chỉnh giá.
5. Kết nối TV hoặc màn hình thứ hai qua HDMI, nhấn Windows + P → Extend (Mở rộng). Nhấn Màn hình khách, cho phép bật cửa sổ nếu cần, kéo sang màn hình thứ hai rồi nhấn F11. Có thể mở trực tiếp http://127.0.0.1:3401 trên cùng máy. Nếu chia sẻ qua ứng dụng khác, chỉ chia sẻ cửa sổ Lumi • Menu. Không giao chuột, bàn phím hoặc quyền điều khiển máy thu ngân cho khách.
6. Chọn món, vị, topping, ghi chú và số lượng. Chọn Tại quán hoặc Mang đi → Thanh toán. Màn khách xoay nhóm món khoảng 11 giây mỗi trang và hiện đơn khi mở thanh toán. Đóng hộp thanh toán để sửa. Đơn chưa thu chỉ ở bộ nhớ trang, tải lại sẽ mất. Dùng một cửa sổ thu ngân.
7. Tiền mặt mặc định bằng tổng đơn. Nhập tiền thực nhận để tính tiền thừa. Với chuyển khoản, vào Ngân hàng trước, nhập tên ngân hàng, mã BIN NAPAS 6 số do ngân hàng cung cấp, số tài khoản và tên chủ tài khoản. QR tạo cục bộ từ BIN và số tài khoản. Tên hiển thị do bạn nhập. Quét thử, đối chiếu người nhận và số tiền trên ứng dụng ngân hàng trước khi sử dụng. Màn khách tự ẩn đơn sau 5 phút, mở lại thanh toán nếu cần. Việc ẩn QR không vô hiệu hóa ảnh QR đã lưu.
8. Chỉ xác nhận sau khi đã thu tiền hoặc kiểm tra báo có. Không tự đồng bộ ngân hàng. Nút xác nhận ghi doanh thu ngay. Có thể hủy đơn trong Đơn hàng, cần tự hoàn tiền nếu đã thu. Vào Doanh thu → chọn ngày → chọn đơn để in lại. Máy in nhiệt chọn khổ 80 mm, tắt đầu và chân trang trình duyệt, thử tỷ lệ 100%. Phiếu bán hàng nội bộ, chưa tích hợp hóa đơn điện tử.
9. Đăng xuất cuối ca. Dừng máy chủ trước khi sao lưu cả thư mục data sang vị trí riêng tư. Dữ liệu SQLite lưu tại máy, không mã hóa riêng. Giới hạn quyền truy cập Windows và không gửi thư mục data cho người khác.

## Trang khách và thực đơn

Chạy `npm start` rồi mở [trang chủ](http://127.0.0.1:3402/) hoặc [thực đơn](http://127.0.0.1:3402/#menu). Các cổng mặc định là 3400 cho thu ngân, 3401 cho màn hình thanh toán và 3402 cho trang khách. Khi đổi LUMI_PORT, hai cổng tiếp theo tăng tương ứng.

Trang khách chỉ hiển thị món đang bán. Sau khi sửa món tại quầy, tải lại trang khách để xem giá mới. Nhấn trái tim để lưu món trong trình duyệt trên thiết bị đang dùng. Chọn thẻ món để xem các lựa chọn và giá. Khách gọi món và thanh toán trực tiếp tại quầy.

Trong `hoa-don.mjs`, điền `hoaDon.diaChi`, `hoaDon.dienThoai` và `gioMoCua` rồi khởi động lại. Các trường này và tên quán được công khai. Khi có địa chỉ, nút Chỉ đường mở Google Maps để tìm địa chỉ đó. Kiểm tra vị trí trên bản đồ trước khi chia sẻ.

### Xem bằng điện thoại cùng Wi-Fi

Mặc định trang chỉ mở trên máy chạy Lumi. Để chia sẻ menu, dừng máy chủ, chạy `ipconfig` trong PowerShell, lấy IPv4 của máy đang kết nối Wi-Fi. Thay IP ví dụ dưới đây bằng IP đó rồi chạy trong thư mục dự án.

```powershell
$env:LUMI_SITE_IP = "192.168.1.25"
npm start
```

Mở http://192.168.1.25:3402 trên điện thoại với IP đã thay. Hai thiết bị cần liên lạc được với nhau trên mạng nội bộ. Nếu cần cấu hình tường lửa, chỉ cho phép TCP 3402 trên mạng nội bộ tin cậy. Dừng máy chủ rồi chạy `Remove-Item Env:LUMI_SITE_IP` và `npm start` để trở lại chế độ chỉ xem trên máy.

### Quy chuẩn giao diện

Trang khách dùng xanh rừng `#103e32` trên kem `#faf7ef`, vàng mật `#f8c66e` cho nút chính và nâu `#873d15` cho giá. Playfair Display dành cho tiêu đề, Be Vietnam Pro dành cho nội dung và điều khiển. Font và giấy phép nằm trong `public/fonts`. Khoảng cách dựa trên bước 4 px, nút tối thiểu 44 × 44 px. Chỉnh các quy tắc `.site` trong `public/styles.css` và hàm `openCafe()` trong `public/app.js`.

## Phạm vi

Một máy, một quầy, một Admin. Quầy và màn hình thanh toán chỉ chạy trên máy thu ngân. Khách gọi món tại quầy. Chưa triển khai mời quản lý, thông báo toàn hệ thống hay nhiều cơ sở. Khi mở rộng cần phân quyền theo cơ sở, tách dữ liệu doanh thu và tách quyền cập nhật thương hiệu khỏi quyền xem doanh thu.

Mã QR sử dụng QRCode của Kazuhiko Arase (MIT) trong qrcode-terminal. Xem thư mục qr.

## Bàn, trạng thái và hủy đơn

Tại quán → nhập số thẻ trước khi thanh toán. Mang đi bỏ qua số bàn. Sau khi xác nhận thu tiền, mở Đơn hàng, tìm theo mã hoặc nhập Thẻ 5. Đơn mới đi từ Chờ làm → Đang làm → Đã chuẩn bị → Đã giao. Nhấn nút mũi tên lùi nếu bấm nhầm. Cần xử lý gồm ba trạng thái đầu. Hóa đơn mở phiếu để in lại.
Hủy đơn cần lý do và xác nhận, không thể hoàn tác. Đơn được loại khỏi doanh thu ngày bán, vẫn xem được trong Đã hủy. Nếu sai món sau khi đã thu, hủy phiếu sai và lập lại phiếu đúng, đối chiếu phần chênh lệch với khách, không thu trùng. Web không tự hoàn tiền.

## Sửa hóa đơn trong VS Code

Mở hoa-don.mjs cạnh server.mjs. Đổi soBan theo quán. Thay nội dung trong ngoặc kép, giữ dấu phẩy. Ví dụ:

    tenWifi: "Lumi Guest",
    matKhauWifi: "ViDu12345",

Chỉ dùng mạng dành cho khách. Đặt matKhauWifi: "", để ẩn cả phần Wi-Fi. Muốn bỏ lời cảm ơn thì đặt loiCamOn: "", hoặc thêm nội dung ở dongThem. Lưu Ctrl+S, dừng máy chủ rồi chạy npm start lại, đăng nhập và in thử từ Doanh thu. Phiếu in lại dùng mẫu hiện tại. Không chia sẻ hoa-don.mjs khi đã điền mật khẩu thật.

Để đổi bố cục, tìm function receipt(o) trong public/app.js. Đổi cỡ chữ khi in trong @media print của public/styles.css. Sau chỉnh giao diện nhấn Ctrl+F5 khi không có đơn đang nhập.

## POS 3.5 • Thẻ bàn

Tại quán dùng thẻ 1–50. Nhập số trước thanh toán, trao thẻ cho khách sau khi thu tiền. Để sửa, mở Đơn hàng → Đổi thẻ. Thu lại thẻ khi giao món rồi nhấn Xác nhận đã giao để dùng lại. Hủy đơn cũng giải phóng thẻ. Mang đi không dùng thẻ. Wi-Fi trên phiếu in căn giữa, chỉ hiện khi đã điền cả hai trường trong hoa-don.mjs. Logo gốc nằm tại public/assets/lumi.png.

## Nâng cấp từ 3.4

Dừng máy chủ bằng Ctrl+C, sao lưu phiên bản 3.4 rồi giải nén bản 3.5 riêng. Nếu muốn dùng lại dữ liệu, chép nguyên thư mục data của 3.4 sang cạnh server.mjs mới trước lần chạy đầu. Nhập lại các thông số quán và Wi-Fi trong hoa-don.mjs. Không ghi đè thư mục data sau khi đã bán. Ảnh mặc định 1–34 được thay thế. Ảnh do Admin tự tải lên trước đây vẫn được ưu tiên.

Nhấn vào tách hoặc dùng Tab rồi Enter để mở nắp. Đóng bằng nút ×, nắp tách hoặc Escape. Giờ vào được ghi lúc thêm món đầu tiên, giờ ra lúc xác nhận thu tiền. Phiếu cũ thiếu giờ vào hiển thị dấu gạch. Không cộng VAT. Để in, chọn giấy cuộn 80 mm, tỉ lệ 100%, tắt đầu và chân trang trình duyệt. Vùng nội dung rộng tối đa 70 mm. Thử bằng Lưu dưới dạng PDF trước khi in thật.

Kiểm thử với npm test từ thư mục dự án. Không cần tải thêm gói.
