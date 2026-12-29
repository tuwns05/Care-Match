# Cấu hình bản đồ

Cấu hình trong `frontend/.env.local` rồi khởi động lại Vite hoặc build lại frontend.

**Geoapify (mặc định)**

Tạo khóa web tại [Geoapify](https://myprojects.geoapify.com/), giới hạn theo website triển khai và localhost khi phát triển. Xem [hạn mức](https://www.geoapify.com/pricing/).

```dotenv
VITE_MAP_PROVIDER=geoapify
VITE_GEOAPIFY_API_KEY=YOUR_KEY
```

Leaflet tải bản đồ Geoapify khi mở ghim hoặc hành trình. Gợi ý địa chỉ Việt Nam sau khi nhập từ 3 ký tự và ngừng gõ 400 ms. Khi xác nhận, tọa độ ghim được gửi đến Geoapify để lấy địa chỉ. Nếu tra cứu lỗi, nhập địa chỉ thủ công. Không nhập tên bệnh nhân hoặc thông tin sức khỏe vào ô tìm địa điểm.

**Google Maps Platform**

1. Trong dự án Google Cloud có bật thanh toán, bật **Maps JavaScript API**, **Places API (New)** và **Geocoding API**.
2. Tạo khóa dành cho web, giới hạn theo các API trên và website được phép, ví dụ `http://localhost:5173/*` khi phát triển. Dùng khóa riêng cho domain triển khai. [Hướng dẫn bảo vệ khóa Google Maps](https://developers.google.com/maps/api-security-best-practices).
3. Đặt `VITE_MAP_PROVIDER=google` và thêm `VITE_GOOGLE_MAPS_API_KEY` vào `frontend/.env.local`. Khóa trình duyệt xuất hiện trong bundle. Không dùng khóa máy chủ. Đặt hạn mức phù hợp trước khi thử.

**Sử dụng**

Khách có thể tìm địa chỉ, kéo bản đồ, xác nhận ghim và lưu tên gợi nhớ. Địa chỉ đầu tiên tự làm mặc định. Lịch sử hiển thị tối đa 5 điểm đã đặt. Xóa mục đã lưu không sửa booking cũ. Nhân viên chọn điểm hoạt động trong hồ sơ và mở chỉ đường sau khi nhận ca.

Nếu bỏ trống `VITE_MAP_PROVIDER`, ứng dụng ưu tiên Geoapify và dùng Google khi chỉ có khóa Google. Khi đã chỉ định nhà cung cấp mà thiếu khóa, ứng dụng chỉ dùng GPS, tọa độ và liên kết mở Google Maps. Không tự chuyển nhà cung cấp khi gặp lỗi. Ước tính thời gian di chuyển và tuyến đường vẫn dùng cấu hình OSRM hiện tại.
