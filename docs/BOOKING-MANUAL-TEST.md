# Kiểm thử thủ công Booking V2 tại Pleiku

Dùng môi trường local, dữ liệu giả và ví thử. Không nhập giấy tờ cá nhân hoặc chuyển tiền thật. Thử B01–B04 trước, dự kiến 10–15 phút. Mỗi bài dùng đơn mới trừ khi có chỉ dẫn khác.

## Mở hai vai trò

1. Trình duyệt thường đăng nhập [khách hàng](http://localhost:5173/login) bằng `khach@booking.test`. Ví ban đầu 3.000.000đ. Chọn hồ sơ **Demo Người thân**.
2. Trình duyệt khác hoặc cửa sổ ẩn danh đăng nhập [nhân viên](http://localhost:5173/login) bằng `nv01@booking.test`. Mở [Đơn đặt trước](http://localhost:5173/caregiver/scheduled). Không cần bật Online hay đăng ký lịch rảnh.
3. Để thử hai nhân viên cùng lúc, mở thêm một hồ sơ trình duyệt độc lập cho NV02. Hai tab ẩn danh cùng trình duyệt có thể dùng chung phiên. Dùng mật khẩu đã đặt qua `CAREMATCH_DEMO_PASSWORD` khi tạo dữ liệu thử.
4. Khách dùng [Đặt lịch](http://localhost:5173/booking), [Lịch đã đặt](http://localhost:5173/bookings) và [Ví](http://localhost:5173/wallet). Nhân viên xem [Ca của tôi](http://localhost:5173/caregiver/bookings) và [Ví nhân viên](http://localhost:5173/caregiver/wallet). Nếu chưa thấy thay đổi, tải lại và bỏ bộ lọc ngày, khoảng cách, thu nhập.

## Dữ liệu chuẩn

- Chọn **Chăm sóc người cao tuổi tại nhà**, thời lượng **2 giờ**, giờ bắt đầu **09:00 sau 3 ngày**, một ca, hệ thống tìm người. Ghi chú “Hỗ trợ sinh hoạt và đọc sách”.
- Nhập địa chỉ **Điểm thử Pleiku, Gia Lai** trước, sau đó nhập vĩ độ **13.983** và kinh độ **108.000**. Nếu đã bật bản đồ, bấm **Tọa độ** để nhập tay. Khi sửa địa chỉ, kiểm tra lại ghim. Đây là điểm mô phỏng.
- Chọn **cọc bằng ví**, **phần còn lại tiền mặt**. Không dùng giảm giá. Các phép tính dưới đây giả định phụ phí tắt, V2 bật và bán kính Admin 30 km. Kiểm tra [cấu hình](http://localhost:5173/admin/booking-rules) bằng tài khoản Admin sẵn có khi cần.
- Ghi số dư trước mỗi bài là **S**. Dùng khung giờ khác nhau nếu giữ lại các ca đã nhận. Mỗi nhân viên khởi tạo với ví 200.000đ, bán kính 30 km và chưa có phiên Online. Chế độ tự động chỉ áp dụng cho kênh Online, không tự nhận đơn trên bảng đặt trước.

| Email | Tên | Chuyên môn | Khoảng cách gần đúng | Chế độ khi Online |
|---|---|---|---:|---|
| nv01@booking.test | An | Chăm sóc | 0,15 km | Tự động |
| nv02@booking.test | Bình | Chăm sóc | 0,55 km | Thủ công |
| nv03@booking.test | Chi | Chăm sóc | 2,47 km | Tự động |
| nv04@booking.test | Dũng | Chăm sóc | 5,95 km | Thủ công |
| nv05@booking.test | Giang | Chăm sóc | 14,8 km | Thủ công |
| nv06@booking.test | Hà | Chăm sóc | 24 km | Tự động |
| nv07@booking.test | Khánh | Điều dưỡng | 0,46 km | Thủ công |
| nv08@booking.test | Lan | Điều dưỡng | 2,18 km | Tự động |
| nv09@booking.test | Minh | Bác sĩ | 0,68 km | Thủ công |
| nv10@booking.test | Ngọc | Phục hồi chức năng | 1,12 km | Thủ công |

## Checklist trải nghiệm

### B01 — Báo giá, cọc và hoàn toàn bộ khi chưa có người nhận

- [ ] Nhập dữ liệu chuẩn, dừng ở bước xem giá. Tổng **300.000đ**, cọc **30.000đ**, còn **270.000đ**. Ví vẫn là S.
- [ ] Xác nhận một lần và tải lại. Ví còn **S − 30.000đ**, một đơn đang tìm người. Tải lại không trừ thêm.
- [ ] Trong 10 tài khoản mẫu, NV01–NV04 thấy đơn, thu nhập dự kiến **255.000đ**. NV05–NV06 ngoài 10 km ban đầu. NV07–NV10 khác chuyên môn. Trước khi nhận, kiểm tra không thấy địa chỉ chi tiết và ghi chú thô.
- [ ] Khách hủy trước khi có người nhận. Đơn biến mất khỏi bảng, ví trở về **S**. Tải lại lần nữa, không được hoàn thêm.

### B02 — Hai nhân viên tranh cùng một ca

- [ ] Tạo lại đơn chuẩn. NV01 và NV02 cùng mở đơn, chưa tải lại. Nhấn **Nhận ca** gần như đồng thời ở hai cửa sổ.
- [ ] Chỉ một người có ca trong **Ca của tôi**. Người còn lại thấy đơn hết hiệu lực hoặc biến mất. Khách thấy đúng người được giao, không bị trừ cọc lần hai.
- [ ] Khách hủy khi còn hơn 5 giờ. Kiểm tra số dư về S và lịch nhân viên được giải phóng.

### B03 — Chuyên môn ưu tiên trước khoảng cách

- [ ] Đổi dịch vụ sang **Điều dưỡng chăm sóc y tế tại nhà**, giữ 2 giờ. Giá 400.000đ, cọc 40.000đ. Trong nhóm mẫu chỉ NV07 và NV08 thấy đơn. NV01 ở gần hơn vẫn không thấy.
- [ ] Hủy đơn chưa giao rồi thử **Bác sĩ thăm khám & tư vấn tại nhà** và **Phục hồi chức năng & vật lý trị liệu tại nhà**. Lần lượt chỉ NV09 và NV10 phù hợp trong nhóm mẫu. Hủy sau khi kiểm tra.

### B04 — Chuỗi ba tuần

- [ ] Dùng đơn chuẩn, chọn 3 tuần, mỗi tuần một ngày giống nhau. Kiểm tra ba ngày cách nhau 7 ngày. Tổng 900.000đ, cọc một lần **90.000đ**.
- [ ] Nhân viên xem trọn lịch và chọn **Nhận cả 3 ca**. Cả ba ca cùng một người. Khách hủy một ca đã giao còn xa hơn 5 giờ. Ví còn **S − 60.000đ**, hai ca kia vẫn giữ nguyên.
- [ ] Thử chuỗi khác chưa có người nhận, hủy từ đơn đầu. Cả chuỗi đóng và hoàn đủ cọc của chuỗi đó.

### B05 — Xung đột và đổi lịch

- [ ] NV01 nhận ca 09:00–11:00. Khách tạo đơn khác 10:00–12:00 cùng ngày. NV01 không được nhận trùng giờ. NV02 còn trống có thể xem đơn.
- [ ] Hủy đơn thứ hai. Khách đề nghị đổi ca đầu sang 14:00 cùng ngày. Trước khi NV01 phản hồi, lịch cũ vẫn được giữ. Thử từ chối, sau đó gửi lại và đồng ý. Chỉ khi đồng ý mới đổi giờ, không thu cọc lần hai.

### B06 — Hủy sát giờ

- [ ] Đặt trước khoảng 3 giờ, để NV01 nhận, chưa xuất phát hay đến nơi. Khách hủy. Trên 30.000đ cọc, hoàn **15.000đ**, nền tảng giữ **15.000đ**, nhân viên không nhận bồi thường.
- [ ] Lặp lại với đơn chưa có người nhận dù chỉ còn 3 giờ. Hoàn đủ **30.000đ**. Khi đã có người nhận và còn từ 5 giờ trở lên cũng hoàn đủ. Tránh đặt đúng mốc 5 giờ khi test bằng tay vì thời gian thao tác làm thay đổi kết quả.

### B07 — Ví không đủ và hết hạn

- [ ] Chọn ca 2 giờ, tuần sau, tạo chuỗi nhiều ca hoặc tăng thời lượng trong giới hạn đến khi cọc vượt số dư ví. Nếu không thể đạt mức này bằng lịch hợp lệ thì bỏ qua bài, không thay đổi ví trực tiếp.
- [ ] Xác nhận với ví. Chưa thu đủ thì không xuất hiện trên bảng. Không tạo đơn mới khi kiểm tra lại. Hủy yêu cầu hoặc chờ hết hạn mặc định 15 phút và một lượt xử lý nền. Không mất tiền.

### B08 — Ranh giới đặt ngay

- [ ] Chọn giờ sau 65 phút. Kiểm tra màn hình yêu cầu chọn cách cọc. Đổi thành sau 50 phút, chọn tiền mặt. Không cần cọc, không tạo chuỗi.
- [ ] Xác nhận khi không có nhân viên Online. Kiểm tra đơn không tự giao cho NV01 dù đã bật tự động. Sau khoảng 90 giây tìm kiếm, kiểm tra lựa chọn chờ hoặc hủy. Nếu chuyển sang đặt trước, xác nhận hủy miễn phí rồi xem lại báo giá mới.
- [ ] Thử đặt ngay bằng ví. Dịch vụ 2 giờ giữ đủ 300.000đ trước khi tìm người. Hủy khi chưa có người nhận sẽ nhả khoản giữ.

### B09 — Đến nơi, thanh toán và kết thúc ca

- [ ] Cần tài khoản và GPS hợp lệ ở điểm chăm sóc. Đặt trước hơn 60 phút, xác nhận lịch, chờ tới giờ. Khi gửi vị trí ngoài 100 m, không được xác nhận đến nơi.
- [ ] Nếu phần còn lại bằng ví, thử vào ca trước khi giữ 270.000đ. Hệ thống phải chặn. Thanh toán đủ rồi vào ca. Nếu quá hạn 15 phút từ mốc muộn hơn giữa giờ hẹn và lúc đến, có thể báo Admin.
- [ ] Với ca tiền mặt đủ 2 giờ, thu **270.000đ** sau ca. Thu nhập 255.000đ nên ví nhân viên chỉ trừ **15.000đ**. Nếu giờ thực tế ngắn hơn, đối chiếu số tiền theo quyết toán thực tế. Lưu báo cáo trước khi kết thúc. Tải lại và kiểm tra không quyết toán hai lần.

### B10 — Khách vắng mặt và bằng chứng

- [ ] Dùng ca tiền mặt đã xác nhận đến bằng GPS. Mốc 0 là thời điểm muộn hơn giữa giờ hẹn và lúc đến. Ghi nhận liên hệ phút 0, 5, 10 bằng dữ liệu thử. Không gọi số người thật. Trước phút 15 chưa được gửi báo cáo.
- [ ] Sau phút 15, gửi ảnh thử không chứa thông tin cá nhân và giải trình. Chờ Admin duyệt, chưa chia cọc. Nếu duyệt đơn đặt trước có cọc 30.000đ, mỗi bên nhận 15.000đ. Nếu từ chối, giữ nguyên cọc và trạng thái đã đến.
- [ ] Với đặt ngay tiền mặt không cọc, ca 300.000đ có phí 30.000đ khi được duyệt. Không tự trừ ví nếu không có đồng ý. Nợ còn lại chặn đặt mới. Kiểm tra khiếu nại được duyệt sẽ xóa nợ và hoàn phần đã thu.

### B11 — Quét thụ động và xác minh nâng cao

- [ ] Dùng tài khoản thử được phép kiểm thử sinh trắc học, có ảnh tham chiếu hợp lệ. NV01–NV10 chỉ dùng cho bảng đặt trước, không có ảnh thật để mở phiên.
- [ ] Đăng ký eKYC tại bước 3 và thử lại tại Ca của tôi. Khi đủ sáng và nhìn thẳng, camera tự thu ba ảnh, không bấm chụp. Máy ảnh tắt sau khi thu, hủy hoặc chuyển tab.
- [ ] Thử khi không thấy mặt, có hai người hoặc thiếu sáng. Giao diện hướng dẫn điều chỉnh, không tự cấp phiên.
- [ ] Kiểm tra kết quả đáng ngờ sẽ yêu cầu quét nâng cao ở lượt sau. Thực hiện đúng thứ tự vẫn phải qua kiểm tra chống giả mạo và đối chiếu danh tính. Từ chối quyền GPS không được mở phiên Online.
- [ ] Khi ngắt dịch vụ kiểm tra người thật ở môi trường thử, không được cấp kết quả eKYC hay phiên Online. Gửi lại lượt quét cũ phải bị từ chối.

### B12 — Địa chỉ và ghim bản đồ

- [ ] Với Geoapify, gõ địa chỉ ở Việt Nam, chọn gợi ý rồi xác nhận. Khi lỗi tra cứu địa chỉ, kiểm tra vẫn nhập được địa chỉ cho tọa độ đã ghim.
- [ ] Chuyển sang Google theo [hướng dẫn bản đồ](MAPS.md) và khởi động lại frontend. Kiểm tra ghim và hành trình dùng Google. Khi bỏ cả hai khóa, kiểm tra GPS và nhập tọa độ thủ công.
- [ ] Bật khóa theo [hướng dẫn bản đồ](MAPS.md). Thử tìm địa chỉ, kéo ghim sang lối vào, xác nhận rồi lưu với tên Nhà mẹ. Mở lại trang, kiểm tra địa chỉ mặc định.
- [ ] Lưu thêm một địa chỉ, đặt làm mặc định. Mở lại trang và thử chọn mục khác từ lịch sử. Hủy thao tác kéo bản đồ, kiểm tra vị trí trước đó còn nguyên.
- [ ] Xóa địa chỉ mặc định. Kiểm tra địa chỉ còn lại trở thành mặc định và đơn cũ giữ nguyên tọa độ. Khách khác không thấy sổ này.
- [ ] Nhân viên thử chọn vị trí trong hồ sơ. Sau khi nhận ca, mở liên kết chỉ đường và đối chiếu điểm đến. Khi từ chối GPS, vẫn chọn được điểm trên bản đồ.

## Phạm vi và cách chạy lại

- Tài khoản demo có trạng thái eKYC mô phỏng cục bộ để xem bảng. Không có giấy tờ, ảnh khuôn mặt hay phiên Online giả. Các bài cần quét mặt, GPS thực, nhân viên Online, người duyệt hoặc payOS cần điều kiện tương ứng. Không dùng tài khoản demo để xác minh sinh trắc học thật.
- Xem [cách cài đặt và tạo tài khoản thử](../README.md). Dùng cùng cổng PostgreSQL trong `.env` và Docker Compose. Nếu đổi cổng, cập nhật cả hai trước khi chạy migration.

**Chạy bằng Docker**. Dùng cách này khi backend Docker đã được cài đặt. Sau khi đổi mã nguồn cần build lại vì container không gắn trực tiếp thư mục mã nguồn.

```powershell
docker compose --env-file .env -f infra/docker-compose.yml --profile full up -d --build
npm --prefix frontend run dev
```

**Chạy bằng Node**. Chỉ dùng khi backend Docker đã dừng. Nếu hai backend cùng chạy, `localhost:3000` và `127.0.0.1:3000` có thể trả về hai phiên bản API khác nhau.

```powershell
docker start care_platform_postgres care_platform_redis
docker compose --env-file .env -f infra/docker-compose.yml --profile full up -d --build --no-deps liveness
node scripts/booking-demo-local.cjs
```

Mở cửa sổ PowerShell thứ hai tại thư mục gốc và chạy `npm --prefix frontend run dev`. Trình chạy demo dùng bộ ghép đơn Simple ở localhost, không cần Qdrant. Để bổ sung bản ghi còn thiếu, đặt biến môi trường `CAREMATCH_DEMO_PASSWORD` bằng mật khẩu demo và chạy `node scripts/seed-booking-demo.cjs --customer`. Không đặt lại số dư, mật khẩu hay lịch sử khi chạy lại.

## Ghi nhận lỗi

| Mã bài | Mã đơn, giờ thử | Tài khoản | Số dư trước và sau | Mong đợi | Thực tế và ảnh đã che dữ liệu | Đạt / lỗi |
|---|---|---|---|---|---|---|
| B01 | | | | | | |
