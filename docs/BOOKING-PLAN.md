# Kế hoạch triển khai Booking

## Booking V2

[Checklist 11.1–11.8](superpowers/plans/2026-12-27-booking-v2.md) · [Quy tắc hiện tại](BOOKING.md). Các báo cáo đợt 1–11 phía dưới là mốc trước V2.

| Đợt | Đã thay đổi | Ngoại lệ và kiểm tra |
|---|---|---|
| 11.1 | Lưu V2 trong dispatch, kiểm tra ngày cuối, số tuần và số ca trước khi giữ tiền | Dùng chung thời điểm tạo, test phút 60 và thêm 1 giây. Đơn cũ giữ luồng cũ. |
| 11.2 | Lọc nhân viên theo địa chỉ hồ sơ và điều kiện chuyên môn dùng chung với SimpleMatching. Lịch đã nhận tạo riêng ở Scheduling | Bảng dùng dữ liệu hồ sơ kể cả khi cấu hình Qdrant. Không cần lịch AVAILABLE. Khi hủy xóa dòng lịch tạo riêng. |
| 11.3 | Trang đơn đặt trước có lọc và phân trang. Phạm vi mở dần 10, 20, 30 km theo thời gian, giới hạn bởi Admin và nhân viên | Không gửi địa chỉ chính xác hoặc ghi chú thô. Xếp hạng theo khoảng cách, độ gần giờ, thời gian chờ và chuyên môn bổ sung. |
| 11.4 | Khóa theo đơn và nhân viên, xét giờ theo ngày Việt Nam, kiểm tra lại lịch khi nhận | Từ chối phiên bản lời mời cũ. Nếu giao dịch Booking lỗi sau khi gọi dịch vụ khác thì thử gỡ lịch và nhả cam kết tiền mặt. Cần xử lý log Assignment reconciliation required nếu bù trừ thất bại. |
| 11.5 | Worker đọc lại trạng thái và mở thêm kênh Online khi còn 60 phút | Không tạo đơn thứ hai. Quá 90 giây không đóng bảng đặt trước. Không mở công khai đơn riêng chưa cho phép. |
| 11.6 | Nhận trọn chuỗi, tách khi được phép, chuyển cả chuỗi, xử lý hạn đích danh | Scheduling và Payment hỗ trợ tối đa 366 ca. Tác vụ phục hồi khoản giữ ví của lịch đã hủy chạy sau 5 phút. |
| 11.7 | Xác nhận giữ ca, yêu cầu đổi giờ, phản hồi và tìm thay | Xác nhận giữ ca tách khỏi xuất phát. Kiểm tra phiên bản yêu cầu, giữ lịch cũ nếu đổi thất bại. |
| 11.8 | Admin tại `/admin/booking-rules`, lưu lịch sử cấu hình theo tài khoản | Cờ enabled chỉ chi phối đơn mới. Đơn V2 đang mở cần tiếp tục chạy worker V2. |

### Triển khai và kiểm tra

1. Sao lưu dữ liệu, áp dụng các migration đợt 9–10 và [ScheduledBoard](../apps/booking-process-service/src/database/migrations/1700000057000-ScheduledBoard.ts) trên Booking. Cập nhật Scheduling và Payment trước Booking, sau đó cập nhật frontend. V2 mặc định bật khi chưa có lịch sử cấu hình. Thử trên môi trường kiểm thử trước khi áp dụng cho khách thật.
2. GET và POST `/api/v1/bookings/rules` đọc và lưu cấu hình, chỉ Admin được ghi. Mặc định kỹ thuật cho phép 90 ngày, 12 tuần, 84 ca, bán kính tối đa 30 km, 24 giờ mỗi ngày, hạn đổi 60 phút, điểm trừ 0. Cần đặt mức giờ phù hợp từng dịch vụ và xác nhận chính sách trước vận hành.
3. GET `/api/v1/bookings/scheduled/offers` tải bảng. POST `/api/v1/bookings/:id/invitation/respond` kèm fromBoard và offerVersion nhận hoặc từ chối. POST `/api/v1/bookings/:id/scheduled-action` kèm version xử lý yêu cầu đổi, duyệt, từ chối, xác nhận, tìm thay, chờ, tách hoặc hủy.
4. Nếu phát hiện lỗi, tắt V2 cho đơn mới. Giữ các dịch vụ tương thích đến khi xử lý xong đơn V2. Không hạ migration khi còn đơn đang hoạt động.

### Kết quả cục bộ

Jest đạt 138/138 test trong 23 bộ liên quan. TypeScript backend, build frontend và 3 test mốc lịch phía khách đạt. Vite cảnh báo gói chính khoảng 757 kB. PGlite chạy migration lên và xuống, cấu hình, truy vấn worker, hai yêu cầu nhận cùng đơn, tạo chuỗi 12 và 57 ca, từ chối chồng lịch. Thử nghiệm dùng giao dịch tuần tự, mô phỏng repository và dịch vụ ngoài.

Chưa áp dụng migration lên database ứng dụng. Chưa thử trên trình duyệt với API thật, nhiều kết nối PostgreSQL, gián đoạn giữa các dịch vụ hay nhóm người dùng thật. Đợt 13 cần kiểm tra các trường hợp này qua Gateway và Docker, đối soát ví, giám sát ca trùng và thông báo lặp. Đợt 12 tiếp tục phí, xử phạt và bằng chứng.

Đọc cùng [đặc tả nghiệp vụ](BOOKING.md). Kết quả dưới đây áp dụng cho đơn mới dùng ví và tiền mặt. Đơn cũ và các nhánh PAYOS, MOCK vẫn dùng luồng tương thích. Các đợt triển khai thực tế có thứ tự khác với đề xuất kỹ thuật ban đầu ở cuối tài liệu.

## Đợt 9 — Phiên Online cho đặt ngay

[Đặc tả câu 57–75](BOOKING-NOW.md) đã được tổng hợp. Các kết quả kiểm thử đợt 1–8 bên dưới chưa bao gồm luồng đặt ngay.

**Phạm vi đã viết trong mã nguồn**

