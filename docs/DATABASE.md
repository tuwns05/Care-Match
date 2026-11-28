# Thiết kế Cơ sở Dữ liệu (Database Design)

Tài liệu này mô tả đầy đủ kiến trúc lưu trữ dữ liệu của hệ thống **Care Platform (SOA)**, bao gồm **PostgreSQL 16** (14 bảng chia vào **8 database & 8 role riêng biệt** trên 1 container PostgreSQL), **Redis 7** (dữ liệu tạm, khóa ca, BullMQ) và **Qdrant Vector Database** (chỉ mục ghép nhân viên theo ngữ nghĩa).

> **Trạng thái hiện tại (Giai đoạn 0)**: 8 database/role PostgreSQL độc lập và test cách ly (`infra/postgres-isolation.spec.ts`) đã cấu hình xong. Các lớp TypeORM Entity hiện mới kế thừa `BaseEntity` (khung stub) và các thư mục `migrations/` / `seeds/` chưa có file migration thực thi; thiết kế cột chi tiết dưới đây là đặc tả chuẩn để triển khai ở các giai đoạn tiếp theo.

---

## 1. Tổng quan Kiến trúc Lưu trữ

| Thành phần | Công nghệ | Vai trò | Phạm vi truy cập |
| --- | --- | --- | --- |
| **CSDL Quan hệ (Source of Truth)** | PostgreSQL 16 (8 databases) | Lưu toàn bộ dữ liệu nghiệp vụ ACID trong **8 database riêng biệt** và **14 bảng** | Mỗi microservice chỉ kết nối tới đúng 1 database bằng 1 role riêng |
| **Cache, Lock & Queue** | Redis 7 | Refresh token, khóa giữ ca (90s / 600s), hàng đợi BullMQ (timeout 60s / 10 phút), cache báo cáo | `auth-service`, `scheduling-service`, `booking-process-service` |
| **Vector Search Index** | Qdrant (`v1.12.5`) | Lọc cứng và tìm kiếm tương đồng ngữ nghĩa (Cosine, 1024 chiều) cho hồ sơ nhân viên | Chỉ `booking-process-service` |

---

## 2. Quy ước Thiết kế & Cách ly PostgreSQL

### 2.1. Quy ước chung
* **Khóa chính (`id`)**: `UUID` sinh bằng `gen_random_uuid()` (định nghĩa trong `BaseEntity` tại `libs/database/src/base.entity.ts`, bật extension `pgcrypto` trong từng database).
* **Dấu thời gian**: `created_at` và `updated_at` kiểu `TIMESTAMPTZ` (mặc định `NOW()`).
* **Trạng thái & phân loại**: Dùng `VARCHAR` kết hợp ràng buộc `CHECK` trong migration (dễ mở rộng hơn `ENUM` của PostgreSQL, khớp với `@app/contracts`).
* **Tiền tệ**: Dùng `BIGINT` (đơn vị VNĐ, không dùng số thực) để tính toán thanh toán và số dư ví chính xác tuyệt đối.
* **Khóa ngoại giữa các service**: **Không thể và không tạo `FOREIGN KEY` chéo database**. Các cột tham chiếu sang service khác (như `user_id`, `customer_id`, `caregiver_id`, `patient_id`, `service_id`, `booking_id`) chỉ lưu UUID tham chiếu logic và được đánh chỉ mục (`INDEX`).
* **Quản lý migration**: Tắt hoàn toàn `synchronize: false`; mọi thay đổi bảng đều đi qua TypeORM Migration với bảng lịch sử `typeorm_migrations` nằm riêng trong từng database.

### 2.2. Bảng Phân bổ 8 Database & 8 Role (Database-per-Service)

Khởi tạo bởi `infra/postgres/init/01-init-databases-and-roles.sh` (mỗi database có `OWNER` riêng và thu hồi toàn bộ quyền từ `PUBLIC` với `REVOKE ALL ON DATABASE <db> FROM PUBLIC`, đảm bảo không service nào kết nối hoặc truy vấn chéo sang database của service khác):

