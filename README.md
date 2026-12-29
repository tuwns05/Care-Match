# Care-Match

Care-Match giúp gia đình đặt người chăm sóc tại nhà theo giờ, theo lịch hẹn hoặc theo tuần. Nhân viên có thể nhận ca gần mình, còn quản trị viên theo dõi giao dịch và xử lý các trường hợp hủy ca, vắng mặt hoặc khiếu nại.

## Hai cách đặt lịch

| | Đặt ngay | Đặt trước |
| --- | --- | --- |
| Khi nào dùng | Cần người trong vòng một giờ | Chọn ngày giờ cụ thể hoặc đặt chuỗi ca hằng tuần |
| Cách tìm người | Ưu tiên nhân viên đang trực và bật tự nhận. Nếu chưa ghép được, mời nhân viên nhận thủ công | Sau khi xác nhận cọc, hiển thị ca cho nhân viên phù hợp trên bảng Đơn đặt trước |
| Phía nhân viên | Xác minh khuôn mặt và bật GPS để vào phiên | Chủ động chọn ca, không cần vào phiên hoặc khai báo giờ rảnh |

Khách có thể lưu nhiều địa chỉ, chọn điểm mặc định và theo dõi hành trình. Hệ thống hỗ trợ ví, chuyển khoản qua payOS và tiền mặt. Với ca đặt trước, khách cọc 10% qua ví hoặc chuyển khoản, kể cả khi chọn trả phần còn lại bằng tiền mặt.

## Kiến trúc SOA

```mermaid
flowchart LR
  UI[React + Vite] --> GW[API Gateway]
  GW --> B[Booking Process]
  GW --> A[Auth / Profile / eKYC]
  GW --> C[Catalog / Scheduling]
  GW --> P[Payment]
  GW --> N[Notification / Care Record]
  B -->|HTTP nội bộ| P
  B --> Q[Redis + BullMQ]
  B -.-> M[Qdrant + Embedding]
  A --> L[Liveness]
```

Sơ đồ nhóm các dịch vụ theo chức năng. Backend gồm API Gateway và 9 dịch vụ nghiệp vụ NestJS. Mỗi dịch vụ nghiệp vụ có database và tài khoản PostgreSQL riêng. Booking điều phối trạng thái ca, còn Payment quản lý ví và sổ giao dịch. Chế độ ghép đơn `simple` dùng được khi chưa có Qdrant và mô hình embedding.

## Chạy thử trên máy cá nhân

Cần Git, Node.js 24, npm và Docker Compose v2. Các lệnh dưới đây dùng PowerShell tại thư mục gốc của dự án.

### 1. Tải mã nguồn và cài thư viện

```powershell
git clone https://github.com/tuwns05/Care-Match.git
cd Care-Match
npm ci
npm --prefix frontend ci
Copy-Item .env.example .env
Copy-Item frontend/.env.example frontend/.env.local
```

Nếu đã có tệp cấu hình, giữ lại giá trị đang dùng. Trong `.env`, chọn `NODE_ENV=development`, `MATCHING_MODE=simple` và thay các giá trị mẫu của JWT, khóa nội bộ và mật khẩu cơ sở dữ liệu trước lần khởi tạo đầu tiên. Nếu cổng 5432 đang bận, đổi `POSTGRES_PORT` sang một cổng trống, ví dụ 55432.

### 2. Khởi tạo dữ liệu

```powershell
docker compose --env-file .env -f infra/docker-compose.yml up -d --wait postgres redis
npm run migration:run:all
npm run seed:run -- catalog-service
```

Để thử đặt lịch bằng dữ liệu giả, thêm `CAREMATCH_DEMO_PASSWORD` dài ít nhất 12 ký tự vào `.env` rồi chạy lệnh sau. Script tạo một khách hàng và 10 nhân viên ở Pleiku. Chỉ dùng trên máy phát triển.

```powershell
node scripts/seed-booking-demo.cjs --customer
```

### 3. Khởi động ứng dụng

```powershell
docker compose --env-file .env -f infra/docker-compose.yml --profile full up -d --build
docker compose --env-file .env -f infra/docker-compose.yml --profile full ps
npm --prefix frontend run dev
```

Lần build đầu cần Internet để tải mô hình. Nếu chỉ thử đặt trước, có thể [chạy backend bằng Node](docs/BOOKING-MANUAL-TEST.md#phạm-vi-và-cách-chạy-lại) thay cho nhóm container backend. Chỉ chạy một bộ backend tại một thời điểm.

Mở [ứng dụng](http://localhost:5173/login), [kiểm tra API Gateway](http://localhost:3000/health) hoặc xem [Swagger](http://localhost:3000/docs). Bản đồ là tùy chọn. Khi chưa có khóa, dùng GPS hoặc nhập tọa độ theo [hướng dẫn bản đồ](docs/MAPS.md).

### 4. Thử một ca đặt trước

1. Mở hai phiên trình duyệt riêng và đăng nhập bằng [hai tài khoản thử](docs/BOOKING-MANUAL-TEST.md#mở-hai-vai-trò) vừa tạo.
2. Khách chọn hồ sơ **Demo Người thân**, đặt ca hai giờ tại điểm thử Pleiku sau ba ngày và cọc bằng ví thử.
3. Nhân viên mở **Đơn đặt trước**, chọn ca vừa tạo và nhận ca.
4. Khách mở **Lịch đã đặt** để kiểm tra nhân viên được phân công. Đối chiếu số dư ví và tiền cọc theo [kịch bản kiểm thử](docs/BOOKING-MANUAL-TEST.md).

Không dùng giấy tờ thật hoặc chuyển tiền thật khi chạy demo. Tài khoản thử không có dữ liệu khuôn mặt để xác minh vào phiên đặt ngay.

## Kiểm tra mã nguồn

```powershell
npm test -- --testPathPattern=apps/booking-process-service/src
npm --prefix frontend run build
node --test frontend/test/*.test.mjs
```

## Cấu trúc và tài liệu

| Thư mục | Nội dung |
| --- | --- |
| [apps](apps/) | API Gateway, dịch vụ nghiệp vụ và migration |
| [libs](libs/) | Thư viện NestJS dùng chung, HTTP nội bộ và truy cập dữ liệu |
| [frontend](frontend/) | Giao diện React, TypeScript và Tailwind CSS |
| [infra](infra/) | Docker Compose, PostgreSQL, embedding và xác minh khuôn mặt |
| [scripts](scripts/) | Chạy dịch vụ, migration và dữ liệu thử |
| [docs](docs/) | [Kiến trúc](docs/ARCHITECTURE.md), [cơ sở dữ liệu](docs/DATABASE.md), [đặt lịch](docs/BOOKING.md) và [đặt ngay](docs/BOOKING-NOW.md) |

## Nhóm phát triển và đóng góp

Các phần đã đóng góp theo lịch sử Git gồm **tuwns05** (điều phối ca và giao diện), **then1601** (thông báo và xác minh chứng chỉ), **BTKhang** (ví, thanh toán và eKYC), **QuangDat** (phản hồi).

Để báo lỗi, mở [GitHub Issues](https://github.com/tuwns05/Care-Match/issues) kèm bước tái hiện, kết quả mong đợi và kết quả thực tế. Che thông tin cá nhân và khóa API trước khi gửi ảnh. Khi đóng góp mã, tạo nhánh riêng và ghi cách kiểm thử trong pull request.

## Giấy phép

Dự án đang khai báo `UNLICENSED` trong [package.json](package.json) và chưa có tệp giấy phép phân phối.