- Nhân viên mở khu vực làm việc, chọn tự động hoặc thủ công cho đơn ngay rồi bấm Quét mặt vào phiên. Cho phép camera và vị trí. Chụp chính diện, quay trái và phải theo thứ tự ngẫu nhiên. Mỗi lượt có hiệu lực 2 phút. eKYC kiểm tra một khuôn mặt trong từng ảnh, hướng quay và độ khớp với selfie đã duyệt. Booking kiểm tra hồ sơ được phê duyệt trước khi mở phiên.
- Không lưu ảnh quét mới vào cơ sở dữ liệu. Dấu băm của ảnh dùng để phát hiện gửi lại cùng dữ liệu trong 12 giờ. Ba khung hình và kiểm tra hướng quay chưa đủ để xác nhận khả năng chống giả mạo bằng video hoặc ảnh được chỉnh sửa. Chưa kiểm thử camera thật hay hiệu chỉnh ngưỡng trên thiết bị.
- Chỉ tính sai khi kết quả đối chiếu là không khớp. Sai lần thứ 3 khóa 5 phút, lần thứ 6 chờ Admin. Admin vào Duyệt hồ sơ nhân viên, kiểm tra danh tính và cho phép quét lại. Thao tác mở khóa không cấp phiên. Quét thành công đặt lại bộ đếm.
- Mã phiên lưu theo tab. Phiên mới thay thế phiên trước. Cập nhật vị trí mỗi 15 giây trong khu vực nhân viên, chỉ giữ tọa độ gần nhất. Không có cập nhật từ 60 giây thì ngừng đủ điều kiện nhận đơn, từ 5 phút thì Offline. Hết 12 giờ hoặc tạm nghỉ đủ 15 phút phải quét lại. Tắt phiên hoặc hết hạn không hủy ca đang thực hiện. Trình duyệt hạn chế chạy nền có thể làm ngắt phiên.
- Nhân viên dùng GET `/bookings/online/me` và POST `/bookings/online/{mode,challenge,verify,ping,control}`. Admin dùng GET `/bookings/online/reviews` và POST `/bookings/online/reviews/:id/reset`. Các đường dẫn đi qua tiền tố `/api/v1`.
- Khi triển khai cần chạy [migration WorkSessions](../apps/booking-process-service/src/database/migrations/1700000055000-WorkSessions.ts) cho booking-process-service và cập nhật Gateway, Profile, eKYC, Booking cùng frontend. Booking dùng EKYC_SERVICE_URL, mặc định cổng 3009 trên máy cục bộ. Chưa áp dụng migration vào database ứng dụng.
- Bỏ lỡ lời mời, gửi cảnh báo khách khi mất mạng, xác minh lại do sự kiện bất thường và kiểm tra xung đột ca sẽ được nối khi có luồng phân đơn. Hiện Online chưa tự phát sinh đơn và không làm thay đổi cách nhận lịch đặt trước.

**Kiểm thử đợt 9 trên máy cục bộ**

TypeScript backend và frontend đã qua. Jest đạt 97/98 test trong 19 bộ, bao gồm phiên Online và nhận diện khuôn mặt. Test đọc QR nhỏ trên CCCD quá hạn 20 giây cả khi chạy riêng. Bản sao tạm với giới hạn 90 giây đạt 6/6 test OCR. Giữ nguyên giới hạn trong mã nguồn.

Đã chạy thử migration và các tình huống ảnh trùng, mất GPS, khóa, mở khóa và thay phiên trên PGlite với kết quả đối chiếu khuôn mặt và hồ sơ giả lập. Chưa chạy tích hợp Docker hoặc thử camera thật.

## Đợt 10 — Phân đơn đặt ngay