| STT | Microservice | Database | Role | Số bảng | Danh sách bảng |
| :-: | --- | --- | --- | :-: | --- |
| 1 | `auth-service` | `auth_db` | `auth_role` | 1 | `users` |
| 2 | `profile-service` | `profile_db` | `profile_role` | 3 | `patients`, `caregivers`, `feedbacks` |
| 3 | `catalog-service` | `catalog_db` | `catalog_role` | 2 | `services`, `promotions` |
| 4 | `scheduling-service` | `scheduling_db` | `scheduling_role` | 1 | `schedules` |
| 5 | `payment-service` | `payment_db` | `payment_role` | 2 | `payments`, `wallet_transactions` |
| 6 | `notification-service` | `notification_db` | `notification_role` | 2 | `notifications`, `messages` |
| 7 | `booking-process-service` | `booking_db` | `booking_role` | 2 | `bookings`, `booking_status_history` |
| 8 | `care-record-service` | `care_record_db` | `care_record_role` | 1 | `care_records` |
| **Tổng** | **8 Services** | **8 Databases** | **8 Roles** | **14** | **14 bảng** |

> **Ghi chú tinh gọn từ bản 26 bảng**: Đã gộp `CUSTOMERS` → `users`; `CERTIFICATES` → cột `jsonb` trong `caregivers`; `CAREGIVER_SERVICES` suy ra từ chứng chỉ; `REVIEWS` + `COMPLAINTS` → `feedbacks`; `CANCELLATION_POLICIES` → cột trong `services`; `REFUNDS` → cột trong `payments`; `WALLETS` + `WITHDRAWAL_REQUESTS` → sổ giao dịch `wallet_transactions`; `CARE_NOTES` → `care_records`; bỏ `REFRESH_TOKENS` (lưu Redis), `CONVERSATIONS` (gắn trực tiếp `booking_id` trên `messages`), `REPORT_SUMMARIES` (truy vấn tổng hợp trên `bookings` + cache Redis).

---

## 3. Sơ đồ Quan hệ Logic (ERD)

*(Các nét liền trong cùng database là khóa ngoại vật lý `FK`; các nét đứt giữa các database là tham chiếu logic theo UUID, không tạo FK ở tầng DB).*

```mermaid
erDiagram
    USERS {
        uuid id PK
        varchar email UK
        varchar phone UK
        varchar role
        varchar status
    }

    PATIENTS {
        uuid id PK
        uuid customer_id "logical -> auth_db.users"
        varchar full_name
        text underlying_conditions
    }

    CAREGIVERS {
        uuid id PK
        uuid user_id UK "logical -> auth_db.users"
        varchar major
        varchar department
        text skills_description
        jsonb certificates
        varchar status
    }

    FEEDBACKS {
        uuid id PK
        uuid booking_id "logical -> booking_db.bookings"
        uuid customer_id "logical -> auth_db.users"
        uuid caregiver_id FK
        varchar type
        smallint rating
    }

    SERVICES {
        uuid id PK
        varchar code UK
        varchar required_cert_code
        bigint unit_price
    }

    PROMOTIONS {
        uuid id PK
        varchar code UK
        varchar discount_type
        bigint discount_value
    }

    SCHEDULES {
        uuid id PK
        uuid caregiver_id "logical -> profile_db.caregivers"
        date work_date
        timestamptz start_time
        timestamptz end_time
        varchar status
    }

    BOOKINGS {
        uuid id PK
        uuid customer_id "logical -> auth_db.users"
        uuid patient_id "logical -> profile_db.patients"
        uuid service_id "logical -> catalog_db.services"
        uuid caregiver_id "logical -> profile_db.caregivers"
        varchar status
        jsonb match_candidates
        smallint invite_index
        bigint total_amount
    }

    BOOKING_STATUS_HISTORY {
        uuid id PK
        uuid booking_id FK
        varchar from_status
        varchar to_status
    }

    PAYMENTS {
        uuid id PK
        uuid booking_id UK "logical -> booking_db.bookings"
        uuid customer_id "logical -> auth_db.users"
        bigint amount
        varchar status
    }

    WALLET_TRANSACTIONS {
        uuid id PK
        uuid caregiver_id "logical -> profile_db.caregivers"
        uuid booking_id "logical -> booking_db.bookings"
        varchar type
        bigint amount
        varchar status
    }

    NOTIFICATIONS {
        uuid id PK
        uuid user_id "logical -> auth_db.users"
        varchar channel
        varchar type
        boolean is_read
    }

    MESSAGES {
        uuid id PK
        uuid booking_id "logical -> booking_db.bookings"
        uuid sender_id "logical -> auth_db.users"
        text content
    }

    CARE_RECORDS {
        uuid id PK
        uuid booking_id "logical -> booking_db.bookings"
        uuid caregiver_id "logical -> profile_db.caregivers"
        varchar note_type
        jsonb vital_signs
    }

    CAREGIVERS ||--o{ FEEDBACKS : "receives (FK)"
    BOOKINGS ||--o{ BOOKING_STATUS_HISTORY : "tracks (FK)"
    USERS ||..o{ PATIENTS : "owns"
    USERS ||..o| CAREGIVERS : "has profile"
    USERS ||..o{ BOOKINGS : "places"
    PATIENTS ||..o{ BOOKINGS : "for patient"
    SERVICES ||..o{ BOOKINGS : "uses service"
    CAREGIVERS ||..o{ SCHEDULES : "registers"
    CAREGIVERS ||..o{ BOOKINGS : "assigned to"
    BOOKINGS ||..o| PAYMENTS : "paid by"
    BOOKINGS ||..o{ WALLET_TRANSACTIONS : "earns"
    BOOKINGS ||..o{ MESSAGES : "chat in"
    BOOKINGS ||..o{ CARE_RECORDS : "documented by"
    USERS ||..o{ NOTIFICATIONS : "notified"
```

