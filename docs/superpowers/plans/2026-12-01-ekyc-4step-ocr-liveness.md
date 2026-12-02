# eKYC 4-Step Wizard (OCR + Active Liveness + Auto-Approve / Admin Fallback) Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the CAREGIVER eKYC flow into a 4-step wizard (1: Front CCCD, 2: Back CCCD, 3: 5-gesture Active Liveness camera scan, 4: OCR-extracted 6-field review & submit), backed by real QR/OCR extraction (`POST /ekyc/ocr`), hybrid auto-approval vs Admin fallback (`PENDING` -> Admin `/admin/ekyc` approval/rejection), and a green checkmark + "Đã eKYC" state once `VERIFIED`.

**Architecture:** `ekyc-service` (`:3009`, `ekyc_db`) adds `POST /ekyc/ocr` (QR decoding via `jsqr` + `sharp`, text OCR via `tesseract.js` with field parsers & fallback), extends `ekyc_verifications` with `address`, `issue_date`, `issue_place`, `liveness_challenges`, `ocr_snapshot`, and `review_reason`, and exposes Admin endpoints (`GET /ekyc/admin`, `PATCH /ekyc/admin/:id/decision`) guarded by `@Roles(Role.ADMIN)`. Auto-verification approves immediately (`VERIFIED`) when images, all 5 liveness gestures, scores, and field consistency pass; anomalies/discrepancies/incomplete OCR overrides route to `PENDING` for Admin decision. On the frontend, `EkycPage` implements the 4-step wizard with `@mediapipe/tasks-vision` FaceLandmarker (plus canvas motion fallback) and displays a clean green checkmark + "Đã eKYC" view when `VERIFIED`.

**Tech Stack:** NestJS 10, TypeORM, PostgreSQL 16, `sharp`, `jsqr`, `tesseract.js`, `@mediapipe/tasks-vision`, React 19, Vite, Tailwind CSS v4.

## Global Constraints

- Only `Role.CAREGIVER` can access `/ekyc/ocr`, `/ekyc/me`, `/ekyc/verify` (`403` for `CUSTOMER`/`ADMIN`), and only `Role.ADMIN` can access `/ekyc/admin*` (`403` for `CUSTOMER`/`CAREGIVER`).
- Do not break existing services or tests (`npm test` must remain 100% green).
- Because `ekyc_verifications` already ran migration `1700000009000` on `ekyc_db`, add a new incremental migration `1700000010000-ExtendEkycFields.ts` (never edit an already-applied migration).
- Keep `api-gateway` proxy timeout at `30000ms` for `ekyc-service` so OCR calls never falsely 503.

## Review Focus

- `POST /ekyc/verify` with all 5 challenges completed (`turn_right`, `turn_left`, `look_up`, `look_down`, `move_closer`), valid images, valid 6 CCCD fields, and no OCR mismatch -> auto-approved (`status === 'VERIFIED'`).
- `POST /ekyc/verify` with missing/incomplete challenges, borderline issue, or manual override against OCR-detected `idNumber`/`fullName` -> flagged as `PENDING` with `reviewReason` for Admin review instead of silently auto-approving.
- `POST /ekyc/verify` with invalid/duplicate/tiny images -> `REJECTED` with clear `failureReason`.
- `ADMIN` calling `PATCH /ekyc/admin/:id/decision` (`VERIFIED` or `REJECTED`) updates record; `CAREGIVER` calling `/ekyc/admin*` receives `403`.
- Frontend `/ekyc`: when `record.status === 'VERIFIED'`, renders only green checkmark icon + "Đã eKYC" (no form); when `PENDING`, renders pending-review banner; when `UNVERIFIED` or `REJECTED`, renders the 4-step wizard.

---

### Task 1: Install OCR & Face Landmarker Dependencies and Adjust Gateway Timeout

**Files:**
- Modify: `package.json` (root: `sharp`, `jsqr`, `tesseract.js`)
- Modify: `frontend/package.json` (`@mediapipe/tasks-vision`)
- Modify: `apps/api-gateway/src/proxy/proxy.service.ts:59-70`

- [ ] **Step 1: Install `sharp`, `jsqr`, `tesseract.js` in root and `@mediapipe/tasks-vision` in `frontend`**
- [ ] **Step 2: Copy `@mediapipe/tasks-vision/wasm` assets to `frontend/public/mediapipe/wasm` so WASM loads locally without CDN blocking**
- [ ] **Step 3: Set `timeout: matched.entry.service === SERVICE_NAMES.EKYC ? 30000 : 8000` in `apps/api-gateway/src/proxy/proxy.service.ts`**

---

### Task 2: Extend `ekyc-service` Schema, OCR Engine (`POST /ekyc/ocr`), Hybrid Auto-Approve / Admin Fallback, and Admin Review APIs

