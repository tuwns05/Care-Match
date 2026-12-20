# Care Platform — Hệ thống Đặt lịch và Điều phối Chăm sóc Sức khỏe Tại nhà (SOA)

Hệ thống backend theo kiến trúc **Service-Oriented Architecture (SOA)** xây dựng bằng **NestJS Monorepo**, **PostgreSQL 16** (mỗi service một database & role riêng biệt trên 1 container PostgreSQL), **Redis 7 + BullMQ**, **Qdrant Vector Database** và **Self-hosted Python Embedding Service (`bge-m3`)**.

---

## 1. Bảng Cổng & Dịch vụ

| Ứng dụng | Cổng | Database PostgreSQL | Role PostgreSQL | Bảng dữ liệu | Swagger | Healthcheck |
| --- | :---: | --- | --- | --- | --- | --- |
| `api-gateway` | `3000` | *(Không có)* | *(Không có)* | *(Không có)* | `http://localhost:3000/docs` | `http://localhost:3000/health` |
| `auth-service` | `3001` | `auth_db` | `auth_role` | `users` | `http://localhost:3001/docs` | `http://localhost:3001/health` |
| `profile-service` | `3002` | `profile_db` | `profile_role` | `patients`, `caregivers`, `feedbacks` | `http://localhost:3002/docs` | `http://localhost:3002/health` |
| `catalog-service` | `3003` | `catalog_db` | `catalog_role` | `services`, `promotions` | `http://localhost:3003/docs` | `http://localhost:3003/health` |
| `scheduling-service` | `3004` | `scheduling_db` | `scheduling_role` | `schedules` | `http://localhost:3004/docs` | `http://localhost:3004/health` |
| `payment-service` | `3005` | `payment_db` | `payment_role` | `payments`, `wallet_transactions` | `http://localhost:3005/docs` | `http://localhost:3005/health` |
| `notification-service` | `3006` | `notification_db` | `notification_role` | `notifications`, `messages` | `http://localhost:3006/docs` | `http://localhost:3006/health` |
| `booking-process-service` | `3007` | `booking_db` | `booking_role` | `bookings`, `booking_status_history` | `http://localhost:3007/docs` | `http://localhost:3007/health` |
| `care-record-service` | `3008` | `care_record_db` | `care_record_role` | `care_records` | `http://localhost:3008/docs` | `http://localhost:3008/health` |

### Hạ tầng nội bộ (Docker Compose)
* **PostgreSQL 16**: `127.0.0.1:5432` (8 database độc lập: `auth_db`, `profile_db`, `catalog_db`, `scheduling_db`, `payment_db`, `notification_db`, `booking_db`, `care_record_db`)
* **Redis 7**: `127.0.0.1:6379`
* **Qdrant**: `127.0.0.1:6333` (chỉ `booking-process-service` gọi)
* **Python Embedding Container**: `127.0.0.1:8080` (chỉ `booking-process-service` gọi)

---

## 2. Cài đặt

```bash
# 1. Cài đặt dependencies ở thư mục gốc
npm install

# 2. Tạo file .env từ .env.example
cp .env.example .env
```

---

## 3. Chạy Hạ tầng (Docker Compose)

```bash
# Khởi động PostgreSQL 16, Redis 7, Qdrant, và Python Embedding Container
docker compose -f infra/docker-compose.yml up -d

# Kiểm tra trạng thái healthy của các container hạ tầng
docker compose -f infra/docker-compose.yml ps

# Chạy toàn bộ 9 ứng dụng + hạ tầng trong Docker (profile full)
docker compose -f infra/docker-compose.yml --profile full up -d --build
```

---

## 4. Build, Lint & Chạy Ứng dụng (Local Dev)

```bash
# Build toàn bộ 9 ứng dụng
npm run build

# Kiểm tra ESLint
npm run lint

# Chạy 1 ứng dụng cụ thể ở chế độ watch
npx nest start api-gateway --watch
npx nest start auth-service --watch

# Chạy đồng thời cả 9 ứng dụng
npm run build
```

---

## 5. Migration, Seed & Kiểm thử (Tests)

```bash
# Chạy migration cho một hoặc tất cả service
npm run migration:run -- auth-service
npm run migration:run:all

# Chạy seed cho một hoặc tất cả service
npm run seed:run -- catalog-service
npm run seed:run:all

# Chạy unit tests cho thư viện dùng chung (libs/common)
npm run test:unit

# Chạy test kiểm tra phân quyền & cách ly 8 database/role trên PostgreSQL thật
npm run test:infra

# Chạy smoke tests cho toàn bộ 9 ứng dụng
npm run test:smoke

# Chạy toàn bộ test suite
npm test
```

### Luồng ví và chia doanh thu

Khách hàng nạp tiền vào ví rồi thanh toán khi đặt lịch. Nhân viên nhận lịch, bắt đầu ca và hoàn tất công việc; khi hoàn tất, hệ thống ghi nhận 85% giá trị lịch vào ví nhân viên và 15% vào ví nền tảng. Giao dịch chia tiền được xử lý idempotent để không cộng trùng khi gửi lại yêu cầu. Nhân viên xem thu nhập tại `/wallet`, quản trị viên xem ví nền tảng tại `/admin/wallet`.
