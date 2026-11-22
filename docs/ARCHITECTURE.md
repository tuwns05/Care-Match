# Kiến trúc Hệ thống (SOA Architecture)

## 1. Tổng quan Kiến trúc

Hệ thống **Care Platform** được thiết kế theo kiến trúc hướng dịch vụ (**SOA**) trong một **NestJS Monorepo** gồm **1 API Gateway**, **8 Microservices** và **4 thư viện dùng chung (`libs/`)**.

* **Giao tiếp đồng bộ (REST/HTTP)**: Các service gọi nhau qua REST bằng `@app/http-client` (`InternalHttpClient`) với timeout, retry cho lỗi tạm thời, tự động đính kèm `x-internal-key` và `x-request-id`.
* **Bảo mật đường dẫn nội bộ**: Mọi endpoint `/internal/*` chỉ dành cho giao tiếp giữa các service, được bảo vệ bằng `InternalKeyGuard` và bị **chặn hoàn toàn tại API Gateway**.
* **Xác thực đa lớp (Defense-in-Depth)**: API Gateway kiểm tra sớm JWT cho các route không công khai, nhưng **mỗi microservice vẫn tự xác thực lại JWT** độc lập bằng `JwtAuthGuard` và kiểm tra phân quyền bằng `RolesGuard` (không tin cậy header người dùng do Gateway chuyển tiếp).
* **Không dùng Message Broker rời**: Việc đồng bộ hồ sơ nhân viên sang Qdrant sử dụng cơ chế **kéo (pull)** định kỳ từ `booking-process-service` sang `profile-service` (`GET /internal/caregivers/index-feed?updatedSince=`), giữ đúng chiều phụ thuộc từ Process Service xuống Entity Service.

---

## 2. Bảng Tổng hợp các Service

| STT | Tên Service | Cổng | Schema DB | Role DB | Các Bảng (14 bảng) | Modules | Hạ tầng sử dụng |
| :-: | --- | :-: | --- | --- | --- | --- | --- |
| 0 | `api-gateway` | `3000` | *(Không)* | *(Không)* | *(Không)* | `proxy`, `security`, `health` | *(Không)* |
| 1 | `auth-service` | `3001` | `auth_db` | `auth_role` | `users` | `auth`, `users` | PostgreSQL, Redis (refresh token) |
| 2 | `profile-service` | `3002` | `profile_db` | `profile_role` | `patients`, `caregivers`, `feedbacks` | `patients`, `caregivers`, `feedbacks` | PostgreSQL |
| 3 | `catalog-service` | `3003` | `catalog_db` | `catalog_role` | `services`, `promotions` | `services`, `promotions` | PostgreSQL |
| 4 | `scheduling-service` | `3004` | `scheduling_db` | `scheduling_role` | `schedules` | `schedules` | PostgreSQL, Redis (khóa giữ ca) |
| 5 | `payment-service` | `3005` | `payment_db` | `payment_role` | `payments`, `wallet_transactions` | `payments`, `wallet` | PostgreSQL |
| 6 | `notification-service` | `3006` | `notification_db` | `notification_role` | `notifications`, `messages` | `notifications`, `messages` | PostgreSQL |
| 7 | `booking-process-service` | `3007` | `booking_db` | `booking_role` | `bookings`, `booking_status_history` | `bookings`, `matching`, `reports` | PostgreSQL, Redis + BullMQ, Qdrant, Embedding |
| 8 | `care-record-service` | `3008` | `care_record_db` | `care_record_role` | `care_records` | `care-records` | PostgreSQL |

---

## 3. Sơ đồ Phụ thuộc giữa các Service và Hạ tầng

```mermaid
flowchart TB
    Client["Client (Web / Mobile)"] -->|"HTTP /api/v1/*"| GW["api-gateway (:3000)"]

    subgraph Services["Microservices Layer"]
        AUTH["auth-service (:3001)"]
        PROF["profile-service (:3002)"]
        CAT["catalog-service (:3003)"]
        SCHED["scheduling-service (:3004)"]
        PAY["payment-service (:3005)"]
        NOTIF["notification-service (:3006)"]
        BOOK["booking-process-service (:3007)\n(Saga + Matching + Reports)"]
        CARE["care-record-service (:3008)"]
    end

    GW --> AUTH
    GW --> PROF
    GW --> CAT
    GW --> SCHED
    GW --> PAY
    GW --> NOTIF
    GW --> BOOK
    GW --> CARE

    %% Orchestration calls from Booking Process Service
    BOOK -->|"/internal/caregivers/index-feed"| PROF
    BOOK -->|"GET /services/:id"| CAT
    BOOK -->|"/internal/schedules/*"| SCHED
    BOOK -->|"/internal/payments/*"| PAY
    BOOK -->|"/internal/notifications"| NOTIF

    %% Callback from Payment Service to Booking Process Service
    PAY -->|"/internal/bookings/:id/payment-result"| BOOK

    subgraph Infra["Infrastructure Layer (Docker Internal Network)"]
        PG[("PostgreSQL 16\n(1 DB care_platform - 8 Schemas & 8 Roles)")]
        REDIS[("Redis 7\n(Refresh Token, Slot Lock, BullMQ)")]
        QDRANT[("Qdrant Vector DB\n(caregivers collection)")]
        EMBED["Python FastAPI Embedding\n(Self-hosted bge-m3)"]
    end

    AUTH & PROF & CAT & SCHED & PAY & NOTIF & BOOK & CARE --> PG
    AUTH & SCHED & BOOK --> REDIS
    BOOK --> QDRANT
    BOOK --> EMBED
```

---

## 4. Chiến lược Cơ sở Dữ liệu: Một Máy chủ Vật lý, Nhiều Schema & Role Cách ly

### Lý do lựa chọn
Thay vì khởi chạy 8 container PostgreSQL riêng biệt (tiêu tốn nhiều RAM và chi phí vận hành khi chạy cục bộ hoặc triển khai đồ án), hệ thống sử dụng **một máy chủ PostgreSQL 16 duy nhất** với một database `care_platform`, nhưng **cách ly chặt chẽ ở tầng logic và phân quyền** thành **8 schema và 8 role riêng biệt**.

### Cơ chế cưỡng chế cách ly (Enforced Isolation)
1. **Không chia sẻ quyền**: Script khởi tạo `infra/postgres/init/01-init-schemas-and-roles.sh` thu hồi toàn bộ quyền trên schema `public` từ `PUBLIC` (`REVOKE ALL ON SCHEMA public FROM PUBLIC`).
2. **Mỗi Service một Role & một Schema**: Mỗi role (ví dụ `auth_role`) chỉ được cấp quyền `USAGE, CREATE` và quyền thao tác bảng trên đúng schema của mình (`auth_db`), đồng thời cố định `search_path` về schema đó.
3. **Cấm truy vấn chéo Schema & Cấm import chéo Entity**:
   * Ở tầng ứng dụng: Không service nào được import entity của service khác.
   * Ở tầng CSDL: Nếu một service cố tình viết câu lệnh SQL đọc bảng ở schema của service khác (ví dụ `profile_role` truy vấn `SELECT * FROM auth_db.users`), PostgreSQL sẽ từ chối ngay với lỗi `permission denied for schema` (được kiểm chứng tự động bằng test tích hợp `infra/postgres-isolation.spec.ts`).