**Files:**
- Create: `apps/ekyc-service/src/database/migrations/1700000010000-ExtendEkycFields.ts`
- Create: `apps/ekyc-service/src/modules/ekyc/providers/cccd-ocr.service.ts`
- Modify: `apps/ekyc-service/src/modules/ekyc/entities/ekyc-verification.entity.ts`
- Modify: `apps/ekyc-service/src/modules/ekyc/dto/ekyc.dto.ts`
- Modify: `apps/ekyc-service/src/modules/ekyc/providers/ekyc-provider.interface.ts`
- Modify: `apps/ekyc-service/src/modules/ekyc/providers/local-ekyc.provider.ts`
- Modify: `apps/ekyc-service/src/modules/ekyc/ekyc.service.ts`
- Modify: `apps/ekyc-service/src/modules/ekyc/ekyc.controller.ts`
- Modify: `apps/ekyc-service/src/modules/ekyc/ekyc.module.ts`
- Modify: `apps/ekyc-service/test/app.e2e-spec.ts`

- [ ] **Step 1: Update `apps/ekyc-service/test/app.e2e-spec.ts` (TDD RED) with tests for:**
  - `POST /ekyc/ocr` (QR-embedded CCCD image returns extracted `idNumber`, `fullName`, `dateOfBirth`, `address`, `issueDate`, `issuePlace`; non-QR clean image returns structured result without crashing; `CUSTOMER` gets `403`)
  - `POST /ekyc/verify` with 6 fields + 5 liveness challenges -> auto `VERIFIED` when clean
  - `POST /ekyc/verify` with OCR mismatch / incomplete liveness challenges -> `PENDING` with `reviewReason`
  - `GET /ekyc/admin` and `PATCH /ekyc/admin/:id/decision` (`ADMIN` approves `PENDING` -> `VERIFIED`; `CAREGIVER` gets `403`)
- [ ] **Step 2: Run `npx jest apps/ekyc-service/test/app.e2e-spec.ts --runInBand` and verify RED failure**
- [ ] **Step 3: Create migration `1700000010000-ExtendEkycFields.ts`, update entity, DTOs, `CccdOcrService` (QR via `sharp`+`jsqr`, OCR via `tesseract.js` with parser & clean timeout), `LocalEkycProvider` (auto-approve vs `PENDING` admin fallback vs `REJECTED`), `EkycService`, `EkycController`, `EkycModule`**
- [ ] **Step 4: Run `npm run migration:run -- ekyc-service` and `npx jest apps/ekyc-service/test/app.e2e-spec.ts --runInBand` and verify GREEN**

---

### Task 3: Rebuild Frontend 4-Step eKYC Wizard + Verified Checkmark View + Admin eKYC Review Page

**Files:**
- Modify: `frontend/src/types.ts`
- Modify: `frontend/src/api/ekyc.api.ts`
- Create: `frontend/src/hooks/useFaceLiveness.ts`
- Modify: `frontend/src/pages/caregiver/EkycPage.tsx`
- Modify: `frontend/src/pages/AccountPage.tsx`
- Create: `frontend/src/pages/admin/AdminEkycPage.tsx`
- Modify: `frontend/src/layouts/AdminShell.tsx`
- Modify: `frontend/src/App.tsx`

- [ ] **Step 1: Update `types.ts` and `ekyc.api.ts` with `address`, `issueDate`, `issuePlace`, `livenessChallenges`, `reviewReason`, `ocr()` and admin endpoints (`listAdmin()`, `decideAdmin()`)**
- [ ] **Step 2: Create `useFaceLiveness.ts` using `@mediapipe/tasks-vision` FaceLandmarker (tracking yaw for quay phải / quay trái, pitch for nhìn lên / nhìn xuống, and face bounding width ratio for đưa mặt lại gần, with canvas motion fallback if WebGL/model unavailable)**
- [ ] **Step 3: Rebuild `EkycPage.tsx`:**
  - When `record.status === 'VERIFIED'`: render ONLY green checkmark icon + `"Đã eKYC"` (+ link back to `/account`)
  - When `record.status === 'PENDING'`: render pending-review status card explaining the automated check flagged it for Admin review (`reviewReason`)
  - Otherwise: 4-step progress bar + steps:
    - Step 1: Chụp / Upload CCCD mặt trước
    - Step 2: Chụp / Upload CCCD mặt sau
    - Step 3: Xác nhận khuôn mặt (Active Liveness: quay phải -> quay trái -> nhìn lên -> nhìn xuống -> đưa mặt lại gần, capturing final selfie)
    - Step 4: Gọi `ekycApi.ocr({ frontImage, backImage })` automatically when entering Step 4 -> show 6 editable fields (`fullName`, `idNumber`, `dateOfBirth`, `address`, `issueDate`, `issuePlace`) -> button **"Gửi để duyệt"**
- [ ] **Step 4: Add `AdminEkycPage.tsx` (`/admin/ekyc`) and nav link in `AdminShell.tsx` + `App.tsx` so Admin can review `PENDING` (and all) eKYC submissions with images, 6 fields, liveness gestures, `reviewReason`, and Duyệt / Từ chối buttons**
- [ ] **Step 5: Run `npm --prefix frontend run build` and `npm --prefix frontend run lint`**

---

### Task 4: Full Monorepo Verification & Live Service Restart

- [ ] **Step 1: Run `npm run build` and `npm test` (`jest --runInBand`) across the entire monorepo**
- [ ] **Step 2: Restart `npm run start:all` and `npm --prefix frontend run dev` and verify all 10 `/health` endpoints + frontend**