---

## 4. Chi tiết 14 Bảng theo từng Database

Mọi bảng đều kế thừa 3 cột chuẩn từ `BaseEntity`:
* `id` (`UUID`, `PK`, `DEFAULT gen_random_uuid()`)
* `created_at` (`TIMESTAMPTZ`, `NOT NULL`, `DEFAULT NOW()`)
* `updated_at` (`TIMESTAMPTZ`, `NOT NULL`, `DEFAULT NOW()`)

---

### 4.1. Database `auth_db` (`auth-service`)

#### Bảng `users`
Lưu tài khoản đăng nhập cho cả `CUSTOMER`, `CAREGIVER`, `ADMIN` (gộp thông tin chung của khách hàng từ `CUSTOMERS`).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PK` | Mã người dùng |
| `email` | `VARCHAR(255)` | `UNIQUE, NOT NULL` | Email đăng nhập |
| `phone` | `VARCHAR(20)` | `UNIQUE, NOT NULL` | Số điện thoại đăng nhập |
| `password_hash` | `VARCHAR(255)` | `NOT NULL` | Mật khẩu băm (`bcrypt`) |
| `full_name` | `VARCHAR(150)` | `NULL` | Họ và tên |
| `avatar_url` | `TEXT` | `NULL` | Đường dẫn ảnh đại diện |
| `role` | `VARCHAR(20)` | `NOT NULL, CHECK IN ('CUSTOMER','CAREGIVER','ADMIN')` | Vai trò người dùng |
| `status` | `VARCHAR(20)` | `NOT NULL, DEFAULT 'ACTIVE', CHECK IN ('ACTIVE','INACTIVE','LOCKED')` | Trạng thái tài khoản |
| `status_reason` | `TEXT` | `NULL` | Lý do khóa/tạm ngưng (nếu có) |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm tạo / cập nhật |

* **Index đề xuất**: `idx_users_role_status (role, status)`.

---

### 4.2. Database `profile_db` (`profile-service`)

#### Bảng `patients`
Hồ sơ người được chăm sóc thuộc sở hữu của một khách hàng.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PK` | Mã người được chăm sóc |
| `customer_id` | `UUID` | `NOT NULL` | Tham chiếu logic tới `auth_db.users.id` |
| `full_name` | `VARCHAR(150)` | `NOT NULL` | Họ tên người được chăm sóc |
| `relationship` | `VARCHAR(50)` | `NULL` | Quan hệ với khách hàng (Bố, Mẹ, Bản thân...) |
| `date_of_birth` | `DATE` | `NULL` | Ngày sinh |
| `gender` | `VARCHAR(20)` | `NULL, CHECK IN ('MALE','FEMALE','OTHER')` | Giới tính |
| `underlying_conditions` | `TEXT` | `NULL` | Bệnh nền (dùng ghép cặp & hiển thị cho nhân viên nhận ca) |
| `allergies` | `TEXT` | `NULL` | Dị ứng |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm tạo / cập nhật |

* **Index đề xuất**: `idx_patients_customer_id (customer_id)`.

