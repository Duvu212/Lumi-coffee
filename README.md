# Lumi Coffee • Quầy 01

## Mở trên Windows

1. Tắt máy chủ Lumi cũ bằng Ctrl+C. Giữ nguyên thư mục và bản sao lưu cũ.
2. Mở thư mục Lumi-Coffee-3.5. Cài Node.js 24 trở lên từ https://nodejs.org/ nếu chưa có. Chạy Start-Lumi.cmd hoặc mở thư mục Lumi bằng VS Code, chọn Terminal → New Terminal rồi chạy npm start. Không cần npm install.
3. Mở http://127.0.0.1:3400 bằng Chrome hoặc Edge. Lần đầu tạo một Admin bằng địa chỉ Gmail và mật khẩu riêng tối thiểu 10 ký tự. Gmail là tên tài khoản nội bộ, chưa có xác minh Google hoặc khôi phục qua email. Không dùng mật khẩu Gmail. Giữ cửa sổ máy chủ mở trong ca bán hàng.
4. Dùng Thực đơn để sửa giá gợi ý trước khi bán, thay ảnh minh họa hoặc bỏ chọn Đang bán để ẩn món. Latte và Cappuccino bật sẵn. Các lựa chọn ngăn bằng dấu phẩy, ví dụ Dĩa vừa,Dĩa lớn +15000. Các lựa chọn không ghi phụ thu dùng giá gốc. Topping là một nhóm riêng có thể chỉnh giá.
5. Chọn món, vị, topping, ghi chú và số lượng. Chọn Tại quán hoặc Mang đi → Thanh toán. Đóng hộp thanh toán để sửa. Đơn chưa thu chỉ ở bộ nhớ trang, tải lại sẽ mất. Dùng một cửa sổ thu ngân.
6. Tiền mặt mặc định bằng tổng đơn. Nhập tiền thực nhận để tính tiền thừa. Với chuyển khoản, vào Ngân hàng trước, nhập tên ngân hàng, mã BIN NAPAS 6 số do ngân hàng cung cấp, số tài khoản và tên chủ tài khoản. QR tạo cục bộ từ BIN và số tài khoản. Tên hiển thị do bạn nhập. Quét thử, đối chiếu người nhận và số tiền trên ứng dụng ngân hàng trước khi sử dụng. Việc ẩn QR không vô hiệu hóa ảnh QR đã lưu.
7. Chỉ xác nhận sau khi đã thu tiền hoặc kiểm tra báo có. Không tự đồng bộ ngân hàng. Nút xác nhận ghi doanh thu ngay. Có thể hủy đơn trong Đơn hàng, cần tự hoàn tiền nếu đã thu. Vào Doanh thu → chọn ngày → chọn đơn để in lại. Máy in nhiệt chọn khổ 80 mm, tắt đầu và chân trang trình duyệt, thử tỷ lệ 100%. Phiếu bán hàng nội bộ, chưa tích hợp hóa đơn điện tử.
8. Đăng xuất cuối ca. Dừng máy chủ trước khi sao lưu cả thư mục data sang vị trí riêng tư. Dữ liệu SQLite lưu tại máy, không mã hóa riêng. Giới hạn quyền truy cập Windows và không gửi thư mục data cho người khác.

## Trang chủ và thực đơn

Trên máy thu ngân, mở [trang Lumi](http://127.0.0.1:3400/lumi) hoặc chọn **Xem menu** ở màn hình đăng nhập. Đường dẫn [thực đơn](http://127.0.0.1:3400/lumi#menu) đi thẳng tới danh sách món. Quầy vẫn ở [địa chỉ cũ](http://127.0.0.1:3400/).

Khách có thể tìm tên không dấu, lọc theo nhóm, lưu món yêu thích trên trình duyệt và xem giá tạm tính theo lựa chọn và topping. Quán nhận đơn và thu tiền tại quầy. Khi đổi món, ảnh, giá hay trạng thái **Đang bán** trong quầy, hãy tải lại trang Lumi để xem cập nhật.

Điền `hoaDon.diaChi`, `hoaDon.dienThoai` và `gioMoCua` trong [hoa-don.mjs](hoa-don.mjs) rồi khởi động lại. Mục **Ghé Lumi** ẩn các dòng còn trống. Nút **Chỉ đường** mở Google Maps khi có địa chỉ. Tên và mật khẩu Wi-Fi trên hóa đơn không được gửi tới trang thực đơn.

### Xem trên điện thoại qua Wi-Fi của quán

Mặc định chỉ máy thu ngân truy cập được. Để cho phép điện thoại xem menu, kết nối hai thiết bị vào cùng mạng nội bộ. Trong PowerShell trên máy thu ngân, dừng máy chủ bằng Ctrl+C và chạy `ipconfig`. Lấy địa chỉ IPv4 của kết nối đang dùng rồi thay địa chỉ ví dụ trong lệnh sau.

```powershell
$env:LUMI_MENU_IP = "192.168.1.25"
npm start
```

Trên điện thoại mở `http://192.168.1.25:3400/lumi` với địa chỉ vừa điền. Máy chủ trên địa chỉ này chỉ phục vụ trang Lumi, tài nguyên và thực đơn, không nhận các yêu cầu API của quầy. Nếu thiết bị không kết nối được, kiểm tra tường lửa của mạng riêng và chế độ cách ly thiết bị trên Wi-Fi. Để tắt, nhấn Ctrl+C, chạy `Remove-Item Env:LUMI_MENU_IP` trong cùng cửa sổ rồi chạy lại `npm start`.

### Giao diện Lumi

- Xanh rừng `#103e32` cho chữ và điều hướng, nền kem `#fcf9f2`, vàng mật `#f8c66e` cho nút chính, nâu espresso `#874016` cho giá.
- Tiêu đề dùng Playfair Display, nội dung dùng Be Vietnam Pro. Cả hai được phục vụ tại máy, có bộ ký tự tiếng Việt.
- Thẻ món xếp 2–4 cột, bộ lọc cách nhau 8 px, vùng bấm tối thiểu 44 px. Dùng Tab và Enter để chọn món, Escape để đóng chi tiết. Ảnh đầu trang là ảnh minh họa tạo bằng AI tại `public/assets/lumi-hero.webp`.
- Xem ảnh chụp giao diện [trang chủ 375 px](docs/trang-chu-mobile.jpg), [thực đơn 375 px](docs/menu-mobile.jpg), [máy tính bảng 768 px](docs/may-tinh-bang.jpg) và [máy tính 1440 px](docs/trang-chu.jpg).

## Phạm vi

Một máy, một quầy, một Admin. Máy chủ chỉ mở quầy thu ngân tại `http://127.0.0.1:3400` theo mặc định. Mã QR thanh toán hiển thị ngay trong cửa sổ thu ngân. Khách gọi món tại quầy. Chưa triển khai mời quản lý, thông báo toàn hệ thống hay nhiều cơ sở. Khi mở rộng cần phân quyền theo cơ sở, tách dữ liệu doanh thu và tách quyền cập nhật thương hiệu khỏi quyền xem doanh thu.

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
