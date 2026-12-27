# Đợt 12 — Thanh toán, quyết toán và xử lý vi phạm

Thiết kế tiếp nối [Booking V2](2026-12-27-booking-v2.md). Đây là kế hoạch triển khai, chưa thay đổi giao dịch đang chạy. Các quy tắc dưới đây thay thế đề xuất cũ trong phạm vi đợt 12.

## Thu tiền

| Loại đơn | Trước khi tìm người | Trước khi bắt đầu chăm sóc | Khi hoàn thành |
|---|---|---|---|
| Đặt ngay, tiền mặt | Không cọc | Kiểm tra hạn mức nhân viên khi nhận | Khách trả trực tiếp, trừ phí qua ví nhân viên |
| Đặt ngay, chuyển khoản | Xác nhận đủ tiền qua QR payOS | Kiểm tra giao dịch | Quyết toán |
| Đặt ngay, ví | Giữ tiền theo luồng hiện tại | Kiểm tra khoản giữ | Quyết toán |
| Đặt trước, mọi phương thức | Cọc 10% giá gốc qua ví hoặc QR payOS | Chuyển khoản phần còn lại hoặc giữ phần còn lại trong ví. Nếu chọn tiền mặt thì thu sau ca | Khấu trừ cọc đúng một lần và quyết toán toàn ca |

- Cọc trước khi mở bảng, mời đích danh hoặc tìm Online. Thu một lần cho toàn chuỗi, phân bổ theo giá gốc từng ca. Ví dụ 12 ca giá 500.000đ cần cọc 600.000đ, mỗi ca dùng 50.000đ.
- Hạn cọc mặc định 15 phút, Admin chỉnh được. Hiển thị đếm ngược, hết hạn đóng yêu cầu và hủy QR. Tiền đến muộn đi vào quy trình hoàn, không mở lại đơn.
- Nếu thiếu tiền khi nhân viên đến, khách có 15 phút thanh toán, nạp ví hoặc đổi sang tiền mặt nếu nhân viên đủ hạn mức. Chưa tính công khi chờ. Hết hạn cho báo cáo Admin, không tự phạt nhân viên.
- Ví dụ giá 500.000đ, cọc 50.000đ, phí 15%, không phụ phí. Nhân viên hưởng 425.000đ. Nếu đã thu 450.000đ tiền mặt, chỉ trừ ví 25.000đ. Nếu nền tảng thu đủ, cộng ví 425.000đ.

## Hủy, hoàn và khách không xuất hiện

| Tình huống đặt trước | Hoàn khách | Nhân viên | Nền tảng |
|---|---:|---:|---:|
| Chưa có người nhận, lỗi hệ thống hoặc nhân viên hủy mà không tìm được người thay | 100% cọc | 0 | 0 |
| Hủy còn từ 5 giờ trở lên | 100% cọc | 0 | 0 |
| Hủy còn dưới 5 giờ, chưa đủ bằng chứng di chuyển hợp lệ | 50% cọc | 0 | 50% cọc |
| Hủy sát giờ khi GPS xác minh đã di chuyển hoặc đến nơi và nhân viên không trễ | 0 | 50% cọc | 50% cọc |
| Đơn tiền mặt, khách không xuất hiện, Admin đã duyệt | 0 | 50% cọc | 50% cọc |

Không thu phí hủy lần hai hay trừ thêm hoa hồng trên bồi thường. Tách riêng phần ngoài cọc đã thu hoặc tạm giữ. Hoàn ví về ví. Với chuyển khoản, cho khách chọn ví hoặc ngân hàng. Lưu lý do, trạng thái và mã đối soát.

**Bằng chứng cho đơn tiền mặt.** Chờ từ mốc muộn hơn giữa giờ hẹn và lúc GPS xác nhận đến. Gọi ở phút 0, 5 và 10. Nhắc khách, cho phép báo cáo sau 15 phút không phản hồi. Admin kiểm tra GPS, thời gian, ảnh lịch sử gọi và giải trình. Giữ nguyên cọc đến khi có quyết định.