#### Bảng `caregivers`
Hồ sơ chuyên môn nhân viên chăm sóc; là nguồn dữ liệu gốc (Source of Truth) để đồng bộ sang Qdrant.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PK` | Mã hồ sơ nhân viên (cũng là Point ID trên Qdrant) |
| `user_id` | `UUID` | `UNIQUE, NOT NULL` | Tham chiếu logic tới `auth_db.users.id` |
| `major` | `VARCHAR(30)` | `NOT NULL, CHECK IN ('DOCTOR','NURSE','THERAPIST','CAREGIVER')` | Chuyên ngành (`Specialty`) |
| `department` | `VARCHAR(150)` | `NOT NULL` | Khoa / lĩnh vực công tác |
| `experience_years` | `SMALLINT` | `NOT NULL, DEFAULT 0, CHECK (>= 0)` | Số năm kinh nghiệm |
| `skills_description` | `TEXT` | `NOT NULL` | Mô tả kỹ năng và nhóm bệnh đã chăm sóc (bắt buộc để tạo vector) |
| `certificates` | `JSONB` | `NOT NULL, DEFAULT '[]'` | Danh sách chứng chỉ: `[{"certCode": "CERT_ELDERLY", "certNumber": "...", "expiryDate": "2028-12-31"}]` |
| `base_address` | `TEXT` | `NOT NULL` | Địa chỉ cơ sở hoạt động |
| `base_lat` | `DOUBLE PRECISION` | `NOT NULL` | Vĩ độ cơ sở |
| `base_lon` | `DOUBLE PRECISION` | `NOT NULL` | Kinh độ cơ sở |
| `rating_avg` | `NUMERIC(3,2)` | `NOT NULL, DEFAULT 0.00` | Điểm đánh giá trung bình |
| `rating_count` | `INTEGER` | `NOT NULL, DEFAULT 0` | Tổng số lượt đánh giá |
| `status` | `VARCHAR(20)` | `NOT NULL, DEFAULT 'PENDING', CHECK IN ('PENDING','APPROVED','REJECTED','PAUSED','SUSPENDED')` | Trạng thái duyệt hồ sơ (`CaregiverStatus`) |
| `approval_reason` | `TEXT` | `NULL` | Ghi chú duyệt / từ chối của Admin |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | `updated_at` dùng cho cơ chế pull sync sang Qdrant |

* **Index đề xuất**: `idx_caregivers_status_updated (status, updated_at)`, `idx_caregivers_major (major)`.

#### Bảng `feedbacks`
Gộp đánh giá (`REVIEW`) và khiếu nại (`COMPLAINT`); nằm chung schema `profile_db` để cập nhật `caregivers.rating_avg` và `rating_count` trong cùng một transaction ACID.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PK` | Mã phản hồi |
| `booking_id` | `UUID` | `NOT NULL` | Tham chiếu logic tới `booking_db.bookings.id` |
| `customer_id` | `UUID` | `NOT NULL` | Tham chiếu logic tới `auth_db.users.id` |
| `caregiver_id` | `UUID` | `NOT NULL, FK -> profile_db.caregivers(id)` | Nhân viên được đánh giá / khiếu nại |
| `type` | `VARCHAR(20)` | `NOT NULL, CHECK IN ('REVIEW','COMPLAINT')` | Loại phản hồi |
| `rating` | `SMALLINT` | `NULL, CHECK (rating BETWEEN 1 AND 5)` | Điểm sao (bắt buộc khi `type = 'REVIEW'`) |
| `comment` | `TEXT` | `NULL` | Nội dung nhận xét / khiếu nại |
| `status` | `VARCHAR(20)` | `NOT NULL, DEFAULT 'OPEN', CHECK IN ('OPEN','IN_REVIEW','RESOLVED','REJECTED')` | Trạng thái xử lý (áp dụng cho khiếu nại) |
| `resolution_note` | `TEXT` | `NULL` | Ghi chú xử lý của Admin |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm tạo / cập nhật |

* **Index đề xuất**: `UNIQUE (booking_id, type)` (mỗi đơn tối đa 1 đánh giá), `idx_feedbacks_caregiver_id (caregiver_id)`, `idx_feedbacks_type_status (type, status)`.

---

### 4.3. Database `catalog_db` (`catalog-service`)

