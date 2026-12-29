# Care-Match | Đặc tả đặt lịch chăm sóc

## Booking V2 áp dụng cho đơn mới bằng ví, chuyển khoản payOS và tiền mặt

**Thanh toán đợt 12.** Đặt ngay tiền mặt không cần cọc. Đặt ngay bằng ví hoặc payOS phải giữ hoặc thu đủ trước khi tìm người. Đặt trước cọc 10% giá gốc qua ví hoặc payOS cho toàn chuỗi, mặc định trong 15 phút. Phần còn lại thanh toán khi nhân viên đến hoặc thu tiền mặt sau ca. Khi muốn chuyển đơn đặt ngay chưa có người sang đặt trước, khách xác nhận hủy miễn phí và tạo đơn mới để xem lại giá và cọc.

**Hủy đơn đặt trước.** Chưa có nhân viên hoặc còn từ 5 giờ trở lên thì hoàn cọc. Dưới 5 giờ giữ một nửa cọc, nếu có GPS hợp lệ và nhân viên không trễ thì giữ toàn bộ và chia đôi.

Khách chọn giờ trong 60 phút tới, kể cả đúng phút 60, dùng [đặt ngay](BOOKING-NOW.md). Xa hơn, nhân viên vào **Đơn đặt trước** tại `/caregiver/scheduled`. Không cần phiên Online hoặc khai lịch rảnh để nhận từ bảng. Bảng xét hồ sơ, địa chỉ khai báo, chứng chỉ, bán kính, lịch đã nhận và giới hạn giờ. Người nhận hợp lệ đầu tiên được giao ca. Khi xuất phát vẫn cần phiên Online và GPS.

Trước khi nhận, chỉ hiển thị khu vực, thu nhập dự kiến 85% giá trước giảm gồm phụ phí được áp dụng và các thông tin chăm sóc có thể trích an toàn. Ghi chú tự do chỉ được chuyển thành nhãn trong danh sách cho phép. Khoảng cách trên bảng dựa trên địa chỉ hồ sơ. Thời gian giữa hai ca gồm thời gian di chuyển ước tính và 30 phút dự phòng.

- Sau 24 giờ chưa có người, khách được báo để chờ tiếp, đổi lịch hoặc hủy. Chuỗi chỉ tách nếu khách đồng ý. Khi còn 60 phút mà chưa ai nhận trọn chuỗi, chỉ đề nghị đặt lại hoặc hủy toàn bộ. Ví dụ chuỗi 12 ca phải thay đổi cả 12 hoặc giữ nguyên cả 12.
- Yêu cầu đích danh hiển thị riêng. Nếu hết hạn hoặc bị từ chối, chỉ mở bảng cho người khác khi khách cho phép.
- Khi đã giao ca, nhắc trước 24 giờ và yêu cầu xác nhận trước 3 giờ. Nhận trong 3 giờ cuối tính là xác nhận. Quá hạn còn 60 phút thì thu hồi ca chưa xác nhận và tìm thay. Lần đầu cảnh báo, lần sau xét lịch sử 30 ngày. Điểm trừ mặc định bằng 0.
- Đổi giờ của ca đã nhận cần nhân viên đồng ý. Giữ lịch cũ nếu từ chối, quá hạn hoặc xung đột. Hiện giữ nguyên dịch vụ, thời lượng và giá. Đổi dịch vụ hoặc thời lượng kèm báo giá mới chưa thuộc chức năng này.

Khi có khác biệt về phân đơn, phần dưới mô tả luồng cũ cho đơn đã tồn tại và trường hợp tắt V2.

## Luồng cũ

Tài liệu này mô tả luồng đặt trước theo câu 1–56. [Đặt ngay và phiên làm việc](BOOKING-NOW.md) ghi các quyết định câu 57–75, gồm ngoại lệ về giờ bắt đầu, phân công và phí hủy.

**Quy tắc cốt lõi** — Mỗi ca có tối đa một nhân viên. Đơn định kỳ cần một người nhận trọn chuỗi. Hoàn thành ca ghi nhận thu nhập ngay, nhưng phần thu nhập qua ví chỉ được rút sau 48 giờ nếu không có khiếu nại.

Nếu giao dịch đã được Payment ghi nhận nhưng trạng thái ca chưa cập nhật, Booking tự đối soát theo mã ca. Chỉ khôi phục khi thông tin hai bên khớp và đã đủ điều kiện báo cáo.

## 1. Từ yêu cầu đến xác nhận (câu 1–16, 46–52)

