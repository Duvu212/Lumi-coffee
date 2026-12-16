# Lumi Coffee • Quầy 01


## Đăng nhập quầy Lumi Coffee

Mở **[Lumi Coffee](https://lumi-coffee-mu.vercel.app/)**. Trang vào thẳng màn hình đăng nhập khi chưa có phiên hợp lệ. Mọi đơn và doanh thu của quầy trực tuyến đều lấy từ Turso. Trình duyệt không tự nhập các đơn từng lưu riêng trên máy.

Khi mở quầy mới, chủ quán điền Gmail, mật khẩu riêng của Lumi (10–128 ký tự) và mã kích hoạt một lần. Tuyệt đối không dùng mật khẩu Google. Sau khi tạo tài khoản, đăng nhập bằng Gmail và mật khẩu Lumi. Nếu có dữ liệu trên máy và cần chuyển lên, thực hiện chuyển trước khi tạo tài khoản.

Mã kích hoạt của lần triển khai đầu chỉ dùng được trên tên miền Production được chỉ định, trước hạn và khi quầy chưa có Admin. Cấu hình Git chỉ chứa giá trị băm SHA-256 của mã ngẫu nhiên. Không đưa mã gốc hoặc mật khẩu lên GitHub. Khi cần cấp lại mã trước lần đăng ký đầu tiên, đặt `LUMI_SETUP_KEY` riêng trong Production trên Vercel rồi triển khai lại. Khóa này được ưu tiên và không thể dùng để thay tài khoản đã tạo.

### Nhận chuyển khoản tại quầy

Vào **Ngân hàng**, nhập ngân hàng, số tài khoản và chủ tài khoản. Có hai cách hiện QR khi bấm **Thanh toán → Chuyển khoản**.

- **Tải ảnh QR** để dùng mã cố định từ ứng dụng ngân hàng (PNG, JPG hoặc WebP tối đa 5 MB). Chọn ảnh rõ, đủ bốn góc, không gắn sẵn số tiền. BIN có thể để trống. Quét thử ảnh xem trước, đối chiếu ngân hàng, chủ tài khoản và số tài khoản rồi chọn **Lưu thông tin**. Các máy cùng quầy sẽ thấy mã khi mở lại bước thanh toán. Khi đổi tài khoản, hãy thay hoặc gỡ ảnh cũ.
- **QR tự động** dùng BIN NAPAS 6 chữ số và số tài khoản. Nếu đang dùng ảnh riêng, bấm **Gỡ ảnh**, kiểm tra BIN rồi lưu. Quầy tự tạo QR kèm số tiền và mã đơn.

Bấm vào mã để phóng to. Ảnh tải lên không tự thay đổi theo đơn và quầy không xác minh được nội dung trong ảnh. Nhắc khách kiểm tra người nhận, số tiền và nội dung chuyển khoản. Chỉ xác nhận khi tài khoản của quán đã nhận được tiền.

## Dùng nhiều máy qua Vercel

Quầy trực tuyến dùng một tên miền HTTPS của dự án Vercel và một cơ sở dữ liệu Turso. Sau khi triển khai, các máy đăng nhập bằng cùng tài khoản Admin. Không cần để máy đầu tiên chạy. Mỗi thiết bị có phiên đăng nhập riêng. Đăng xuất trên máy công cộng khi xem xong.

### Triển khai lần đầu từ máy thu ngân

1. Trong quầy chọn **Cài đặt → Sao lưu dữ liệu**. Giữ bản sao riêng. Dừng máy chủ bằng Ctrl+C rồi mở đúng thư mục dự án trong VS Code. Kiểm tra Node.js 24 trở lên với `node -v`.
2. Chạy `git pull --ff-only origin main` rồi `npm run deploy`. Lệnh này dùng Vercel CLI qua npx. Lần đầu đăng nhập Vercel trong trình duyệt và chọn đúng tài khoản. Liên kết dự án riêng cho quầy hoặc tạo mới, ví dụ `lumi-coffee-duvu212`. Dùng thư mục gốc hiện tại và cấu hình mặc định của repo.
3. Chọn `y` để thêm Turso nếu dự án chưa có. Chọn khu vực gần Singapore nếu có tùy chọn. Kiểm tra chi phí trên màn hình xác nhận. Nếu dự án đã có Turso, chọn `n`. Khi cần cài bằng giao diện, mở [Turso trên Vercel Marketplace](https://vercel.com/marketplace/tursocloud/database), liên kết vào Production của đúng dự án rồi chạy lại lệnh. Hai biến Production cần có là `TURSO_DATABASE_URL` và `TURSO_AUTH_TOKEN`. Không đưa chúng lên GitHub hoặc vào trình duyệt của quầy.
4. Nếu đã có tài khoản trên máy, chọn `y` ở bước chuyển dữ liệu. Thao tác này đọc `data/lumi.sqlite` và chuyển thông tin đăng nhập đã băm, thực đơn, ảnh món đang dùng, cài đặt, ngân hàng, Wi-Fi, đơn nháp và hóa đơn vào Turso. Phiên đăng nhập không được chuyển. Chương trình dừng nếu đích đã có Admin hoặc đơn hàng. Nếu chưa có dữ liệu và muốn tạo tài khoản mới, chọn tạo mã `LUMI_SETUP_KEY` dài từ 20 đến 256 ký tự. Chỉ chủ quán nhập mã đó khi mở quầy lần đầu. Không tạo Admin mới nếu bạn định nhập tài khoản cũ.
5. Chờ dòng **LINK DÙNG HẰNG NGÀY**. Lệnh chỉ in dòng này sau khi tìm được tên miền Production `.vercel.app` và kiểm tra cả giao diện Lumi lẫn kết nối dữ liệu. Lưu link vào dấu trang trên các máy rồi đăng nhập. Đối chiếu doanh thu, giá, tài khoản nhận tiền và hóa đơn trước khi bán thật. Khi đã có Admin, có thể xóa mã tạo Admin trên Vercel rồi triển khai lại.

### Tìm lại link hoặc kiểm tra kết nối

Trong thư mục đã liên kết Vercel, chạy `npm run deploy -- --check`. Lệnh này không triển khai lại, không tạo Admin và không nhập dữ liệu. Nếu chưa tìm được tên miền, kiểm tra **Vercel → Project → Settings → Domains**. Nếu báo thiếu Turso, kiểm tra hai biến Production ở bước 3 rồi triển khai lại. Nếu đã nhập tài khoản và hóa đơn, bỏ qua bước chuyển dữ liệu khi chạy lại.

### Vận hành

- Mở cùng địa chỉ trên các máy. Sau khi đổi máy, tải lại trang để nhận đơn nháp mới nhất. Mở lại **Đơn hàng** hoặc **Doanh thu** để cập nhật. Chỉ có một giỏ đang bán chung, khi hai máy cùng sửa, quầy yêu cầu tải lại để tránh ghi đè.
- Dữ liệu trên máy và trên Turso tách riêng sau lần chuyển đầu tiên. Từ đó, dùng trang trực tuyến để bán. `npm start` chỉ mở bản cục bộ. Khi cập nhật code bằng `npm run deploy` chọn bỏ qua tạo Turso, chuyển dữ liệu và tạo mã Admin nếu đã thiết lập.
- Khi chuyển dữ liệu, CLI cần quyền đọc biến Production. Nếu môi trường không cho đọc chúng, giữ nguyên dữ liệu cục bộ và cấu hình thông tin đăng nhập Turso trong tệp `.env.local` riêng tư trên máy. Dùng `node --env-file=.env.local transfer.mjs upload` với cơ sở dữ liệu trống. Không ghi bí mật vào lệnh, ảnh chụp hay tin nhắn.
- Trực tuyến, **Cài đặt → Sao lưu dữ liệu** tạo bản chụp ngay trong Turso. Giữ mã bản sao. Để có một bản độc lập, chạy `npx vercel env run --environment production -- node transfer.mjs download MA_BAN_SAO` trong dự án đã liên kết. Thay `MA_BAN_SAO` bằng mã thật. Lệnh tạo thư mục mới trong `data`, không thay tệp đang dùng. Nếu dùng `.env.local`, chạy `node --env-file=.env.local transfer.mjs download MA_BAN_SAO`.
- Trước khi dùng cho kinh doanh, kiểm tra [điều kiện gói Vercel](https://vercel.com/docs/plans/hobby). Gói Hobby dành cho dự án cá nhân phi thương mại.
- Kiểm tra bằng `npm test`. Phần thử Vercel dùng máy chủ HTTP và SQLite trong bộ nhớ để mô phỏng giao thức Turso, không gửi dữ liệu lên dịch vụ thật.

## Mở bản cục bộ trên Windows

1. Tắt máy chủ Lumi cũ bằng Ctrl+C. Giữ nguyên thư mục và bản sao lưu cũ.
2. Mở thư mục Lumi-Coffee-3.5. Cài Node.js 24 trở lên từ https://nodejs.org/ nếu chưa có. Chạy Start-Lumi.cmd hoặc mở thư mục Lumi bằng VS Code, chọn Terminal → New Terminal rồi chạy npm start. Không cần npm install.
3. Mở http://127.0.0.1:3400 bằng Chrome hoặc Edge. Lần đầu tạo một Admin bằng địa chỉ Gmail và mật khẩu riêng tối thiểu 10 ký tự. Gmail là tên tài khoản nội bộ, chưa có xác minh Google hoặc khôi phục qua email. Không dùng mật khẩu Gmail. Giữ cửa sổ máy chủ mở trong ca bán hàng.
4. Dùng Thực đơn để sửa giá gợi ý trước khi bán, thay ảnh minh họa hoặc bỏ chọn Đang bán để ẩn món. Latte và Cappuccino bật sẵn. Các lựa chọn ngăn bằng dấu phẩy, ví dụ Dĩa vừa,Dĩa lớn +15000. Các lựa chọn không ghi phụ thu dùng giá gốc. Topping là một nhóm riêng có thể chỉnh giá.
5. Chọn món, vị, topping, ghi chú và số lượng. Chọn Tại quán hoặc Mang đi → Thanh toán. Đóng hộp thanh toán để sửa. Quầy tự lưu một đơn nháp chung vào SQLite từ khi thêm món đầu tiên. Chờ dòng **Đã lưu đơn nháp** trước khi đóng trang.
6. Tiền mặt mặc định bằng tổng đơn. Nhập tiền thực nhận để tính tiền thừa. Với chuyển khoản, xem mục **Nhận chuyển khoản tại quầy**. Gỡ QR khỏi quầy không vô hiệu hóa các bản ảnh đã lưu.
7. Chỉ xác nhận sau khi đã thu tiền hoặc kiểm tra báo có. Không tự đồng bộ ngân hàng. Nút xác nhận ghi doanh thu ngay. Có thể hủy đơn trong Đơn hàng, cần tự hoàn tiền nếu đã thu. Vào Doanh thu → chọn ngày → chọn đơn để in lại. Máy in nhiệt chọn khổ 80 mm, tắt đầu và chân trang trình duyệt, thử tỷ lệ 100%. Phiếu bán hàng nội bộ, chưa tích hợp hóa đơn điện tử.
8. Chọn **Cài đặt → Sao lưu dữ liệu**, chép bản sao sang nơi riêng tư rồi đăng xuất cuối ca. Dữ liệu SQLite lưu tại máy, không mã hóa riêng. Giới hạn quyền truy cập Windows và không gửi thư mục data cho người khác.

## Lưu dữ liệu tại quầy

Máy chủ Node.js 24 dùng SQLite tích hợp sẵn. Mặc định cơ sở dữ liệu nằm trong `data/lumi.sqlite` cạnh `server.mjs`. Hãy cập nhật Git trong đúng thư mục đang dùng. Tệp dữ liệu không đi theo mã nguồn GitHub. Với quầy cũ, dừng máy chủ rồi sao chép nguyên thư mục `data` ra ngoài dự án trước khi cập nhật. Nếu thấy màn hình tạo Admin dù đã có tài khoản, kiểm tra lại thư mục dự án và biến `LUMI_DATA_DIR` trước khi tạo mới.

- **Bán hàng** tự lưu món, số lượng, lựa chọn, topping, ghi chú, số thẻ hợp lệ và hình thức phục vụ. Nhấn **Sửa** ở từng dòng để đổi món đã chọn. Phần đang gõ trong hộp chọn món hoặc ô tiền khách đưa chưa được lưu. Mở lại trang hoặc đăng nhập lại để tiếp tục đơn nháp.
- **Xóa đơn** chỉ xóa bản nháp. Đơn chưa thu chưa giữ thẻ và chưa tính doanh thu. Xác nhận thu tiền sẽ ghi một hóa đơn và xóa nháp trong cùng giao dịch. Quầy kiểm tra lại giá và thẻ trước khi ghi.
- **Chưa lưu** báo lỗi lưu. Kiểm tra máy chủ rồi chọn **Thử lưu lại**. Nếu có hai cửa sổ cùng sửa, giữ cửa sổ có dữ liệu mới nhất. Chọn **Tải lại quầy** ở cửa sổ cũ sẽ bỏ thay đổi chưa lưu tại đó. Nên dùng một cửa sổ thu ngân.
- **Doanh thu** tính theo ngày ở Việt Nam, tách số tiền mặt và chuyển khoản. Đơn hủy không tính doanh thu. Khi mất kết nối đúng lúc thanh toán, mở lại **Đơn hàng** để kiểm tra trước khi thu tiếp.
- **Cài đặt** cho phép sửa tên quán, địa chỉ, điện thoại, giới hạn thẻ, Wi-Fi và nội dung chân hóa đơn. Nhấn **Lưu cài đặt** để áp dụng ngay và lưu vào SQLite. Cấu hình này được ưu tiên hơn tệp `hoa-don.mjs`, kể cả khi in lại. Không cần ghi mật khẩu Wi-Fi thật vào mã nguồn.
- **Cài đặt → Đổi mật khẩu đăng nhập** yêu cầu mật khẩu Lumi hiện tại. Phiên đăng nhập có thời hạn 12 giờ, kể cả khi khởi động lại máy chủ. Đổi mật khẩu sẽ đăng xuất các phiên khác.

### Sao lưu và phục hồi

**Cài đặt → Sao lưu dữ liệu** tạo một tệp SQLite độc lập trong `data/backups` ngay cả khi đang chạy quầy. Nếu đặt `LUMI_DATA_DIR` thì dùng thư mục `backups` trong đường dẫn đó. Bản sao gồm tài khoản, cài đặt, ngân hàng, thực đơn và ảnh tải lên, đơn nháp và các hóa đơn. Bản sao đã bỏ phiên đăng nhập, vẫn chứa dữ liệu riêng tư và không được mã hóa. Giữ một bản ở thiết bị khác do bạn kiểm soát.

Các bước dưới đây dùng đường dẫn mặc định của quầy.

1. Dừng quầy bằng Ctrl+C. Sao chép tệp sao lưu ra ngoài thư mục `data`.
2. Đổi tên cả thư mục `data` hiện tại thành một tên lưu trữ riêng. Giữ nguyên các tệp đi kèm để có thể quay lại.
3. Tạo thư mục `data` mới, chép bản sao vào đó và đặt tên đúng là `lumi.sqlite`. Không trộn các tệp WAL của bản cũ vào thư mục mới.
4. Chạy `npm start`, đăng nhập bằng tài khoản tại thời điểm sao lưu rồi đối chiếu đơn gần nhất, doanh thu và ngân hàng trước khi tiếp tục bán. Các giao dịch sau thời điểm sao lưu chỉ có trong dữ liệu cũ.

## Phạm vi bản cục bộ

Một máy, một quầy, một Admin. Máy chủ chỉ mở quầy thu ngân tại `http://127.0.0.1:3400` theo mặc định. Mã QR thanh toán hiển thị ngay trong cửa sổ thu ngân. Khách gọi món tại quầy. Chưa triển khai mời quản lý, thông báo toàn hệ thống hay nhiều cơ sở. Khi mở rộng cần phân quyền theo cơ sở, tách dữ liệu doanh thu và tách quyền cập nhật thương hiệu khỏi quyền xem doanh thu.

Mã QR sử dụng QRCode của Kazuhiko Arase (MIT) trong qrcode-terminal. Xem thư mục qr.

## Bàn, trạng thái và hủy đơn

Tại quán → nhập số thẻ trước khi thanh toán. Mang đi bỏ qua số bàn. Sau khi xác nhận thu tiền, mở Đơn hàng, tìm theo mã hoặc nhập Thẻ 5. Đơn mới đi từ Chờ làm → Đang làm → Đã chuẩn bị → Đã giao. Nhấn nút mũi tên lùi nếu bấm nhầm. Cần xử lý gồm ba trạng thái đầu. Hóa đơn mở phiếu để in lại.
Hủy đơn cần lý do và xác nhận, không thể hoàn tác. Đơn được loại khỏi doanh thu ngày bán, vẫn xem được trong Đã hủy. Nếu sai món sau khi đã thu, hủy phiếu sai và lập lại phiếu đúng, đối chiếu phần chênh lệch với khách, không thu trùng. Web không tự hoàn tiền.

## Cấu hình mặc định trước lần lưu cài đặt đầu tiên

Khi quầy chưa lưu cài đặt trong SQLite, mở hoa-don.mjs cạnh server.mjs. Đổi soBan theo quán. Thay nội dung trong ngoặc kép, giữ dấu phẩy. Ví dụ:

    tenWifi: "Lumi Guest",
    matKhauWifi: "ViDu12345",

Chỉ dùng mạng dành cho khách. Đặt matKhauWifi: "", để ẩn cả phần Wi-Fi. Muốn bỏ lời cảm ơn thì đặt loiCamOn: "", hoặc thêm nội dung ở dongThem. Lưu Ctrl+S, dừng máy chủ rồi chạy npm start lại, đăng nhập và in thử từ Doanh thu. Phiếu in lại dùng mẫu hiện tại. Không chia sẻ hoa-don.mjs khi đã điền mật khẩu thật.

Để đổi bố cục, tìm function receipt(o) trong public/app.js. Đổi cỡ chữ khi in trong @media print của public/styles.css. Sau chỉnh giao diện nhấn Ctrl+F5 khi không có đơn đang nhập.

## POS 3.5 • Thẻ bàn

Tại quán mặc định dùng thẻ 1–50. Có thể đặt tối đa 999 thẻ ở **Cài đặt**. Nhập số trước thanh toán, trao thẻ cho khách sau khi thu tiền. Để sửa, mở Đơn hàng → Đổi thẻ. Thu lại thẻ khi giao món rồi nhấn Xác nhận đã giao để dùng lại. Hủy đơn cũng giải phóng thẻ. Mang đi không dùng thẻ. Wi-Fi trên phiếu in căn giữa, chỉ hiện khi đã điền cả tên và mật khẩu Wi-Fi. Logo gốc nằm tại public/assets/lumi.png.

## Nâng cấp từ 3.4

Dừng máy chủ bằng Ctrl+C, sao lưu phiên bản 3.4 rồi giải nén bản 3.5 riêng. Nếu muốn dùng lại dữ liệu, chép nguyên thư mục data của 3.4 sang cạnh server.mjs mới trước lần chạy đầu. Nhập lại các thông số quán và Wi-Fi trong hoa-don.mjs. Không ghi đè thư mục data sau khi đã bán. Ảnh mặc định 1–34 được thay thế. Ảnh do Admin tự tải lên trước đây vẫn được ưu tiên.

Nhấn vào tách hoặc dùng Tab rồi Enter để mở nắp. Đóng bằng nút ×, nắp tách hoặc Escape. Giờ vào được ghi lúc thêm món đầu tiên, giờ ra lúc xác nhận thu tiền. Phiếu cũ thiếu giờ vào hiển thị dấu gạch. Không cộng VAT. Để in, chọn giấy cuộn 80 mm, tỉ lệ 100%, tắt đầu và chân trang trình duyệt. Vùng nội dung rộng tối đa 70 mm. Thử bằng Lưu dưới dạng PDF trước khi in thật.

Kiểm thử với npm test từ thư mục dự án. Không cần tải thêm gói.