#### Bảng `services`
Danh mục dịch vụ chăm sóc tại nhà (gộp chính sách hủy đơn).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PK` | Mã dịch vụ |
| `code` | `VARCHAR(50)` | `UNIQUE, NOT NULL` | Mã định danh dịch vụ (vd: `SVC_ELDERLY_CARE`) |
| `name` | `VARCHAR(150)` | `NOT NULL` | Tên dịch vụ |
| `description` | `TEXT` | `NULL` | Mô tả chi tiết |
| `required_cert_code` | `VARCHAR(50)` | `NOT NULL` | Mã chứng chỉ bắt buộc (dùng lọc cứng trên Qdrant) |
| `unit_price` | `BIGINT` | `NOT NULL, CHECK (>= 0)` | Đơn giá (VNĐ) |
| `unit_type` | `VARCHAR(20)` | `NOT NULL, DEFAULT 'HOUR', CHECK IN ('HOUR','SHIFT','SESSION')` | Đơn vị tính |
| `min_duration_hours` | `SMALLINT` | `NOT NULL, DEFAULT 1, CHECK (>= 1)` | Thời lượng tối thiểu (giờ) |
| `cancellation_policy` | `JSONB` | `NOT NULL, DEFAULT '{}'` | Quy tắc hủy/hoàn tiền (gộp từ `CANCELLATION_POLICIES`) |
| `is_active` | `BOOLEAN` | `NOT NULL, DEFAULT TRUE` | Trạng thái mở bán dịch vụ |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm tạo / cập nhật |

#### Bảng `promotions`
Mã khuyến mãi áp dụng khi đặt lịch.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PK` | Mã khuyến mãi |
| `code` | `VARCHAR(50)` | `UNIQUE, NOT NULL` | Mã nhập khuyến mãi (vd: `WELCOME50K`) |
| `name` | `VARCHAR(150)` | `NOT NULL` | Tên chương trình |
| `discount_type` | `VARCHAR(20)` | `NOT NULL, CHECK IN ('PERCENT','FIXED')` | Kiểu giảm giá |
| `discount_value` | `BIGINT` | `NOT NULL, CHECK (>= 0)` | Giá trị giảm (% hoặc VNĐ) |
| `start_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm bắt đầu hiệu lực |
| `end_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm hết hiệu lực |
| `is_active` | `BOOLEAN` | `NOT NULL, DEFAULT TRUE` | Trạng thái kích hoạt |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm tạo / cập nhật |

---

### 4.4. Database `scheduling_db` (`scheduling-service`)

#### Bảng `schedules`
Lịch làm việc / ca rảnh do nhân viên đăng ký.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PK` | Mã ca lịch |
| `caregiver_id` | `UUID` | `NOT NULL` | Tham chiếu logic tới `profile_db.caregivers.id` |
| `work_date` | `DATE` | `NOT NULL` | Ngày làm việc |
| `start_time` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm bắt đầu ca |
| `end_time` | `TIMESTAMPTZ` | `NOT NULL, CHECK (end_time > start_time)` | Thời điểm kết thúc ca |
| `status` | `VARCHAR(20)` | `NOT NULL, DEFAULT 'AVAILABLE', CHECK IN ('AVAILABLE','HELD','BOOKED')` | Trạng thái ca (`ScheduleStatus`) |
| `booking_id` | `UUID` | `NULL` | Đơn đang giữ/đặt ca (tham chiếu logic `booking_db.bookings.id`) |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm tạo / cập nhật |

* **Index đề xuất**: `idx_schedules_availability (status, start_time, end_time)`, `idx_schedules_caregiver_time (caregiver_id, start_time, end_time)`.

---

### 4.5. Database `payment_db` (`payment-service`)

#### Bảng `payments`
Giao dịch thanh toán 100% và thông tin hoàn tiền (gộp từ `REFUNDS`).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PK` | Mã giao dịch thanh toán |
| `booking_id` | `UUID` | `UNIQUE, NOT NULL` | Tham chiếu logic tới `booking_db.bookings.id` |
| `customer_id` | `UUID` | `NOT NULL` | Tham chiếu logic tới `auth_db.users.id` |
| `amount` | `BIGINT` | `NOT NULL, CHECK (> 0)` | Số tiền thanh toán (VNĐ) |
| `provider` | `VARCHAR(30)` | `NOT NULL, DEFAULT 'MOCK', CHECK IN ('MOCK','VNPAY')` | Cổng thanh toán |
| `status` | `VARCHAR(20)` | `NOT NULL, DEFAULT 'PENDING', CHECK IN ('PENDING','PAID','FAILED','EXPIRED','REFUNDED')` | Trạng thái thanh toán |
| `payment_url` | `TEXT` | `NULL` | Đường dẫn thanh toán trả về cho khách |
| `gateway_txn_id` | `VARCHAR(100)` | `NULL` | Mã giao dịch phía cổng thanh toán |
| `paid_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm thanh toán thành công |
| `refund_amount` | `BIGINT` | `NOT NULL, DEFAULT 0, CHECK (>= 0)` | Số tiền đã hoàn (VNĐ) |
| `refund_reason` | `TEXT` | `NULL` | Lý do hoàn tiền |
| `refunded_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm hoàn tiền |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm tạo / cập nhật |

* **Index đề xuất**: `idx_payments_customer_status (customer_id, status)`.