Khách chọn người được chăm sóc, nhu cầu, dịch vụ, địa điểm, ngày giờ, voucher và phương thức thanh toán. Mặc định hệ thống tìm người. Khách có thể đánh dấu nhân viên yêu thích từ lịch sử để được ưu tiên hoặc đặt đích danh. Mọi cách đặt đều phải kiểm tra chuyên môn, chứng chỉ, trạng thái được duyệt, phạm vi phục vụ, lịch rảnh và khoảng nghỉ tối thiểu 30 phút giữa hai ca.

| Cách nhận ca | Cách phân công | Thời điểm chiếm lịch |
|---|---|---|
| Tự động (Auto Accept) | Xác nhận ngay khi thỏa mọi điều kiện | Khi phân công thành công |
| Thủ công qua nhóm hoặc danh sách đơn chờ | Người đầu tiên chấp nhận hợp lệ được nhận | Khi chấp nhận, không khóa lịch cả nhóm |
| Khách đặt đích danh | Ưu tiên yêu cầu thành công trước. Nếu đủ điều kiện Auto Accept thì xác nhận ngay, nếu không thì áp dụng cấu hình nhận thủ công | Tạm giữ khung giờ ngay khi gửi yêu cầu thành công, giải phóng khi từ chối hoặc hết hạn |

### Tìm tự động

1. Nhân viên cấu hình bán kính, thời gian báo trước, loại dịch vụ, khung giờ, nhận lịch định kỳ và có muốn nhận lời mời thủ công ngoài điều kiện tự động hay không. Đổi chế độ không thay đổi ca đã nhận.
2. Điểm Matching gồm chuyên môn 35%, khoảng cách 25%, đánh giá 15%, kinh nghiệm 15% và uy tín 10%. Auto Accept yêu cầu từ 80/100 điểm Matching, uy tín từ 70/100 và không bị khóa. Điều kiện chuyên môn bắt buộc luôn có hiệu lực.
3. Trong số ứng viên tự động đủ điều kiện, xét nhóm cách điểm cao nhất tối đa 5 điểm phần trăm. Ưu tiên tổng giờ thấp nhất, tính giờ đã làm 7 ngày qua cộng giờ đã nhận 7 ngày tới. Nếu bằng nhau chọn điểm Matching cao hơn.
4. Nếu chưa phân công được, mời từng nhóm 3 người theo điểm, tối đa 120 giây mỗi nhóm. Một người có thể nhận nhiều lời mời trùng giờ. Khi nhận thành công, thu hồi lời mời còn lại của đơn và các lời mời trùng giờ của người đó. Không chấp nhận qua lời mời đã hết hạn.
5. Hết nhóm thì treo đơn cho nhân viên đủ điều kiện chủ động nhận, kể cả người đã từ chối hoặc bỏ lỡ lời mời. Không gửi thông báo lặp lại. Quét lại Auto Accept khi có lịch mới và mỗi 30 phút. Khi xác nhận, hủy hoặc hết hạn thì dừng mọi lượt tìm.

### Thời hạn chờ

Tính theo thời gian thực còn lại tới ca, kể cả qua đêm. Hai cột là hai cơ chế khác nhau. Không cộng thời hạn mỗi khi quét lại.

| Đặt trước | Tìm tự động tối đa | Chờ người được chỉ định |
|---|---:|---:|
| Dưới 4 giờ | 15 phút | 5 phút |
| Từ 4 đến dưới 12 giờ | 1 giờ | 15 phút |
| Từ 12 đến dưới 24 giờ | 4 giờ | 30 phút |
| Đúng 24 giờ | 12 giờ | 30 phút |
| Trên 24 đến 72 giờ | 12 giờ | 2 giờ |
| Trên 72 giờ | 24 giờ | 2 giờ |

Không tiếp tục tìm khi không còn đủ thời gian đến nơi. Không tìm được người thì kết thúc yêu cầu, giải phóng tiền giữ và xử lý voucher. Đặt đích danh chỉ hiện khung giờ khả dụng và gợi ý giờ gần nhất. Nếu bị từ chối hoặc hết hạn, chỉ chuyển sang tự tìm khi khách đã bật tùy chọn này. Nếu không, kết thúc yêu cầu.

## 2. Thay đổi lịch và chuỗi ca (câu 53–54.3)

