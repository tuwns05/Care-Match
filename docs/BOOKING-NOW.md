# Care-Match | Đặt ngay và phiên làm việc

## Khi đơn đặt trước còn 60 phút

Đơn đơn lẻ công khai chưa có người nhận sẽ mở đồng thời kênh Online và bảng đặt trước, giữ mã đơn, giờ hẹn và khoản giữ ví. Kết thúc 90 giây đầu chỉ chuyển kênh Online sang chờ. Khi đến giờ, khách có 15 phút chọn chờ thêm một lần tối đa 30 phút, đổi giờ hoặc hủy miễn phí. Hết hạn thì đóng tìm và giải phóng khoản giữ. Yêu cầu riêng chưa cho phép tìm thay và chuỗi chưa tách không được chuyển riêng thành đơn ngay.

Các mốc 90 giây và 15 phút chờ thêm trong phần dưới áp dụng cho đơn được tạo dưới dạng đặt ngay. [Quy tắc đặt trước V2](BOOKING.md) áp dụng kể cả khi có kênh Online.

Đặc tả nghiệp vụ câu 57–75. Đợt 9 và 10 đã có phiên Online, phân đơn tức thời và đơn kế tiếp. Đợt 11 đã có xác nhận xuất phát, theo dõi vị trí và tích hợp OSRM. Đọc cùng [đặt trước](BOOKING.md) và [kiểm thử thủ công](BOOKING-MANUAL-TEST.md).

## 1. Phiên nhận đơn của nhân viên

| Câu | Quyết định |
|---|---|
| 57 A | Nhân viên quét mặt để bắt đầu phiên Online, không phải khai giờ kết thúc. Có thể chủ động tắt nhận đơn. |
| 58 C | Đặt ngay dựa vào Online và GPS hiện tại. Đặt trước vẫn dựa vào lịch rảnh đã đăng ký, kể cả khi Offline. |
| 59 D | Cấu hình tự động hoặc thủ công riêng cho từng loại đơn. Đổi cấu hình không thay đổi ca đã nhận. |
| 66 D | Bỏ lỡ 2 lời mời liên tiếp thì cảnh báo, 3 lần thì tạm nghỉ. Sau 15 phút không phản hồi thì Offline. Chủ động từ chối không tính là bỏ lỡ. Không trừ uy tín khi chưa nhận. |
| 67 C | Mất Internet hoặc GPS đủ 60 giây thì ngừng phân đơn mới. Khôi phục trước 5 phút thì tiếp tục nếu phiên còn hợp lệ. Đủ 5 phút thì Offline. Giữ ca đang làm và báo khách khi mất kết nối. |
| 68 D | Sai 3 lần thì khóa Online 5 phút. Sai thêm 3 lần thì chuyển Admin xác minh. Không khớp hoặc phát hiện giả mạo mới tính lỗi. Lỗi camera, ánh sáng, mạng không tính. Không khóa tài khoản hoặc hủy lịch đặt trước. |
| 69 D | Yêu cầu quét lại sau 12 giờ, khi đổi thiết bị hoặc có bất thường. Nếu đang làm ca thì chờ hoàn thành. Tạm ngừng phân đơn mới cho tới khi xác minh thành công. |

Từ trạng thái tạm nghỉ có thể tiếp tục nếu phiên còn hợp lệ. Đã Offline thì phải quét lại. Quét mặt mở quyền nhận đơn ngay. Check-in tại địa điểm chăm sóc mới bắt đầu tính tiền.

### Xác minh khuôn mặt