#### Bảng `wallet_transactions`
Sổ cái giao dịch ví của nhân viên (gộp `WALLETS` và `WITHDRAWAL_REQUESTS`). Số dư khả dụng được tính bằng tổng sổ giao dịch; khi rút tiền phải chạy trong transaction có khóa hàng/tư vấn (`SELECT ... FOR UPDATE` / advisory lock theo `caregiver_id`) để tránh rút vượt số dư.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PK` | Mã giao dịch ví |
| `caregiver_id` | `UUID` | `NOT NULL` | Tham chiếu logic tới `profile_db.caregivers.id` |
| `booking_id` | `UUID` | `NULL` | Đơn liên quan (khi `type = 'EARNING'`) |
| `type` | `VARCHAR(20)` | `NOT NULL, CHECK IN ('EARNING','WITHDRAWAL','ADJUSTMENT')` | Loại giao dịch |
| `amount` | `BIGINT` | `NOT NULL` | Số tiền VNĐ (`> 0` cho cộng thu nhập, `< 0` hoặc quy ước dấu theo `type` khi rút) |
| `status` | `VARCHAR(20)` | `NOT NULL, DEFAULT 'COMPLETED', CHECK IN ('PENDING','COMPLETED','REJECTED')` | Trạng thái (dùng duyệt rút tiền `PENDING` → `COMPLETED`/`REJECTED`) |
| `bank_info` | `JSONB` | `NULL` | Thông tin ngân hàng khi rút: `{"bankName", "accountNumber", "accountHolder"}` |
| `note` | `TEXT` | `NULL` | Ghi chú xử lý của Admin / hệ thống |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm tạo / cập nhật |

* **Index đề xuất**: `idx_wallet_tx_caregiver_status (caregiver_id, status)`, `idx_wallet_tx_type_status (type, status)`.

---

### 4.6. Database `notification_db` (`notification-service`)

#### Bảng `notifications`
Lưu thông báo gửi tới người dùng (lời mời nhận ca, trạng thái đơn, thanh toán...).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PK` | Mã thông báo |
| `user_id` | `UUID` | `NOT NULL` | Tham chiếu logic tới `auth_db.users.id` |
| `channel` | `VARCHAR(20)` | `NOT NULL, CHECK IN ('IN_APP','PUSH','EMAIL','SMS')` | Kênh gửi |
| `type` | `VARCHAR(50)` | `NOT NULL` | Mã loại thông báo (vd: `BOOKING_INVITE`, `PAYMENT_REQUIRED`) |
| `title` | `VARCHAR(200)` | `NOT NULL` | Tiêu đề |
| `body` | `TEXT` | `NOT NULL` | Nội dung |
| `payload` | `JSONB` | `NULL` | Dữ liệu đính kèm (vd: `{"bookingId": "..."}`) |
| `is_read` | `BOOLEAN` | `NOT NULL, DEFAULT FALSE` | Đã đọc hay chưa |
| `read_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm đọc |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm tạo / cập nhật |

* **Index đề xuất**: `idx_notifications_user_read (user_id, is_read, created_at DESC)`.

#### Bảng `messages`
Tin nhắn trao đổi giữa khách hàng và nhân viên gắn trực tiếp theo `booking_id` (bỏ bảng `CONVERSATIONS`).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PK` | Mã tin nhắn |
| `booking_id` | `UUID` | `NOT NULL` | Tham chiếu logic tới `booking_db.bookings.id` |
| `sender_id` | `UUID` | `NOT NULL` | Tham chiếu logic tới `auth_db.users.id` |
| `content` | `TEXT` | `NOT NULL` | Nội dung tin nhắn |
| `attachment_url` | `TEXT` | `NULL` | Đường dẫn tệp đính kèm (nếu có) |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm gửi / cập nhật |

* **Index đề xuất**: `idx_messages_booking_created (booking_id, created_at ASC)`.

---

### 4.7. Database `booking_db` (`booking-process-service`)

