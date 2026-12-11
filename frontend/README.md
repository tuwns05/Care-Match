# Health-Care Frontend

Giao diện web responsive (tối ưu cho cả Desktop & Mobile/PWA) của hệ thống **Điều phối & Chăm sóc Y tế Tại nhà**, xây dựng bằng **React 19 + TypeScript + Vite + Tailwind CSS v4 + Lucide Icons**.

---

## 1. Cài đặt & Cấu hình

```powershell
cd Care-Match/frontend

# Cài đặt dependencies
npm install

# Tạo file .env từ mẫu (trỏ về API Gateway cổng 3000)
Copy-Item .env.example .env
```

Nội dung `.env`:
```env
VITE_API_URL=http://localhost:3000/api/v1
```

---

## 2. Lệnh chạy

```powershell
# Chạy chế độ dev (http://localhost:5173)
npm run dev

# Build kiểm tra TypeScript + đóng gói production (thư mục dist/)
npm run build

# Xem trước bản build production
npm run preview

# Kiểm tra lint (oxlint)
npm run lint
```

> **Lưu ý**: Cần khởi động Backend trước (`docker compose -f infra/docker-compose.yml --profile full up -d` hoặc chạy `api-gateway` + `auth-service` + `catalog-service` + `profile-service`) và chạy `npm run migration:run:all` + `npm run seed:run:all` ở thư mục `Care-Match/`.

---

## 3. Các màn hình & Phân quyền

| Đường dẫn | Đối tượng | Chức năng |
| --- | --- | --- |
| `/` | Công khai | Dashboard giới thiệu thông tin (hero video, quy trình 3 bước, dịch vụ tiêu biểu, đội ngũ, footer — không chuyển trang khi chưa đăng nhập) |
| `/login`, `/register` | Công khai | Đăng nhập chung 3 vai trò (đăng nhập xong tự điều hướng đúng trang của role) & đăng ký Khách / Nhân viên |
| `/booking` | `CUSTOMER` | Chọn danh mục chăm sóc, hồ sơ, triệu chứng (quét cảnh báo 115), giờ & mã khuyến mãi |
| `/services/:id` | `CUSTOMER` | Chi tiết gói dịch vụ, đơn giá, chứng chỉ yêu cầu & chính sách hủy |
| `/caregivers` | `CUSTOMER` | Danh sách điều dưỡng / chăm sóc viên đã duyệt, lọc theo chuyên ngành |
| `/patients` | `CUSTOMER` | Quản lý hồ sơ chăm sóc (Bản thân & Người thân) + kiểm tra mã khuyến mãi |
| `/caregiver/profile` | `CAREGIVER` | Tạo/sửa hồ sơ hành nghề, chứng chỉ & theo dõi trạng thái duyệt |
| `/account` | Đã đăng nhập | Cập nhật thông tin cá nhân & đổi mật khẩu |
| `/admin/*` | `ADMIN` | Duyệt hồ sơ nhân viên (`/admin/caregivers`), CRUD dịch vụ & khuyến mãi (`/admin/services`), khóa/mở tài khoản (`/admin/users`) |

* **Tài khoản Admin mặc định (sau khi seed)**: `admin@carematch.vn` / `Admin@123`.

---

## 4. Cấu trúc thư mục chính

```text
frontend/
├── public/
│   ├── img/             # Logo & ảnh đã tối ưu WebP + video MP4 faststart
│   └── manifest.json    # Cấu hình PWA
└── src/
    ├── api/             # client.ts (fetch + tự refresh JWT), auth/catalog/profile API
    ├── components/      # BrandMark, SiteFooter, LazyVideo, StatusDot, CodeTag, ProtectedRoute
    ├── contexts/        # AuthContext (quản lý phiên đăng nhập)
    ├── layouts/         # AppShell (Desktop Topbar + Mobile Bottom Nav), AuthShell, AdminShell
    ├── pages/           # Trang công khai, auth, customer, caregiver, admin
    ├── App.tsx          # Định tuyến theo role
    ├── index.css        # Design tokens (màu, font IBM Plex Sans/Mono, animation)
    └── types.ts         # Kiểu dữ liệu & helper định dạng VNĐ
```