- **Đăng ký eKYC**. Sau hai mặt CCCD, chọn Bắt đầu quét. MediaPipe tự thu ba ảnh trực diện khác nhau khi có một người trong khung, đủ sáng và giữ yên. Máy chủ cấp lượt quét có hạn 120 giây. Khi đạt kiểm tra, mã kết quả dùng một lần có hiệu lực 10 phút và gắn với tài khoản cùng ảnh đầu. Gửi hồ sơ để đối chiếu ảnh đó với CCCD và kiểm tra OCR. Nếu mã hết hạn, quay lại bước 3.
- **Vào ca**. Chọn Quét mặt vào phiên, cho phép camera và vị trí. Booking kiểm tra lượt quét, ảnh đã dùng, trạng thái hồ sơ và khóa tài khoản. eKYC đối chiếu ba ảnh với ảnh đăng ký. Nếu nghi ngờ giả mạo hoặc không khớp, lượt sau hướng dẫn nhìn thẳng rồi quay nhẹ theo thứ tự ngẫu nhiên, vẫn tự chụp và kiểm tra mô hình. Lỗi camera hoặc dịch vụ không cấp phiên. Không gửi ảnh eKYC tới khách.
- **Dịch vụ AI**. Container `liveness` chạy hai mô hình [MiniFASNet](https://github.com/minivision-ai/Silent-Face-Anti-Spoofing/tree/b6d5f04ad78778917853b25c778acef6d5626d15). eKYC gửi ảnh RGB và vùng mặt qua mạng nội bộ, không ghi ảnh xuống đĩa tại dịch vụ AI. Ảnh hồ sơ vẫn được lưu tại eKYC. Redis lưu mã xác minh và dấu vân tay của khung hình đăng ký tối đa 24 giờ. Không lưu giấy tờ trong Redis.
- **Giới hạn**. Ngưỡng thử nghiệm là trung bình ba khung hình từ 0,85 và mỗi khung từ 0,50. Đây là điểm mô hình, không phải xác suất danh tính chính xác. Trước khi triển khai thật cần đo tỷ lệ nhận nhầm và từ chối nhầm trên thiết bị mục tiêu. Kiểm tra riêng ảnh in, màn hình phát video, camera ảo và ảnh sinh tổng hợp. Mã một lần cùng kiểm tra ảnh trùng chưa chứng minh được toàn bộ nguồn hình là camera thật.

## 2. Khách chọn thời gian và hệ thống tìm người

**Câu 71.1 D.** Khách chọn càng sớm càng tốt hoặc một thời điểm cụ thể trong 60 phút tới, kể cả đúng phút 60. Hệ thống tìm ngay khi khách xác nhận. Trên 60 phút chuyển sang đặt trước. Nếu khách chọn giờ cụ thể, chỉ xét người có thể đến kịp.

**Câu 60–63.** Lọc người đang sẵn sàng, đủ chuyên môn và chứng chỉ, còn thời gian và đủ điều kiện nhận đơn. Mở rộng theo thời gian di chuyển dự kiến (ETA).

| Thời gian tìm | ETA tối đa | Thứ tự trong phạm vi |
|---|---|---|
| 0–30 giây | 15 phút | Tự động trước, sau đó thủ công |
| 30–60 giây | 30 phút | Tự động trước, sau đó thủ công |
| 60–90 giây | 45 phút | Tự động trước, sau đó thủ công |

Mỗi lượt mời tối đa 3 người thủ công cùng lúc, tối đa 30 giây. Nếu tất cả từ chối thì chuyển sớm. Người đầu tiên xác nhận hợp lệ nhận ca, các lời mời còn lại bị thu hồi. Ví dụ, người thủ công cách 5 phút được mời trước người tự động cách 20 phút. Trong cùng nhóm, xếp hạng theo ETA 40%, chuyên môn 25%, đánh giá 15%, uy tín 10%, kinh nghiệm 10%.

**Câu 64 D và 65 C.** Sau 90 giây chưa có người, khách chọn chờ thêm, chuyển sang đặt trước hoặc hủy miễn phí. Nếu chọn chờ, treo đơn tối đa 15 phút, tìm lại mỗi 60 giây hoặc khi có người mới Online. Nhân viên thủ công có thể tự nhận. Không gửi lại lời mời cho người đã từ chối. Khách có thể hủy miễn phí trước phân công. Hết thời gian chờ thêm thì hủy, trả tiền giữ và thông báo.

**Câu 70 D.** Giờ dự kiến kết thúc ca mới cộng thời gian đi đến khách kế tiếp và 30 phút dự phòng phải không muộn hơn giờ hẹn kế tiếp. Ví dụ, kết thúc lúc 13:20, di chuyển 25 phút và dự phòng 30 phút thì chỉ kịp lịch từ 14:15. Không phân ca này nếu đã có lịch 14:00.

### Tự động tìm đơn kế tiếp

Áp dụng cho nhân viên đang Online và bật Auto Accept cho đơn đặt ngay. Không bổ sung dashboard hiệu suất nhân viên. Các quy tắc uy tín và xử lý bỏ lỡ lời mời đã chốt vẫn giữ nguyên.

- Đề xuất bắt đầu tìm trước khi ca hiện tại kết thúc 15 phút. Chỉ nhận trước tối đa một đơn kế tiếp. Nhân viên vẫn ở trạng thái đang chăm sóc cho tới khi hoàn tất ca hiện tại.
- Chỉ xét đơn có thể đến đúng hẹn sau khi cộng thời gian di chuyển và 30 phút dự phòng. Kiểm tra cả khoảng trống sau đơn mới theo câu 70. Không nhận đơn yêu cầu đến sớm hơn thời điểm có thể đáp ứng.
- Ví dụ, ca A dự kiến kết thúc lúc 10:00. Nếu đi đến B mất 15 phút, chỉ có thể nhận B từ 10:45. Trong lúc chờ, khách B thấy giờ đến dự kiến, không thấy vị trí hoặc địa chỉ của khách A.
- Nếu ca A kéo dài, tính lại giờ đến. Khi không còn đủ thời gian, báo khách B và tìm người thay cho B, giữ nguyên ca A. Không thu phí hủy của khách B do hệ thống đổi người. Nếu B đã hủy, dừng mọi tác vụ của B.

### Xác nhận bắt đầu di chuyển sau Auto Accept

1. Hệ thống tự phân công và thông báo cho nhân viên. Khách thấy “Đã phân công · Chờ nhân viên xuất phát”. Nhân viên không cần nhận đơn lần hai.
2. Với đơn cần đi ngay, nhân viên có 60 giây từ khi phân công để bấm **Bắt đầu di chuyển**. Với đơn kế tiếp hoặc đơn hẹn giờ, đếm từ giờ cần xuất phát. Khi ca trước kéo dài khiến không kịp giờ, hệ thống tìm người thay thế. Kiểm tra lại lịch, GPS và hiệu lực phiên trước khi cho xuất phát.
3. Khi nhân viên xác nhận, chuyển sang “Đang di chuyển” và cập nhật ETA. Thao tác bấm nút không thay thế bằng chứng GPS khi xét phí hủy, cũng không bắt đầu tính giờ chăm sóc.
4. Hết hạn mà chưa xác nhận, kiểm tra lại trạng thái để tránh thu hồi nhầm. Nếu nhân viên đã đến hoặc đã xác nhận hợp lệ thì dừng bộ đếm. Nếu chưa, thu hồi phân công, thông báo hai bên và tìm người khác trong thời gian tìm còn lại. Không giao lại ngay cho người vừa bỏ lỡ, không giữ tiền lần hai. Nếu đã hết thời gian tìm, áp dụng lựa chọn ở câu 64.

Tham khảo [ShopeeFood Driver về nhận đơn kế tiếp](https://driver.shopeefood.vn/tin-tuc/moi-cap-nhat-chuc-nang-tu-dong-nhan-don-ke-tiep/) và [hướng dẫn nhận đơn](https://driver.shopeefood.vn/tin-tuc/huong-dan-nhan-don-tren-ung-dung-shopeefood-driver/). Care-Match dùng mốc 60 giây để xác nhận xuất phát và dành thời gian dự phòng giữa hai ca chăm sóc.

## 3. Theo dõi di chuyển và thực hiện ca

**Câu 75 D.** Chỉ khách của đơn đã phân công được xem vị trí nhân viên nhận đơn. Hiển thị bản đồ, tuyến đường, ETA và trạng thái di chuyển. Cập nhật GPS mỗi 10–15 giây khi di chuyển. Thông báo khi sắp đến hoặc có nguy cơ đến muộn. Dừng chia sẻ khi đã đến hoặc hủy đơn. Nếu thay người, thu hồi quyền xem người cũ ngay khi kết thúc phân công.

**Câu 71.2 A.** Sau khi xác minh đến nơi bằng GPS, nhân viên có thể check-in sớm mà không cần khách duyệt. Tính tiền từ check-in và giữ đủ thời lượng đặt. Ví dụ, khách hẹn 08:45 trong 2 giờ, check-in lúc 08:25 thì dự kiến kết thúc lúc 10:25. Thời gian di chuyển không tính tiền.

**Câu 72 B.** Trễ từ 15 phút thì ghi vi phạm và trừ điểm uy tín. Nhân viên có 48 giờ gửi lý do và bằng chứng cho Admin. Nếu duyệt, hoàn điểm, vô hiệu hóa vi phạm và tính lại thời gian khóa tự động. Nếu từ chối, giữ phạt. Lưu lịch sử và quyết định để đối soát. Mốc 15 phút là ngưỡng phạt, không tự động hủy đơn.

## 4. Hủy và phụ phí

**Câu 73 D.** Trong 5 phút đầu từ khi nhận đơn, khách hủy miễn phí. Sau đó, trước khi bắt đầu chăm sóc, chỉ thu 10% giá dịch vụ gốc nếu GPS xác nhận nhân viên đang di chuyển hoặc đã đến và nhân viên không trễ. Nếu chưa di chuyển hoặc trễ thì miễn phí. Nhân viên hưởng toàn bộ phí hủy thực thu.

**Câu 74 E.** Admin có thể bật hoặc tắt phụ phí và chọn mức cố định hoặc phần trăm. Mặc định tắt. Hiển thị riêng trước khi khách xác nhận. Phí hủy tính trên giá gốc, không cộng phụ phí.

## 5. Điểm cần chốt trước khi vận hành

- Tỷ lệ phụ phí dành cho nhân viên. Mức 100% mới là đề xuất.
- Số điểm trừ khi trễ và mốc đối chiếu. Đề xuất dùng giờ khách chọn hoặc giờ đến dự kiến đã thông báo lúc nhận đơn, tránh dời mốc phạt khi ETA thay đổi. Cần phân biệt đến muộn với đến đúng giờ nhưng khách chưa sẵn sàng.
- Đợt 10 tạm cho khách 15 phút để phản hồi sau khi tìm hết 90 giây. Khi giờ hẹn đã qua, chỉ cho đổi sang đặt trước hoặc hủy. Cần xác nhận thời hạn này trước khi vận hành.
- Cách xác nhận di chuyển khi GPS gián đoạn, ngưỡng thông báo sắp đến và cách xử lý nếu giờ bắt đầu thực tế khiến ca sau có nguy cơ trễ.
