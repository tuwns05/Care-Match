# Đề xuất Cải tiến API và Thiết kế (Proposals)

Theo quy tắc làm việc mục 5.1: *"Danh sách API là nguồn chuẩn: không tự thêm, đổi tên hay bỏ endpoint. Nếu thấy cần thay đổi, ghi đề xuất vào docs/PROPOSALS.md rồi tiếp tục theo bản chuẩn."*

Hệ thống hiện tại cài đặt **chính xác 100%** các endpoint theo bảng «API cơ bản». Dưới đây là các đề xuất ghi nhận để xem xét ở các giai đoạn tiếp theo:

| STT | Service liên quan | Đề xuất | Lý do | Trạng thái |
| :-: | --- | --- | --- | :-: |
| 1 | `booking-process-service` | Bổ sung một endpoint nội bộ `GET /internal/bookings/:id/participants` để `notification-service` (khi gửi/đọc tin nhắn đơn) và `care-record-service` (khi ghi/xem hồ sơ chăm sóc) kiểm tra người dùng hiện tại có phải là `customer_id` hoặc `caregiver_id` của đơn hay không. | Mục 3 kiến trúc có nêu: *"Các service khác chỉ gọi lại nó qua /internal đã ghi rõ (báo kết quả thanh toán, kiểm tra đơn và người tham gia đơn)"*, nhưng trong bảng «API cơ bản» mục 3.7 mới liệt kê `POST /internal/bookings/:id/payment-result`. | Đề xuất cho Giai đoạn 2 & 3 |
| 2 | `profile-service` | Bổ sung endpoint nội bộ `POST /internal/caregivers/verify-batch` (hoặc dùng lại `GET /caregivers/:id` / `index-feed`) để `booking-process-service` kiểm tra nhanh Top 3 ứng viên (còn `APPROVED` và chứng chỉ còn hạn) ngay trước khi gửi lời mời nhận ca. | Bản tổng hợp mục 3 yêu cầu kiểm tra lại Top 3 với dữ liệu gốc ngay trước khi mời để tránh độ trễ đồng bộ chỉ mục Qdrant. | Đề xuất cho Giai đoạn 3 |
| 3 | `profile-service`, `ekyc-service`, `auth-service` | Bổ sung endpoint Admin `POST /caregivers/:id/verify-certificates` (202 Accepted) và `GET /caregivers/:id/certificate-verifications` ở `profile-service`, cùng 2 endpoint nội bộ chỉ đọc `GET /internal/ekyc/users/:userId` (`ekyc-service`) và `GET /internal/users/:id` (`auth-service`). | Phục vụ bot kiểm tra chứng chỉ hành nghề y chạy nền qua BullMQ, đối chiếu họ tên từ eKYC/Auth với cổng tra cứu công khai trước khi Admin duyệt hồ sơ mà vẫn giữ cách ly Database-per-Service. | Đã triển khai |