- Khách chọn **Càng sớm càng tốt** hoặc giờ cụ thể trong 60 phút tới, gồm phút 60. Ca lẻ dùng ví hoặc tiền mặt, không chọn đích danh. Lịch xa hơn vẫn dùng lịch rảnh. Giờ hiển thị sau phân công là giờ dự kiến bắt đầu, chưa tính công.
- Mỗi 30 giây mở rộng giới hạn di chuyển từ 15 lên 30 rồi 45 phút. Ưu tiên tự động trong từng vòng, sau đó mời tối đa ba người thủ công. Nếu tất cả từ chối, mời nhóm khác trong thời gian còn lại. Điểm theo ETA, chuyên môn, đánh giá, uy tín, kinh nghiệm lần lượt là 40%, 25%, 15%, 10%, 10%. GPS dùng cho ETA. Tạm ước lượng khoảng cách thẳng nhân 1,3 với vận tốc 20 km/h, tối thiểu một phút. Chưa xét giao thông thực tế.
- Booking khóa đơn, kiểm tra lại phiên Online, lịch và điều kiện khi nhận. Scheduling khóa theo nhân viên, tạo dòng BOOKED riêng, không cần lịch rảnh. Hủy đơn ngay xóa dòng này. Lời mời hết hạn hai lần liên tiếp sẽ cảnh báo, lần ba tạm nghỉ. Từ chối chủ động đặt lại bộ đếm và loại khỏi các vòng sau của đơn.
- Sau 90 giây, vào **Lịch đã đặt** để chờ thêm, đặt trước hoặc hủy miễn phí. Tạm cho 15 phút phản hồi. POST `/api/v1/bookings/:id/search-choice` nhận `action=wait` hoặc `action=schedule` kèm `startTime` ISO sau hơn một giờ trong 60 ngày. Giữ mã đơn, thời lượng và khoản giữ ví. Chờ thêm tối đa 15 phút hoặc đến giờ hẹn nếu sớm hơn. Tìm lại mỗi phút hoặc khi có phiên mới. Quá hạn giải phóng tiền giữ và thông báo. Worker kiểm tra mỗi 3 giây, có thể trễ khi hàng đợi bận.
- [Đơn kế tiếp](BOOKING-NOW.md#tự-động-tìm-đơn-kế-tiếp) chỉ dành cho tự động trong 15 phút cuối. Kiểm tra di chuyển và dự phòng 30 phút cả trước và sau. Nếu ca trước kéo dài khiến không kịp giờ, giữ ca đang làm và tìm người khác cho ca kế tiếp, thông báo hai bên. Không chia sẻ vị trí ca trước.
- Khi triển khai cần chạy [migration InstantSlots](../apps/scheduling-service/src/database/migrations/1700000056000-InstantSlots.ts) trong Scheduling cùng WorkSessions của đợt 9 trong Booking. Chưa áp dụng vào cơ sở dữ liệu ứng dụng. Kiểm thử tích hợp Docker, thông báo mất kết nối và theo dõi di chuyển còn chờ.

**Kiểm thử cục bộ đợt 10**

TypeScript backend và frontend đã qua. Jest đạt 72/72 test trong 12 bộ Booking, Matching và Scheduling. PGlite chạy được các migration, câu truy vấn quét, hai yêu cầu nhận cùng đơn và kiểm tra trùng lịch. Thử nghiệm dùng dịch vụ giả lập và giao dịch tuần tự của PGlite. Cần kiểm tra tranh chấp trên nhiều kết nối PostgreSQL thật khi chạy Docker.

## Đợt 11 — Xuất phát và theo dõi hành trình

- Phương án C dùng GPS lọc sơ bộ, ưu tiên tự động trong phạm vi ước tính rồi gọi [OSRM Table](https://project-osrm.org/docs/v5.24.0/api/#table-service) cho tối đa 10 ứng viên trong một yêu cầu. Áp dụng lại giới hạn 15, 30, 45 phút và xếp hạng bằng thời gian đi theo tuyến. Chỉ dùng lại kết quả trong cùng giao dịch khi tọa độ không đổi. Người ngoài nhóm 10 có thể có đường đi nhanh hơn thực tế. Khoảng cách đến ca sau vẫn ước lượng theo GPS.
- Nhân viên vào **Ca rảnh & Nhận ca** trên tab đã quét mặt, bấm **Bắt đầu di chuyển**. POST `/api/v1/bookings/:id/depart` nhận mã phiên. Đơn tự động có 60 giây kể từ mốc muộn hơn giữa lúc phân công và giờ hẹn trừ thời gian đi. Đơn thủ công không bị thu hồi theo bộ đếm này. Máy chủ kiểm tra ca, phiên, GPS và ca trước. Chỉ bắt đầu chia sẻ khi đã xuất phát, chưa tính giờ chăm sóc.
- Khi đủ 60 giây, worker khóa đơn và kiểm tra lại. Nếu đã xuất phát, đến nơi hoặc đang chờ duyệt GPS thì không thu hồi. Nếu chưa, giải phóng lịch và cam kết tiền mặt, giữ nguyên khoản giữ ví, loại người vừa bỏ lỡ, thông báo hai bên và tiếp tục theo thời gian tìm còn lại. Hết vòng tìm ban đầu thì khách chọn cách tiếp tục. Hết chờ thêm thì áp dụng quy tắc hết hạn đợt 10.
- Khách vào **Lịch đã đặt**. GET `/api/v1/bookings/:id/journey` kiểm tra chủ đơn, phân công, trạng thái và thời điểm GPS. Chỉ trả vị trí cập nhật sau xuất phát, còn mới dưới 60 giây, không có ca khác đang chăm sóc hoặc đã đến. Kiểm tra lại phân công khi nhận kết quả định tuyến. Dừng cấp vị trí khi đến, hủy hoặc thay người. Trình duyệt tải lại mỗi 15 giây, nên có độ trễ trước khi bản đồ cũ biến mất.
- [OSRM Route](https://project-osrm.org/docs/v5.24.0/api/#route-service) cung cấp tuyến và thời gian đi. Leaflet tải riêng khi xem bản đồ, sử dụng [nền bản đồ OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/). Trình duyệt yêu cầu các ô bản đồ theo khu vực hiển thị. Mỗi chuyến cảnh báo khách tối đa một lần mỗi loại khi còn tối đa 5 phút, giờ đến dự kiến trễ hơn 1 phút hoặc thiếu cập nhật GPS sau phút đầu. Các ngưỡng cảnh báo là mặc định kỹ thuật, không dùng để tính phạt.

### Cấu hình và kiểm thử đợt 11

Đặt `OSRM_URL` trong môi trường Booking hoặc môi trường Compose trỏ tới máy chủ OSRM được phép xử lý tọa độ, có dữ liệu đường tại khu vực phục vụ và hỗ trợ `/table/v1/driving`, `/route/v1/driving`. Ví dụ `OSRM_URL=http://osrm:5000` nếu có dịch vụ tương ứng trên cùng mạng. Compose chỉ chuyển biến môi trường, chưa cung cấp máy chủ hay dữ liệu đường. Không dùng máy chủ demo công cộng mặc định. Chưa có dữ liệu kẹt xe thời gian thực.

Khi thiếu cấu hình, lỗi mạng hoặc quá 2 giây, dùng công thức GPS của đợt 10 và chỉ hiển thị hai điểm, không vẽ tuyến giả. Nếu ma trận trả thời gian null cho ứng viên thì loại vì không có đường đi.

TypeScript hai phía và build frontend thành công. Vite cảnh báo kích thước gói chính hơn 500 kB. Jest đạt 81/81 test trong 13 bộ. Đã thử truy vấn worker, nhận đơn, xuất phát, đọc tuyến và ngừng chia sẻ khi đến bằng PGlite và HTTP giả lập OSRM. Chưa thử trên thiết bị thật, OSRM có dữ liệu đường thật hoặc tích hợp Docker.

### Các đợt tiếp theo

- Đợt 12. [Kế hoạch thanh toán, quyết toán và xử lý vi phạm](superpowers/plans/2026-12-27-booking-v2-payment.md) tổng hợp chính sách cọc, hoàn, nợ, ứng tiền, phụ phí và khiếu nại. Các ví dụ cũ bên dưới về phí hủy và ứng tiền chỉ mô tả hành vi trước đợt 12.

- Đợt 13. Kiểm thử xuyên dịch vụ qua Gateway và Docker, bao gồm cả lịch đặt trước.

## Đợt 2 — Tìm và nhận ca

- Nhân viên mặc định nhận thủ công. Khi bật nhận tự động, nhân viên chọn dịch vụ, bán kính, khung giờ theo giờ Việt Nam, thời gian báo trước và tùy chọn nhận thủ công ngoài điều kiện. Đổi cài đặt không thay đổi ca đã nhận.
- Hệ thống xác nhận ngay với người đủ điều kiện tự động, điểm phù hợp từ 80 và uy tín từ 70, ngoài thời gian khóa. Trong nhóm cách điểm cao nhất tối đa 5 điểm, ưu tiên người yêu thích rồi người ít giờ làm hơn.
- Nếu chưa phân được, mời tối đa 3 người trong 120 giây. Một người từ chối không làm mất lời mời của hai người còn lại. Hết nhóm thì treo đơn. Người bỏ lỡ có thể nhận từ danh sách đơn đang treo. Máy chủ kiểm tra lại hạn, lịch và quyền nhận trong mỗi lần xác nhận. Nếu người khác đã nhận, trả lỗi 409.
- Khi có lịch hoặc cài đặt mới, hệ thống đánh dấu để xét lại đơn treo. Nếu không có thay đổi, xét lại sau 30 phút. BullMQ quét mỗi 15 giây, tối đa 100 đơn mỗi lần. Thời hạn tìm tính từ lần đặt đầu theo bảng trong đặc tả. Hết hạn thì giải phóng tiền giữ và lượt dùng mã.

## Đợt 3 — Đặt lại và lịch tuần

- Khách đánh dấu yêu thích sau ca hoàn thành, xem lịch rảnh và chọn đích danh. Khi cần chờ phản hồi, hệ thống giữ khung giờ. Nếu người được chọn từ chối hoặc hết hạn, chỉ tự tìm người khác khi khách đã bật tùy chọn này.
- Khách chọn tối đa 8 tuần trong 60 ngày. Nhân viên tạo lịch rảnh lặp theo tuần, xóa ngày rảnh riêng và bật nhận định kỳ. Một khung rảnh chỉ phục vụ một ca. Các ca cần cách nhau ít nhất 30 phút.
- Chỉ mời người đáp ứng mọi ngày. Scheduling xác nhận toàn bộ trong cùng giao dịch. Thiếu một khung thì không xác nhận một phần. Trước khi có người nhận, hủy cả chuỗi. Sau xác nhận, hủy, thay người và quyết toán từng ca riêng.
- Ví giữ tiền từng ca. Quy ước hiện tại là áp mã giảm giá cho ca đầu tiên. Nếu giữ tiền ca sau thất bại, hệ thống yêu cầu giải phóng các khoản đã giữ. Cần đối soát nếu liên lạc giữa các dịch vụ bị ngắt trong lúc hoàn tác.

## Đợt 4 — Đến muộn, vắng mặt và uy tín

- Nhắc nhân viên trước 30 phút, đúng giờ và sau 5 phút. Sau 15 phút chưa xác nhận đến, khách chọn chờ, đổi người hoặc hủy miễn phí. Không phản hồi sau 30 phút thì tự hủy. Nếu khách chọn chờ, chỉ tự hủy khi đã hết ca mà nhân viên vẫn chưa đến.
- Khi nhân viên rút hoặc khách yêu cầu thay, bỏ người cũ khỏi lần tìm mới. Quy ước khi đã qua giờ hẹn là dời giờ bắt đầu tới 15 phút sau yêu cầu, giữ giờ kết thúc. Nếu còn tối đa 15 phút, khách chỉ có thể chờ hoặc hủy miễn phí. Nếu nhân viên rút lúc này thì hủy ca.
- Nhân viên đã xác minh đến nơi có thể báo khách vắng sau 15 phút tính từ mốc muộn hơn giữa giờ hẹn và giờ đến. Khách hủy trước giờ hoặc khi nhân viên chưa đến được miễn phí. Khi nhân viên đã đến đúng giờ và khách hủy từ giờ hẹn trước lúc bắt đầu, hoặc khi báo khách vắng hợp lệ, phí là 10% giá gốc.
- Nhân viên rút bị trừ 0, 1, 2 hoặc 5 điểm tùy thời gian báo trước. Vắng mặt bị trừ 10 điểm. Từ vi phạm thứ ba trong 30 ngày, khóa tự động lần lượt 6, 12, 24 và tối đa 48 giờ. Cộng 1 điểm mỗi 3 ca liên tiếp và 2 điểm mỗi chu kỳ 7 ngày có làm việc, không vi phạm. Admin có thể miễn vi phạm và tính lại điểm.

## Đợt 5 — Thu tiền, bù ưu đãi và công nợ

- Khi hoàn tất, ca tính giờ giảm tiền theo thời lượng bị thiếu do bắt đầu muộn, làm tròn thời lượng còn lại lên phút. Ca tính theo buổi giữ giá buổi. Ví thu từ khoản đã giữ và trả lại phần dư. Gọi lại quyết toán với cùng ca và các bên không ghi tiền lần hai.
- Tiền mặt do khách trả trực tiếp. Khi nhận ca, chỉ ghi nhận phí dự kiến để kiểm tra hạn mức. Ví nhân viên điều chỉnh khi hoàn tất. Với ca 500.000đ, nhân viên hưởng 425.000đ. Nếu khách trả đủ 500.000đ thì trừ 75.000đ. Nếu khách dùng mã giảm 100.000đ và trả 400.000đ thì cộng 25.000đ.
- Số dư khả dụng và nợ lưu riêng. Dự kiến vượt nợ 200.000đ thì bỏ qua ứng viên tự động hoặc báo số thiếu cho người nhận thủ công. Vẫn nhận được ca ví. Tiền nạp và thu nhập mới bù nợ. Không rút khi đang nợ hoặc khi việc rút làm vượt hạn mức dự kiến.
- Phí hủy chỉ chuyển cho nhân viên phần đã thu. Khách thiếu tiền phải trả phần còn lại trước lần đặt mới. Admin có thể giới hạn mã một lần mỗi khách. Hủy miễn phí trả lượt mã, hủy có phí giữ lượt.

## Đợt 6 — Hồ sơ và kết thúc ca

- Admin vào Dịch vụ → Mẫu báo cáo. Tóm tắt luôn bắt buộc. Có thể thêm tối đa 20 trường số hoặc văn bản, đơn vị và điều kiện bắt buộc. Check-in lưu bản mẫu vào ca. Đổi mẫu sau đó không làm thay đổi ca đang chạy.
- Nhân viên nhập kết quả hoặc lý do không thực hiện. Báo cáo cuối ca được lưu một lần trong Care Record. Ghi chú thường không thay cho báo cáo. Khách xem cùng lịch sử hồ sơ. Nếu dịch vụ hồ sơ lỗi, thử lưu lại trước khi hoàn tất.
- Khi kết thúc sớm, khách chọn đồng ý hoặc tiếp tục. Ca theo giờ tính đến khi khách đồng ý, làm tròn lên phút. Ca theo buổi giữ giá buổi. Khách không phản hồi thì chờ hết giờ. Sau khi được duyệt, nhân viên vẫn cần lưu báo cáo và bấm hoàn tất.
- GPS lỗi từ 30 phút trước giờ hẹn, nhân viên gửi lý do cho Admin tại trang duyệt nhân viên. Admin kiểm tra hai bên và ghi căn cứ. Khi duyệt, lấy giờ gửi yêu cầu làm giờ đến. Nếu từ chối, nhân viên có thể thử GPS lại. Khi còn chờ, không tự phạt vắng mặt. Hết ca mà chưa xác minh thì hủy miễn phí.
- Áp dụng cho ca ví và tiền mặt mới check-in sau khi triển khai. Ca đang chạy chưa có bản mẫu giữ cách hoàn tất trước đây.

## Đợt 7 — Thu nhập chờ và khiếu nại

- Khi Payment quyết toán thành công, mỗi ca có hạn 48 giờ riêng. Phần thu nhập dương qua hệ thống nằm trong bảng `payout_windows`. Khoản này chưa cộng vào số dư khả dụng nên không thể rút. Đơn tiền mặt chỉ giữ phần bù dương nếu có. Phí nền tảng phải trừ vẫn áp dụng ngay khi hoàn tất. Phí hủy không thuộc quy trình này.
- Khách mở Lịch đã đặt → ca hoàn thành → Gửi khiếu nại. Nhập lý do và bằng chứng văn bản, có thể kèm một ảnh JPEG, PNG hoặc WebP tối đa 8 MB. Trình duyệt nén ảnh thành JPEG trước khi gửi. Cần xem lại độ rõ. Bằng chứng chỉ dành cho Admin thẩm định, không đưa vào thông báo.
- Máy chủ xác minh chủ đơn và thời hạn. Từ đúng thời điểm hết hạn, không nhận yêu cầu mới kể cả khi tác vụ mở tiền chưa chạy. Một ca chỉ có một yêu cầu. Trạng thái đang tranh chấp chỉ giữ thu nhập của ca đó.
- Admin vào Ví nền tảng → Khiếu nại chờ xử lý, đối chiếu lịch sử và hồ sơ. Nhập căn cứ cùng số tiền nguyên từ 0 đến số tiền khách trả. Mức 0 là từ chối hoàn tiền. Quyết định có hiệu lực một lần. Số tiền hoàn vào ví khách kể cả khi đã trả bằng tiền mặt. Giá trị trên đơn là số thu ban đầu, phần hoàn hiển thị riêng.
- Sau xử lý, phần còn lại chờ đến hạn ban đầu. Payment quét khi khởi động và mỗi 30 giây, tối đa 100 ca một lượt. Mỗi lần quét khóa dòng và kiểm tra trạng thái trước khi ghi có. Khoản được mở ưu tiên bù nợ. Nếu dịch vụ tạm dừng, tiền đủ hạn sẽ được xử lý khi dịch vụ hoạt động lại.
- Số dư đã ghi có trước khi nâng cấp không bị thu hồi. Không tạo thời hạn mới cho các quyết toán cũ.

### Quy ước hoàn tiền cần xác nhận trước khi vận hành

Hệ thống giảm khoản đang giữ theo tỷ lệ số hoàn trên số khách đã trả, làm tròn phần thu hồi xuống đồng. Nền tảng chịu phần chênh lệch. Nếu khách không trả tiền, chỉ có thể ghi quyết định với số hoàn bằng 0.

| Tình huống | Hoàn vào ví khách | Thu nhập chờ còn lại | Điều chỉnh ví nền tảng |
|---|---:|---:|---:|
| Khách trả ví 500.000đ, đang giữ 425.000đ | 200.000đ | 255.000đ | −30.000đ |
| Khách trả ví 400.000đ sau ưu đãi, đang giữ 425.000đ | 200.000đ | 212.500đ | +12.500đ |
| Khách trả tiền mặt 500.000đ, không có khoản đang giữ | 200.000đ | 0đ | −200.000đ |

Không tự thu hồi tiền mặt nhân viên đã cầm. Admin cần đối chiếu việc hoàn trực tiếp giữa hai bên trước khi chốt để tránh hoàn hai lần. Chưa triển khai thu hồi ngoài hệ thống hoặc giải quyết khiếu nại lần hai.

### API bổ sung

| Phân quyền | Đường dẫn sau tiền tố `/api/v1` | Mục đích |
|---|---|---|
| Admin | GET, POST `/bookings/template/:id` | Đọc và lưu mẫu theo mã dịch vụ |
| Nhân viên | POST `/bookings/:id/report` | Lưu báo cáo cuối ca |
| Theo vai trò | POST `/bookings/:id/decision` | Nhân viên gửi request hoặc gps, khách approve hoặc reject, Admin verify hoặc deny |
| Admin | GET `/bookings/shift/reviews` | Danh sách yêu cầu GPS |
| Khách | GET `/wallet/claims`, POST `/wallet/claims/:id` | Xem hạn và kết quả, gửi khiếu nại |
| Admin | GET `/wallet/claims/review`, GET `/wallet/claims/review/:id/photo`, POST `/wallet/claims/:id/resolve` | Thẩm định và xử lý theo mã ca |

## Kiểm tra và giới hạn sau đợt 7

TypeScript backend và frontend đều đạt. Chạy 16 bộ kiểm thử liên quan với 82/82 bài đạt. Đã thử migration của Booking, Scheduling, Payment, Catalog và Care Record trên PGlite tạm trong bộ nhớ, có mô phỏng các dịch vụ liên quan. Đây là kết quả trước khi chạy Docker. Xem đợt 8 bên dưới để biết kết quả tích hợp.

| Tình huống đã kiểm tra | Kết quả |
|---|---|
| Khách khác duyệt kết thúc sớm hoặc xác nhận GPS thay Admin | Bị chặn |
| Gửi lặp cùng báo cáo | Chỉ có một bản cuối ca |
| Thiếu báo cáo hoặc chưa được duyệt trước giờ kết thúc | Chưa gọi quyết toán |
| Ca theo giờ bắt đầu muộn 10 phút, khách duyệt ở phút 40 | Tính 30 phút và chỉ quyết toán một lần |
| Khiếu nại sai chủ đơn, quá hạn, hoàn quá số tiền đã thu | Bị chặn |
| Có khiếu nại khi đã đến hạn mở tiền | Tiền vẫn bị khóa |
| Hoàn một phần, xử lý và quét lặp lại | Hoàn và ghi có một lần |
| Gọi cách chia tiền cũ trên ca đã có khoản chờ | Bị chặn |

Hai migration mới của đợt 6 và 7 là [Shift](../apps/booking-process-service/src/database/migrations/1700000053000-Shift.ts) và [PayoutWindows](../apps/payment-service/src/database/migrations/1700000054000-PayoutWindows.ts). Cần triển khai Care Record hỗ trợ lưu báo cáo và Payment có bảng giữ thu nhập trước khi bật Booking mới.

Khi kiểm thử tích hợp trên môi trường thử nghiệm, chạy migration trước khi bật phiên bản mới.

```powershell
npm run migration:run -- catalog-service
npm run migration:run -- payment-service
npm run migration:run -- scheduling-service
npm run migration:run -- booking-process-service
npm run test:smoke
```

## Đợt 8 — Kiểm thử tích hợp và phục hồi sau lỗi

**Kết quả chạy lại trên Docker** — 152/152 bài Jest thuộc 32 bộ kiểm thử đạt. Kịch bản riêng qua Gateway đạt cả 7 bước kiểm tra, bao gồm phục hồi khi lưu Booking thất bại sau quyết toán. TypeScript backend và bản build frontend đều đạt. Vite cảnh báo gói JavaScript chính 720,31 kB sau khi thu gọn, khoảng 195,55 kB khi nén gzip.

Chạy từ thư mục gốc với Docker đang hoạt động, đã cài thư viện Node.js và có cấu hình cơ sở dữ liệu khớp với Compose.

```powershell
npm run test:booking:docker
```

[Trình chạy kiểm thử](../scripts/test-booking-docker.cjs) tạo dự án Compose riêng với các cổng localhost 55439 cho PostgreSQL, 56389 cho Redis và 56339 cho Qdrant. Trình chạy kiểm tra ánh xạ cổng, chạy migration trên 9 cơ sở dữ liệu thử nghiệm và chạy toàn bộ Jest. Sau đó [kịch bản Booking](../scripts/booking-flow.cjs) khởi động Gateway và 8 dịch vụ NestJS trong một tiến trình Node.js, mỗi dịch vụ nhận HTTP qua một cổng riêng. Chỉ chạy các yêu cầu trên dữ liệu giả lập. Khi kết thúc, trình chạy dọn container và volume của dự án thử nghiệm. Không chạy migration trên dữ liệu Care-Match đang dùng.

### Các tình huống đã kiểm chứng qua Gateway

| Tình huống | Hành vi quan sát được |
|---|---|
| Hai nhân viên nhận cùng một ca | Một người được xác nhận. Ví khách chỉ giữ 240.000đ một lần. |
| Check-out sớm, thiếu xác nhận hoặc báo cáo | Trả lỗi 409. Gửi lại báo cáo không nhân đôi hồ sơ. |
| Hai yêu cầu check-out đồng thời | Với 60 phút tính tiền, khách trả 120.000đ, chênh lệch được giải phóng và 102.000đ chuyển sang thu nhập chờ. |
| Tranh chấp kéo dài qua thời hạn mở tiền | Số tiền vẫn bị khóa. Hoàn 60.000đ vào ví khách, nhân viên được mở 51.000đ. Không thể chốt lần hai. |
| Mất kết nối Payment khi hủy ca đang tìm người | Booking lưu hủy. BullMQ thử lại sau khi kết nối được khôi phục. Tiền giữ về 0, số dư khách trở lại 440.000đ. |
| Có người khai lịch rảnh sau khi đơn đã treo | Redis báo thay đổi. BullMQ tự phân công trọn chuỗi hai tuần. Hủy một ca giảm phí dự kiến từ 72.000đ xuống 36.000đ, không ghi nợ lúc hủy. |
| GPS lỗi và Admin xác minh | Nhân viên bắt đầu được ca còn lại. Ca tiền mặt chỉ ghi nợ phí 36.000đ khi hoàn tất. |
| Payment đã quyết toán nhưng Booking không lưu được | Một trigger thử nghiệm buộc giao dịch Booking thất bại. Sau khi gỡ trigger, hệ thống tự xác nhận hoàn thành và chỉ có một bút toán quyết toán. |

### Cơ chế đối soát

BullMQ quét khoảng 15 giây một lần. Booking đọc lần lượt tối đa 100 ca ví hoặc tiền mặt đang thực hiện, gọi API nội bộ `POST /internal/payments/settled` để đối chiếu với giao dịch hoàn tất. Tác vụ khóa dòng, xác minh khách, nhân viên, phương thức, số tiền và điều kiện báo cáo trước khi ghi trạng thái, lịch sử và thông báo. Tác vụ không gửi lệnh thu tiền. Nếu chưa có bằng chứng quyết toán thì giữ nguyên ca. Việc quét tìm nhân viên, nhắc giờ và đối soát chạy độc lập trong cùng lượt.

Trong nhật ký kiểm thử, dòng `Wallet release pending` là kết quả dự kiến của bước cố tình ngắt kết nối. Kiểm tra dòng PASS tương ứng để xác nhận tác vụ đã trả lại tiền.

### Giới hạn kiểm thử

Kịch bản dùng JWT thử nghiệm, dữ liệu hồ sơ giả và SimpleMatching. Qdrant được kiểm tra riêng bằng vector có sẵn. Không gọi mô hình embedding hoặc cổng thanh toán bên ngoài. Kịch bản dịch mốc thời gian trong dữ liệu thử thay cho chờ 48 giờ thật. Chưa kiểm chứng GPS trên thiết bị, ảnh qua trình duyệt, hạ tầng nhiều bản sao, khởi động lại Redis hoặc mất kết nối ngay sau khi chiếm lịch. Cơ chế đối soát trên chỉ xử lý bước hoàn thành đã có bằng chứng quyết toán. Khi chạy Booking ngoài Docker, cấu hình CARE_RECORD_SERVICE_URL nếu Care Record không ở cổng 3008 trên cùng máy.

## Ghi nhận tại thời điểm hoàn thành đợt 1 — Giữ tiền, xác nhận vị trí và khoảng nghỉ

- Đơn ví mới dùng giao dịch PAYMENT đang chờ để tạm giữ. Ví hiển thị số khả dụng và khoản đang giữ. Khi hoàn tất, giao dịch chuyển thành đã thu. Khi hủy hoặc hết ứng viên, hệ thống giải phóng tiền. Đơn cũ đã thanh toán vẫn sử dụng nhánh hoàn tiền.
- Booking mới lưu tọa độ do người dùng nhập hoặc lấy qua quyền định vị trình duyệt. Hồ sơ nhân viên cũng có thể cập nhật tọa độ. Chưa có dịch vụ đối chiếu địa chỉ với tọa độ. Các hồ sơ cũ dùng vị trí mặc định cần được xác nhận lại.
- Đơn mới cần ARRIVED trong bán kính 100 m trước khi bắt đầu ca. Backend chỉ cho phép bắt đầu từ giờ hẹn đến trước giờ kết thúc. Đơn cũ giữ cách check-in cũ vì tọa độ có thể là dữ liệu mặc định. Tọa độ do trình duyệt gửi chưa có xác thực chống giả mạo.
- Scheduling kiểm tra khoảng nghỉ 30 phút khi tìm, giữ và xác nhận. Hủy đơn đã xác nhận mở lại lịch. Các ca cũ chưa có giờ đặt riêng dùng toàn bộ khung rảnh làm khoảng bận. Mỗi khung rảnh vẫn chỉ nhận một ca.
- Chưa chuyển sang mời nhóm, Auto Accept, định kỳ hoặc quyết toán mới. Đơn vẫn dùng giá đã báo ban đầu, chưa giảm theo phút. Chưa áp dụng phí hủy, khoản nợ tiền mặt, bắt buộc hồ sơ, giữ thu nhập 48 giờ và khiếu nại. Lời mời vẫn tuần tự với thời hạn cũ. Khi hết danh sách hiện tại, hệ thống kết thúc tìm.
- Khi được phép kiểm thử tích hợp, chạy migration cho booking-process-service và scheduling-service trên cơ sở dữ liệu thử nghiệm trước khi khởi động bản mới. Ba migration thêm trạng thái ví, xác nhận đã đến và khoảng thời gian đặt thực tế. Chưa chạy migration. Không hạ phiên bản khi còn tiền tạm giữ.
- Cần kiểm thử lại bằng hạ tầng thật các tình huống đồng thời, mất kết nối giữa các dịch vụ, BullMQ khởi động lại, gọi lặp check-out, lỗi sau khi thu trước khi quyết toán và quyền định vị trên thiết bị. Retry có giới hạn cho giải phóng tiền và lịch hủy, chưa có tiến trình quét bù khi cả hàng đợi lẫn dịch vụ cùng lỗi.

## Đối chiếu với mã nguồn trước đợt 1

| Mã nguồn hiện tại | Điều chỉnh |
|---|---|
| [BookingPage](../frontend/src/pages/BookingPage.tsx#L252) gửi tọa độ cố định | Lấy tọa độ theo địa chỉ đã xác nhận trước khi dùng để xếp hạng hoặc xác minh GPS. |
| [BookingsService](../apps/booking-process-service/src/modules/bookings/bookings.service.ts#L253) trừ ví trước khi tìm, mời tuần tự | Giữ tiền có thể giải phóng, lưu nhiều lời mời, thêm đơn chờ và tìm lại. Lưu riêng giá gốc, giảm giá và giá khách trả. |
| [SchedulesService](../apps/scheduling-service/src/modules/schedules/schedules.service.ts#L16) giữ 90 giây và giới hạn khai lịch trước 60 ngày | Đặt đích danh dùng thời hạn giữ theo yêu cầu. Lời mời nhóm 120 giây không khóa ca. Kiểm tra cả 30 phút đệm và cả chuỗi. |
| [Máy trạng thái](../apps/booking-process-service/src/modules/bookings/state/booking-state-machine.ts) đi từ CONFIRMED đến IN_PROGRESS | Thêm ARRIVED. Tách trạng thái lời mời, tiền, khiếu nại và lý do hủy khỏi trạng thái ca. |
| [WalletService](../apps/payment-service/src/modules/wallet/wallet.service.ts#L60) cộng vào ví khi quyết toán, [bảng ví](../apps/payment-service/src/database/migrations/1700000020000-CreatePaymentTables.ts#L31) cấm số dư âm | Tách thu nhập chờ đối soát, tiền khả dụng và công nợ. Không bỏ ràng buộc số dư không âm. Tính 85% trên giá dịch vụ trước giảm. |

## Đề xuất kỹ thuật ban đầu để tham khảo

1. **Hợp đồng và dữ liệu nền.** Cập nhật contracts, DTO, migration mới và frontend. Kiểm tra quyền dùng hồ sơ bệnh nhân, thời gian tương lai, địa chỉ, tọa độ và giá phía server. Tách hàm tính giá thực tế, làm tròn, voucher, phí, thời hạn và điểm uy tín để kiểm thử độc lập. Lưu phiên bản chính sách theo đơn.
2. **Payment và Wallet.** Tạo các thao tác nội bộ giữ, thu, giải phóng, kiểm tra hạn mức, ghi nhận công nợ, ghi nhận thu nhập chờ, khóa khiếu nại và chuyển sang khả dụng. Mỗi bút toán có khóa chống ghi trùng theo ca và nghiệp vụ. Ghi nhận cam kết phí tiền mặt khi nhận ca, xóa khi hủy hoặc thay bằng phí thực khi xong. Kiểm tra cả khi rút để không phá hạn mức.
3. **Scheduling và Matching.** Thêm cấu hình nhân viên, lịch tuần, ngoại lệ, yêu thích, nhóm lời mời và danh sách chờ. Trong một giao dịch của Scheduling, kiểm tra và chiếm tất cả khung giờ yêu cầu hoặc không chiếm khung nào. Dùng ràng buộc ngăn trùng theo nhân viên và khoảng thời gian có đệm. Hạn Redis chỉ hỗ trợ giữ tạm. Lưu hạn thực trong dữ liệu bền vững.
4. **Booking Process.** Thêm các thao tác gửi yêu cầu theo chuỗi, nhận hoặc từ chối, nhận đơn đang treo, xác nhận đến, báo vắng, duyệt kết thúc sớm. Kiểm tra người thao tác, trạng thái, phiên bản và thời hạn tại server. Tổ chức các bước giữ tiền, chiếm lịch, xác nhận theo [Saga orchestration](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/saga-orchestration.html). Nếu một bước lỗi, hoàn tác đúng phần đã giữ. Lưu việc cần thử lại và đối soát khi service tạm ngừng.
5. **Care Record, hồ sơ và thông báo.** Admin cấu hình mẫu theo dịch vụ. Lưu phiên bản mẫu cùng ca. Kiểm tra báo cáo trước checkout, lưu xác nhận kết thúc sớm và bằng chứng có phân quyền. Gửi nhắc lịch, thay người, khóa và phục hồi uy tín. Không đưa dữ liệu sức khỏe vào thông báo hoặc log.
6. **Khiếu nại và rút tiền.** Mốc mở tiền là thời điểm hoàn thành cộng 48 giờ. Tạo tác vụ theo ca và quét bù tác vụ bị lỡ. Khi xử lý, kiểm tra lại trạng thái khiếu nại trước khi chuyển tiền. Không dùng riêng thời điểm chạy hàng đợi làm căn cứ. Admin lưu lý do và kết quả. Giao diện hiển thị riêng thu nhập chờ, đang khiếu nại, khả dụng và công nợ.
7. **Chuyển đổi.** Chạy thử bằng dữ liệu giả lập, bật theo nhóm đơn mới. Gắn phiên bản cũ cho đơn đã trừ tiền hoặc đã quyết toán để không giữ hoặc thu hai lần. Đối chiếu sổ giao dịch, lịch và trạng thái trước khi mở rộng.

## Các điểm cần kiểm chứng trước khi lập trình

Các cách xử lý dưới đây chưa được xác nhận riêng. Không tự áp dụng làm chính sách thu tiền.

- **Chuỗi ca:** đề xuất dùng ngày đầu để tính hạn tìm, giữ tổng tiền khách cho cả chuỗi và chia sổ theo ca. Giới hạn 1–8 tuần là gợi ý trong phạm vi lịch 60 ngày. Cần xác định cách dùng một voucher cho nhiều ca, thời hạn mời thủ công theo chuỗi và cách thay người khi một ca đã xác nhận bị hủy.
- **Ưu tiên và thời gian:** bảng thời gian trong đặc tả quy ước mốc đúng 12 và 24 giờ để tránh chồng lấn. Cần chốt thời gian tối thiểu để chuẩn bị, thời hạn sau khi khách chọn chờ tiếp, và cách ưu tiên người yêu thích khi xung đột với cân bằng giờ. Đề xuất giữ nguyên hạn tìm ban đầu khi chuyển từ đích danh sang tự động.
- **Giá và công nợ:** cần xác định cách tính phần lẻ của giờ, dịch vụ giá cố định, voucher phần trăm khi ca ngắn lại và phần trợ giá vượt phí. Đề xuất chỉ bù nợ từ tiền hết thời hạn khiếu nại. Cần quy định xử lý khoản tiền đã nhận trực tiếp khi khiếu nại được chấp thuận.
- **Ngoại lệ:** cần quy định xử lý khi khách không phản hồi yêu cầu kết thúc sớm, mất GPS, người đến trễ rồi khách hủy, và thời hạn giải quyết khiếu nại. Đề xuất không tự phạt khi bằng chứng mâu thuẫn.

## Kịch bản nghiệm thu tối thiểu

| Mã | Tình huống | Kết quả cần kiểm tra |
|---|---|---|
| T01 | Ví đủ tiền, không tìm được người, tác vụ hết hạn chạy hai lần | Giải phóng một lần, không mất tiền. Chỉ hoàn lượt voucher còn hạn. |
| T02 | Hai người cùng nhận một đơn, hoặc một người nhận hai ca trùng | Chỉ một xác nhận hợp lệ, không còn khóa hoặc phí của bên thua. |
| T03 | Lời mời nhóm hết 120 giây, nhân viên quay lại | Lời mời cũ vô hiệu. Vẫn nhận được qua danh sách chờ nếu đủ điều kiện. |
| T04 | Hai khách đặt đích danh cùng giờ. Ca sau cách ca trước 29 hoặc 30 phút | Khách gửi thành công trước giữ chỗ. Từ chối 29 phút, cho phép 30 phút nếu đủ điều kiện khác. |
| T05 | 12 ca, một người rảnh 10, một người rảnh 12. Sau đó giả lập xung đột ca cuối | Chọn người rảnh đủ. Nếu xảy ra xung đột, không giữ 11 ca lẻ, tiếp tục chờ. |
| T06 | Điểm tự động 79,99 và 80. Uy tín 69 và 70. Hai người cách nhau đúng 5 điểm | Chặn đúng ngưỡng, so giờ 7 ngày trước và sau, không vượt điều kiện bắt buộc. |
| T07 | Nợ 150.000đ, đơn tiền mặt 500.000đ không giảm giá | Thiếu 25.000đ. Sau nạp đủ cho phép nhận. Hai yêu cầu đồng thời không được cùng dùng một hạn mức. |
| T08 | G = 500.000đ, V = 100.000đ | Ví khách thu 400.000đ, nhân viên hưởng 425.000đ. Nếu tiền mặt, chỉ ghi thêm 25.000đ. |
| T09 | Ca rút ngắn còn 80.000đ, voucher 100.000đ | Khách trả 0đ, nhân viên hưởng 68.000đ, không tạo khoản tiền dư cho khách. |
| T10 | Khách hủy khi nhân viên đến đúng giờ, giá gốc 500.000đ, có voucher, ví khách rỗng, đơn tiền mặt | Nợ phí hủy 50.000đ. Không ứng trước. Thu được mới chuyển cho nhân viên, không tính hoa hồng. |
| T11 | Nhắc trễ, khách chọn chờ ở phút 15 hoặc không phản hồi tới phút 30 | Chỉ tự hủy khi đủ cả hai điều kiện. Tác vụ cũ không hủy ca đã bắt đầu. |
| T12 | Không có Care Record, thiếu trường có lý do, checkout sớm chưa được duyệt | Chặn thiếu hồ sơ. Chấp nhận lý do hợp lệ. Không cho kết thúc sớm nếu thiếu xác nhận. |
| T13 | Hai ca hoàn thành cùng lúc, một ca bị khiếu nại lúc 47 giờ 59 phút | Trước 48 giờ chưa rút được. Sau 48 giờ chỉ mở tiền ca không tranh chấp, kể cả khi tác vụ chạy lại. |
| T14 | Nhân viên hủy, tìm người mới, khách hủy miễn phí | Loại người vừa hủy khỏi lượt tìm, không trừ tiền khách hai lần, giải phóng mọi cam kết. |
| T15 | Vi phạm lần 3, hoàn thành 3 ca thủ công rồi đủ 7 ngày có làm việc không vi phạm | Khóa tự động 6 giờ. Cộng đúng 1 và 2 điểm theo mốc, tối đa 100. Không mở khóa nếu uy tín vẫn dưới 70. |
| T16 | Payment lỗi sau khi giữ tiền, hoặc checkout trả về lỗi sau khi ghi thu nhập | Thử lại không nhân đôi giao dịch. Đối soát khôi phục trạng thái và không bỏ sót tiền giữ. |