**Đặt ngay tiền mặt không có cọc.** Sau khi Admin duyệt, khoản phạt bằng 10% giá gốc, mặc định tối thiểu 30.000đ và tối đa 100.000đ, Admin chỉnh được. Hệ thống ứng ngay 50% cho nhân viên. Thu từ số dư khả dụng của khách theo điều khoản đã đồng ý, ghi nợ phần thiếu. Nếu chưa có đồng ý thì không tự trừ ví. Chặn đơn mới đến khi trả đủ qua ví hoặc QR, giữ các lịch đã xác nhận. Khoản thu sau này bù tiền ứng, không cộng nhân viên lần hai. Khiếu nại thành công thì hoàn phần đã thu và xóa nợ tương ứng.

## Cấu hình và khiếu nại

- Admin bật riêng phụ phí đặt ngay, ban đêm, cuối tuần và ngày lễ theo thời gian, mức cố định hoặc phần trăm. Mặc định tắt. Hiện từng khoản trước khi khách xác nhận. Tính cọc và phí hủy trên giá gốc.
- Phương án 17D kết hợp cảnh báo, tăng mức phạt khi tái phạm, hồi điểm và xét bằng chứng. Cho nhân viên 48 giờ gửi khiếu nại. Khi duyệt, vô hiệu hóa vi phạm, hoàn điểm và tính lại khóa từ lịch sử. Lưu người duyệt, thời gian, lý do và kết quả.
- Mức tham khảo để Admin cấu hình, chưa tự kích hoạt: trễ từ 15 phút trừ 3 điểm, bỏ xác nhận lần đầu cảnh báo, tái phạm trong 30 ngày trừ 5, hủy sát giờ vô lý trừ 10, bỏ ca trừ 20. Năm ca liên tiếp không vi phạm cộng 3, tối đa 100.

## Thứ tự triển khai và nghiệm thu

- [ ] **12.1 — Báo giá và cấu hình.** Lưu giá gốc, từng phụ phí, cọc, phần còn lại và phiên bản chính sách theo ca. Kiểm tra ca qua đêm, ngày lễ trùng cuối tuần, làm tròn và giá đã chốt.
- [ ] **12.2 — Cọc và payOS.** Nối Booking với Payment, ví và `payos.provider.ts`. Kiểm tra chữ ký, số tiền, mã đơn, giao dịch lặp, QR hết hạn, thanh toán đến muộn và trường hợp còn dưới 60 phút sau khi cọc. Chỉ mở tìm người một lần.
- [ ] **12.3 — Check-in và quyết toán.** Kiểm tra tiền trước check-in, tính giờ từ check-in hợp lệ, đối soát tại `wallet/booking-ledger.ts`. Thử đủ sáu tổ hợp cọc và thanh toán còn lại, chuyển phương thức và mất kết nối lúc quyết toán.
- [ ] **12.4 — Hủy và hoàn.** Kiểm thử đúng mốc 5 giờ và hai phía, GPS thiếu hoặc trễ, hủy một ca hoặc cả chuỗi, trả lại phần ngoài cọc, thao tác hoàn lặp.
- [ ] **12.5 — Khách vắng mặt.** Xây dựng màn hình gửi bằng chứng, duyệt hoặc từ chối, ứng tiền và thu nợ. Kiểm thử giới hạn phạt, số dư thiếu, duyệt hai lần, hoàn tác khiếu nại và quyền xem bằng chứng.
- [ ] **12.6 — Uy tín.** Nối sự kiện trễ, bỏ ca, hủy và bỏ xác nhận với lịch sử điểm hiện tại. Kiểm thử hồi điểm, hạn 48 giờ, khiếu nại được duyệt sau khi đã khóa và chống phạt trùng.
- [ ] **12.7 — Hồi quy.** Kiểm tra đơn cũ, ví âm, chuỗi, đổi lịch và thay người. Đối chiếu tổng tiền đã thu, hoàn, ứng, nợ và thu nhập từng ca. Chuyển kiểm thử tích hợp Docker sang đợt 13.

## Cần chốt trước khi bật thu phí

- Cách cộng dồn và phân chia phụ phí. Các tỷ lệ 10%, 20%, 10%, 30% mới là ví dụ.
- Quy tắc hủy đơn đặt ngay so với đặt trước, gồm ưu tiên miễn phí 5 phút đầu nếu áp dụng.
- Cách xử lý khi Admin từ chối bằng chứng khách vắng mặt hoặc duyệt khiếu nại sau khi đã ứng tiền.