#### Bảng `bookings`
Bảng trung tâm điều phối Saga 9 trạng thái, lưu kết quả ghép cặp và dữ liệu phục vụ báo cáo tổng hợp.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PK` | Mã đơn đặt lịch |
| `customer_id` | `UUID` | `NOT NULL` | Tham chiếu logic tới `auth_db.users.id` |
| `patient_id` | `UUID` | `NOT NULL` | Tham chiếu logic tới `profile_db.patients.id` |
| `service_id` | `UUID` | `NOT NULL` | Tham chiếu logic tới `catalog_db.services.id` |
| `caregiver_id` | `UUID` | `NULL` | Nhân viên đang được mời hoặc đã nhận ca (`profile_db.caregivers.id`) |
| `symptom_note` | `TEXT` | `NOT NULL` | Mô tả triệu chứng (nhạy cảm — không đưa lên Qdrant, không ghi log) |
| `start_time` | `TIMESTAMPTZ` | `NOT NULL` | Giờ bắt đầu ca |
| `end_time` | `TIMESTAMPTZ` | `NOT NULL, CHECK (end_time > start_time)` | Giờ kết thúc ca |
| `service_address` | `TEXT` | `NOT NULL` | Địa chỉ thực hiện dịch vụ |
| `service_lat` | `DOUBLE PRECISION` | `NOT NULL` | Vĩ độ địa điểm chăm sóc |
| `service_lon` | `DOUBLE PRECISION` | `NOT NULL` | Kinh độ địa điểm chăm sóc |
| `promotion_code` | `VARCHAR(50)` | `NULL` | Mã khuyến mãi đã áp dụng |
| `subtotal_amount` | `BIGINT` | `NOT NULL, CHECK (>= 0)` | Tạm tính (VNĐ) |
| `discount_amount` | `BIGINT` | `NOT NULL, DEFAULT 0, CHECK (>= 0)` | Số tiền giảm giá (VNĐ) |
| `total_amount` | `BIGINT` | `NOT NULL, CHECK (>= 0)` | Tổng thanh toán 100% (VNĐ) |
| `status` | `VARCHAR(30)` | `NOT NULL, CHECK IN ('SEARCHING_CAREGIVER','WAITING_CAREGIVER','PENDING_PAYMENT','CONFIRMED','IN_PROGRESS','COMPLETED','CANCELLED','NO_CAREGIVER_AVAILABLE','EXPIRED')` | 9 trạng thái đơn (`BookingStatus`) |
| `match_mode` | `VARCHAR(20)` | `NULL, CHECK IN ('QDRANT','FALLBACK','SIMPLE')` | Chế độ ghép đã sử dụng (`MatchMode`) |
| `match_candidates` | `JSONB` | `NULL` | Top 3 ứng viên kèm điểm 4 tiêu chí (chuyên môn 35%, khoảng cách 30%, rating 20%, kinh nghiệm 15%) để giải thích cho Admin |
| `invite_index` | `SMALLINT` | `NOT NULL, DEFAULT 0` | Chỉ số ứng viên đang được mời tuần tự (`0`, `1`, `2`) |
| `cancel_reason` | `TEXT` | `NULL` | Lý do hủy đơn |
| `checkin_at` / `checkout_at` | `TIMESTAMPTZ` | `NULL` | Thời điểm nhân viên check-in / check-out |
| `checkin_lat` / `checkin_lon` | `DOUBLE PRECISION` | `NULL` | Tọa độ check-in |
| `checkout_lat` / `checkout_lon` | `DOUBLE PRECISION` | `NULL` | Tọa độ check-out |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm tạo / cập nhật |

* **Index đề xuất**: `idx_bookings_customer_status (customer_id, status)`, `idx_bookings_caregiver_status (caregiver_id, status)`, `idx_bookings_status_created (status, created_at DESC)`.

#### Bảng `booking_status_history`
Nhật ký chuyển trạng thái của máy trạng thái Saga để truy vết và gỡ lỗi.

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PK` | Mã bản ghi lịch sử |
| `booking_id` | `UUID` | `NOT NULL, FK -> booking_db.bookings(id) ON DELETE CASCADE` | Đơn đặt lịch |
| `from_status` | `VARCHAR(30)` | `NULL` | Trạng thái trước (NULL khi mới tạo đơn) |
| `to_status` | `VARCHAR(30)` | `NOT NULL` | Trạng thái mới |
| `actor_id` | `UUID` | `NULL` | Người thực hiện (NULL nếu do hệ thống / timeout BullMQ) |
| `actor_role` | `VARCHAR(20)` | `NULL` | Vai trò người thực hiện (`CUSTOMER`, `CAREGIVER`, `ADMIN`, `SYSTEM`) |
| `note` | `TEXT` | `NULL` | Lý do chuyển trạng thái |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm ghi nhận |

* **Index đề xuất**: `idx_booking_history_booking_created (booking_id, created_at ASC)`.

---

### 4.8. Database `care_record_db` (`care-record-service`)