- Đổi lịch bằng cách hủy và đặt lại, áp dụng chính sách hủy hiện hành.
- Khách chọn các thứ, khung giờ và số tuần. Nhân viên khai lịch rảnh lặp theo tuần, ngoại lệ từng ngày và tùy chọn nhận chuỗi. Sửa lịch rảnh không hủy cam kết đã xác nhận.
- **Nhận toàn bộ hoặc từ chối toàn bộ.** Chỉ mời người đáp ứng mọi ca. Gửi một lời mời tổng hợp. Auto Accept cũng phải thỏa điều kiện cho cả chuỗi. Khi chưa có người nhận đủ, chờ đến hạn rồi giải phóng tiền. Không chia nhóm, không phân công một phần.
- Sau xác nhận, từng ca có giờ thực hiện, hồ sơ, thanh toán, hủy và khiếu nại riêng. Thời hạn rút tiền tính riêng từ lúc hoàn thành từng ca.

## 3. Hủy, vắng mặt và uy tín (câu 17–26, 43–45)

| Tình huống | Kết quả |
|---|---|
| Nhân viên hủy ca đã xác nhận | Giải phóng lịch, giữ yêu cầu và tiền khách, thông báo khách, tìm người khác, loại người vừa hủy. Khách được hủy miễn phí trong lúc tìm thay thế. |
| Khách hủy trước giờ hoặc nhân viên chưa có mặt | Miễn phí. Sau Check-in không dùng hủy thông thường. |
| Đã đến giờ, nhân viên đến đúng giờ và đã xác minh, khách hủy trước Check-in | Phí 10% giá gốc trước voucher. Nhân viên hưởng 100% phí thực thu. |
| Khách vắng mặt | Nhắc khách. Sau 15 phút từ mốc muộn hơn giữa giờ hẹn và giờ đến đã xác minh, nhân viên có thể báo khách vắng. Phí 10%, không phạt nhân viên. Nếu có dấu hiệu khẩn cấp thì chuyển sang hỗ trợ khẩn cấp. |
| Nhân viên chưa đến | Nhắc trước 30 phút, đúng giờ và trễ 5 phút. Trễ 15 phút cho khách chọn chờ, thay người hoặc hủy miễn phí. Trễ 30 phút mà cả nhân viên chưa đến và khách không phản hồi thì tự hủy, giải phóng tiền và ghi nhận nhân viên vắng mặt (câu 27). |

Đơn ví thu phí hủy từ khoản giữ rồi giải phóng phần còn lại. Đơn tiền mặt trừ ví khách, ghi nợ phần thiếu và yêu cầu trả trước khi đặt mới. Chỉ chuyển khoản bồi thường đã thu cho nhân viên, không ứng trước. Hiển thị khoản đang chờ thu riêng.

**Uy tín nhân viên** bắt đầu ở 100, tối đa 100. Miễn phạt khi Admin xác nhận lý do chính đáng. Mỗi sự cố chỉ tính một lần.

| Thời gian báo hủy | Điểm trừ |
|---|---:|
| Từ 24 giờ | 0 |
| Từ 12 đến dưới 24 giờ | 1 |
| Từ 4 đến dưới 12 giờ | 2 |
| Dưới 4 giờ | 5 |
| Không đến | 10 |

Trong 30 ngày gần nhất, vi phạm lần 1–2 nhận cảnh báo, lần 3/4/5 khóa Auto Accept 6/12/24 giờ, từ lần 6 khóa 48 giờ và báo Admin. Cộng 1 điểm mỗi 3 ca liên tiếp hoàn thành, cộng 2 điểm mỗi 7 ngày có làm việc và không vi phạm. Có thể nhận thủ công khi bị khóa tự động. Chỉ mở lại tự động nếu hết khóa và đạt ít nhất 70 điểm.

## 4. Thực hiện ca (câu 23–34)

| Bước | Điều kiện |
|---|---|
| Đã đến | Nhân viên bấm xác nhận và GPS trong 100 m. GPS lỗi thì chuyển Admin xem xét trước khi thu phí. |
| Check-in | Đúng người được phân công, đã xác minh đến nơi, không sớm hơn giờ hẹn. Nhân viên tự bắt đầu, thông báo khách, không cần OTP. |
| Care Record | Mọi ca phải có báo cáo. Admin chọn mẫu chung và thêm trường riêng theo dịch vụ, kiểu dữ liệu, đơn vị và tính bắt buộc. Trường không thể thực hiện phải có lý do. |
| Đến muộn | Giữ giờ kết thúc, giảm tiền theo thời gian thiếu do đến muộn. |
| Check-out sớm | Cần khách xác nhận trước khi hoàn thành, tính theo thời gian thực tế. |
| Check-out đúng giờ | Đủ hồ sơ thì hoàn thành và ghi nhận thu nhập ngay, không chờ khách duyệt. |