#### Bảng `care_records`
Hồ sơ chăm sóc và ghi chú trong ca làm việc (gộp từ `CARE_NOTES`, mỗi ghi chú là một dòng).

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| --- | --- | --- | --- |
| `id` | `UUID` | `PK` | Mã bản ghi chăm sóc |
| `booking_id` | `UUID` | `NOT NULL` | Tham chiếu logic tới `booking_db.bookings.id` |
| `caregiver_id` | `UUID` | `NOT NULL` | Nhân viên ghi nhận (`profile_db.caregivers.id`) |
| `note_type` | `VARCHAR(20)` | `NOT NULL, CHECK IN ('MEDICATION','MEAL','EXERCISE','OBSERVATION','INCIDENT')` | Phân loại ghi chú |
| `vital_signs` | `JSONB` | `NULL` | Chỉ số sinh tồn: `{"bloodPressure": "120/80", "heartRate": 75, "temperature": 36.6, "spo2": 98}` |
| `content` | `TEXT` | `NOT NULL` | Nội dung chi tiết quá trình chăm sóc |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Thời điểm ghi nhận |

* **Index đề xuất**: `idx_care_records_booking_created (booking_id, created_at ASC)`.

---

## 5. Thiết kế Dữ liệu Redis 7

| Service sở hữu | Mục đích | Quy ước Key (đề xuất) | TTL |
| --- | --- | --- | --- |
| `auth-service` | Lưu Refresh Token (thay bảng `REFRESH_TOKENS`) | `auth:refresh:{userId}:{jti}` | Theo `JWT_REFRESH_EXPIRES_IN` (mặc định 7 ngày) |
| `scheduling-service` | Khóa giữ ca khi mời nhân viên | `schedule:lock:{caregiverId}:{slotKey}` | `90s` (khi mời) → gia hạn `600s` (khi nhân viên nhận ca, chờ khách thanh toán) |
| `booking-process-service` | Hàng đợi timeout BullMQ (không mất khi restart) | `bull:booking-timeouts:*` | Mốc `60s` chờ phản hồi lời mời; mốc `600s` (10 phút) chờ thanh toán |
| `booking-process-service` | Hàng đợi đồng bộ chỉ mục Qdrant (BullMQ) | `bull:caregiver-indexing:*` | Định kỳ mỗi 1 phút (pull theo `updatedSince`) và rebuild mỗi đêm |
| `booking-process-service` | Cache thống kê báo cáo (thay `REPORT_SUMMARIES`) | `report:summary:{from}:{to}` | `60s – 300s` |

---

## 6. Thiết kế Qdrant Vector Database

* **Collection**: `caregivers`
* **Vector config**: `size = 1024`, `distance = Cosine` (khớp model tự host `bge-m3`).
* **Point ID**: chính là `caregiver_id` (UUID từ `profile_db.caregivers.id`).
* **Văn bản nhúng (Embedding input)**: ghép từ `major` + `department` + `experience_years` + `skills_description`.
* **Payload lưu trên Qdrant** (tuyệt đối **không** lưu PII như họ tên, SĐT, CCCD, số chứng chỉ):
  ```json
  {
    "major": "NURSE",
    "department": "Nội thần kinh - Phục hồi chức năng",
    "cert_codes": ["CERT_ELDERLY", "CERT_REHAB"],
    "location": { "lat": 10.776889, "lon": 106.700806 },
    "rating_avg": 4.8,
    "rating_count": 24,
    "experience_years": 5
  }
  ```
* **Payload Indexes bắt buộc**:
  * `cert_codes`: kiểu `keyword` (lọc cứng chứng chỉ còn hạn).
  * `location`: kiểu `geo` (lọc bán kính `geo_radius` tối đa 15 km).
* **Bảo mật truy vấn khách hàng**: Vector truy vấn tạo từ `(dịch vụ + triệu chứng + bệnh nền)` chỉ tồn tại tạm trên RAM trong lúc gọi Qdrant, **không** lưu vào Qdrant và **không** ghi log.

---

## 7. Vận hành Migration, Seed & Kiểm thử Cách ly

```bash
# 1. Khởi động lại PostgreSQL 16 với volume mới (tự chạy 01-init-databases-and-roles.sh để tạo 8 DB & 8 role)
docker compose -f infra/docker-compose.yml down -v
docker compose -f infra/docker-compose.yml up -d postgres

# 2. Kiểm tra phân quyền & cách ly 8 database/role trên PostgreSQL thật
npm run test:infra

# 3. Chạy migration cho 1 service hoặc toàn bộ 8 service
npm run migration:run -- auth-service
npm run migration:run:all

# 4. Chạy seed dữ liệu mẫu
npm run seed:run -- catalog-service
npm run seed:run:all
```