## 5. Giá, voucher, công nợ và rút tiền (câu 2, 35–45, 55–56)

Gọi G là giá trị dịch vụ thực tế trước giảm, V là số tiền giảm áp dụng tối đa bằng G. Khách trả G − V. Nhân viên hưởng 85% G, nền tảng chịu toàn bộ V. Giữ cách làm tròn xuống đến đồng cho phần nhân viên như mã hiện tại. Phần nền tảng trước trợ giá bằng G trừ phần nhân viên.

| Phương thức | Khi đặt hoặc nhận | Khi hoàn thành |
|---|---|---|
| Ví khách | Giữ số tiền khách dự kiến trả, giảm số dư khả dụng | Thu số thực trả, giải phóng chênh lệch, ghi nhận 85% G cho nhân viên |
| Tiền mặt | Khách trả trực tiếp cho nhân viên. Không giữ tiền nhân viên. Kiểm tra hạn mức nợ khi phân công | Không hỏi số tiền thực nhận. Điều chỉnh ví nhân viên bằng thu nhập được hưởng trừ số khách phải trả trực tiếp |

Ví dụ với G = 500.000đ, nhân viên hưởng 425.000đ. Không có voucher thì đơn tiền mặt trừ ví nhân viên 75.000đ. Khi V = 100.000đ, khách trả trực tiếp 400.000đ và nền tảng ghi có thêm 25.000đ. Không ghi có cả 425.000đ lần nữa.

- **Công nợ nhân viên** tối đa 200.000đ. Xét nợ hiện tại và phí dự kiến chưa được bảo đảm của mọi ca tiền mặt đã nhận, kể cả ca mới. Nếu vượt ngưỡng thì bỏ qua khi tự động, từ chối khi thủ công, thông báo số tiền cần nạp. Vẫn nhận đơn ví. Cho phép nạp tiền hoặc bù trừ thu nhập qua ví. Không rút khi còn nợ. Tách khoản phải thu khỏi số dư ví không âm.
- **Voucher** giữ nguyên mức giảm đã áp dụng khi ca ngắn lại, tối thiểu khách trả 0đ. Bỏ phần giảm dư. Hủy miễn phí hoặc lỗi nhân viên/hệ thống thì trả lượt dùng nếu mã còn hạn. Không hoàn khi hủy có phí, không gia hạn hay cấp lại mã hết hạn.
- **Quyết định hoàn tiền** do Admin ghi căn cứ và số tiền hoàn vào ví khách. Khoản còn lại sau quyết định vẫn phải chờ đủ 48 giờ từ quyết toán ban đầu.
- **Khiếu nại và rút tiền** tính từ thời điểm hoàn thành của từng ca. Ghi nhận thu nhập ngay nhưng chưa cho rút. Trong 48 giờ khách có thể gửi lý do và bằng chứng. Hết 48 giờ, mở số tiền đủ điều kiện nếu không có khiếu nại. Khi có khiếu nại, chỉ giữ phần của ca đó để Admin đối chiếu hồ sơ, sự kiện và giờ làm. Tiền mặt nhân viên đã nhận trực tiếp không nằm trong khoản giữ của hệ thống.

## 6. Nguồn tham khảo nghiệp vụ

Các ngưỡng, tỷ lệ và thời hạn ở trên là lựa chọn cho Care-Match. Tài liệu đối chiếu gồm [Uber về giữ tiền](https://help.uber.com/en/riders/article/authorization-holds-faq?nodeId=32bfc371-467f-4f66-9416-a03ac86f7a47), [Uber về công nợ tiền mặt](https://help.uber.com/driving-and-delivering/article/why-do-i-need-to-pay-uber?nodeId=2142b922-b4e9-42dd-98b3-86f884358935), [Homage về hủy và thay người](https://www.homage.sg/terms-of-use/), [bTaskee về lịch tuần](https://www.btaskee.com/vi-VN/blog/giai-dap-thac-mac-ung-dung-giup-viec-nha-theo-gio/), [Mable về báo cáo giờ làm](https://mable.com.au/help_centre/multiple-services-client/) và [Rover về xử lý thu nhập sau hai ngày](https://support.rover.com/hc/en-us/articles/202838244-How-do-I-get-paid-for-bookings).
