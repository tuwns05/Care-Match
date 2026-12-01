# Caregiver eKYC Service Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a dedicated `ekyc-service` (`:3009`, isolated `ekyc_db` / `ekyc_role`) following the Care Platform SOA architecture, expose `/api/v1/ekyc/*` through `api-gateway`, and add a CAREGIVER-only "Xác minh danh tính / eKYC" button on `/account` opening `/ekyc`.

**Architecture:** `ekyc-service` is an isolated NestJS microservice registered in `@app/contracts`, `@app/database`, `api-gateway`, `nest-cli.json`, `scripts/run-all.js`, and Docker/Postgres init scripts. It uses an `EkycProvider` adapter interface (defaulting to `LocalEkycProvider` selected via `EKYC_PROVIDER`) so real third-party providers can be plugged in via `.env` without changing controller/service orchestration. On the frontend, only users with `role === 'CAREGIVER'` see the eKYC section/button on `AccountPage` and can access `/ekyc`.

**Tech Stack:** NestJS 10, TypeORM, PostgreSQL 16 (Database-per-Service), class-validator/class-transformer, Jest + Supertest, React 19, Vite, Tailwind CSS v4.

## Global Constraints

- Follow existing Care Platform SOA architecture and `README.md` conventions strictly; do not modify unrelated microservices (`auth`, `profile`, `catalog`, `scheduling`, `payment`, `notification`, `booking-process`, `care-record`) or unrelated frontend pages.
- eKYC access is strictly restricted to `Role.CAREGIVER` (`CUSTOMER` and `ADMIN` must receive `403` on `/ekyc/me` and `/ekyc/verify` and must not see the eKYC button on `/account`).
- Maintain Database-per-Service isolation (`ekyc_db`, `ekyc_role`) so `npm run test:infra` passes for all services.
- Keep `bodyLimit` support optional in `bootstrapApp` (`libs/common`) so existing services keep default Express limits while `api-gateway` and `ekyc-service` accept compressed image payloads (`10mb`).
- Follow TDD: write failing tests first, verify failure, implement minimal passing code, and verify full unit/infra/smoke/build/lint checks.

## Review Focus

- `CUSTOMER` or `ADMIN` attempting `GET /ekyc/me` or `POST /ekyc/verify` -> must return `403 FORBIDDEN` via `RolesGuard`.
- Submitting invalid/malformed image data URLs, non-12-digit CCCD `idNumber`, or mismatched/empty `fullName` -> must fail validation (`400`) or produce `REJECTED` verification status with clear `failureReason`.
- Unauthenticated request to `/api/v1/ekyc/me` or `/api/v1/ekyc/verify` -> must return `401 UNAUTHORIZED` at `api-gateway` and `ekyc-service`.
- Existing Postgres container with pre-initialized `postgres_data` volume -> `ekyc_db` and `ekyc_role` must be provisioned in both `infra/postgres/init/01-init-databases-and-roles.sh` and the live container, and migration must run cleanly.
- JSON payload containing 3 compressed base64 images (~300KB–2MB) -> must not fail with `413 Payload Too Large` through `api-gateway` or `ekyc-service`.

---

### Task 1: Register `ekyc-service` in Shared Contracts, Database Map, Bootstrap, and Infra Config

**Files:**
- Modify: `libs/contracts/src/constants.ts:6-59`
- Modify: `libs/contracts/src/enums.ts:1-44`
- Modify: `libs/database/src/typeorm.config.ts:17-82`
- Modify: `libs/common/src/bootstrap/bootstrap.ts:1-41`
- Modify: `nest-cli.json:11-93`
- Modify: `scripts/run-all.js:4-15`
- Modify: `infra/postgres/init/01-init-databases-and-roles.sh:55-58`
- Modify: `infra/docker-compose.yml:295-325`
- Modify: `.env.example:1-88` and `.env`
- Test: `libs/common/src/common.spec.ts`

**Interfaces:**
- Produces: `SERVICE_NAMES.EKYC = 'ekyc-service'`, `SERVICE_PORTS['ekyc-service'] = 3009`, `SERVICE_SCHEMAS['ekyc-service'] = 'ekyc_db'`, `EkycStatus` enum (`PENDING`, `VERIFIED`, `REJECTED`), `SERVICE_DB_MAP['ekyc-service']`, `BootstrapAppOptions.bodyLimit?: string`.

- [ ] **Step 1: Write failing unit tests in `libs/common/src/common.spec.ts` asserting `SERVICE_NAMES.EKYC`, `SERVICE_PORTS['ekyc-service'] === 3009`, `SERVICE_SCHEMAS['ekyc-service'] === 'ekyc_db'`, and `EkycStatus` values**
- [ ] **Step 2: Run `npm run test:unit` and verify it fails because `SERVICE_NAMES.EKYC` and `EkycStatus` do not exist yet**
- [ ] **Step 3: Update `libs/contracts`, `libs/database`, `libs/common/src/bootstrap/bootstrap.ts` (`bodyLimit` via `express.json`/`urlencoded`), `nest-cli.json`, `scripts/run-all.js`, `infra/postgres/init/01-init-databases-and-roles.sh`, `infra/docker-compose.yml`, `.env.example`, and `.env` (`EKYC_SERVICE_PORT=3009`, `EKYC_DB_*`, `EKYC_SERVICE_URL=http://127.0.0.1:3009`, `EKYC_PROVIDER=local`)**
- [ ] **Step 4: Provision `ekyc_db` and `ekyc_role` on the running `care_platform_postgres` container and run `npm run test:unit` and `npm run test:infra` to verify they pass**

---

### Task 2: Wire `/ekyc` Route in `api-gateway`

**Files:**
- Modify: `apps/api-gateway/src/config/gateway.config.ts:56-60`
- Modify: `apps/api-gateway/src/proxy/route-table.ts:95-101`
- Modify: `apps/api-gateway/src/main.ts:1-12`
- Test: `apps/api-gateway/test/app.e2e-spec.ts`

**Interfaces:**
- Consumes: `SERVICE_NAMES.EKYC`, `BootstrapAppOptions.bodyLimit`
- Produces: Gateway routing `/api/v1/ekyc/*` -> `EKYC_SERVICE_URL` (`http://127.0.0.1:3009`), requiring valid JWT (`401` without token).

- [ ] **Step 1: Read `apps/api-gateway/test/app.e2e-spec.ts` and add a failing test verifying `resolveDownstreamRoute('/ekyc/me')` resolves to `ekyc-service` (`3009`) and unauthenticated `GET /api/v1/ekyc/me` returns `401`**
- [ ] **Step 2: Run `npx jest apps/api-gateway/test/app.e2e-spec.ts` and verify failure**
- [ ] **Step 3: Add `EKYC_SERVICE_URL` to `GatewayEnvVariables`, `/ekyc` entry to `GATEWAY_ROUTE_TABLE`, and `bodyLimit: '10mb'` in `apps/api-gateway/src/main.ts`**
- [ ] **Step 4: Re-run `npx jest apps/api-gateway/test/app.e2e-spec.ts` and verify PASS**

---

### Task 3: Build `apps/ekyc-service` (Entity, Migration, Provider Adapter, Service, Controller, Smoke Tests)

**Files:**
- Create: `apps/ekyc-service/tsconfig.app.json`
- Create: `apps/ekyc-service/Dockerfile`
- Create: `apps/ekyc-service/.env.example`
- Create: `apps/ekyc-service/src/main.ts`
- Create: `apps/ekyc-service/src/app.module.ts`
- Create: `apps/ekyc-service/src/config/ekyc.config.ts`
- Create: `apps/ekyc-service/src/database/migrations/1700000009000-CreateEkycTables.ts`
- Create: `apps/ekyc-service/src/database/seeds/.gitkeep`
- Create: `apps/ekyc-service/src/modules/ekyc/entities/ekyc-verification.entity.ts`
- Create: `apps/ekyc-service/src/modules/ekyc/dto/ekyc.dto.ts`
- Create: `apps/ekyc-service/src/modules/ekyc/providers/ekyc-provider.interface.ts`
- Create: `apps/ekyc-service/src/modules/ekyc/providers/local-ekyc.provider.ts`
- Create: `apps/ekyc-service/src/modules/ekyc/ekyc.service.ts`
- Create: `apps/ekyc-service/src/modules/ekyc/ekyc.controller.ts`
- Create: `apps/ekyc-service/src/modules/ekyc/ekyc.module.ts`
- Create: `apps/ekyc-service/test/app.e2e-spec.ts`

**Interfaces:**
- Consumes: `@app/common` (`bootstrapApp`, `JwtAuthGuard`, `RolesGuard`, `HealthModule`, `CurrentUser`, `Roles`, `AllExceptionsFilter`), `@app/contracts` (`SERVICE_NAMES.EKYC`, `SERVICE_PORTS`, `Role`, `EkycStatus`), `@app/database` (`BaseEntity`, `buildTypeOrmModuleOptions`)
- Produces:
  - `GET /health`
  - `GET /ekyc/me` (`@Roles(Role.CAREGIVER)`) -> `EkycVerificationResponseDto | { status: 'UNVERIFIED', ... }`
  - `POST /ekyc/verify` (`@Roles(Role.CAREGIVER)`) with `{ idNumber, fullName, dateOfBirth, frontImage, backImage, selfieImage }` -> `{ id, userId, idNumber, fullName, dateOfBirth, provider, livenessScore, faceMatchScore, status, failureReason, verifiedAt, updatedAt }`

- [ ] **Step 1: Write `apps/ekyc-service/test/app.e2e-spec.ts` covering:**
  - `GET /health` returns `200` with `service: 'ekyc-service'` and `postgres.status === 'up'`
  - `GET /ekyc/me` returns `403` for `Role.CUSTOMER`
  - `GET /ekyc/me` returns `200` with `{ status: 'UNVERIFIED' }` initially for `Role.CAREGIVER`
  - `POST /ekyc/verify` returns `400` for invalid CCCD `idNumber` or non-image data
  - `POST /ekyc/verify` returns `201` with `status: 'VERIFIED'` for valid `Role.CAREGIVER` submission and persists so subsequent `GET /ekyc/me` returns `status: 'VERIFIED'`
  - `POST /ekyc/verify` rejects (`REJECTED`) when image payload is malformed/too small or `LocalEkycProvider` detects invalid input
- [ ] **Step 2: Create minimal scaffolding (`tsconfig.app.json`, `ekyc.config.ts`, migration, entity) and run `npx jest apps/ekyc-service/test/app.e2e-spec.ts` to verify RED failure**
- [ ] **Step 3: Run migration `npm run migration:run -- ekyc-service` and implement `EkycProvider`, `LocalEkycProvider`, `EkycService`, `EkycController`, `EkycModule`, `AppModule`, `main.ts` (`bodyLimit: '10mb'`)**
- [ ] **Step 4: Run `npx jest apps/ekyc-service/test/app.e2e-spec.ts` and verify all tests PASS**

---

### Task 4: Frontend CAREGIVER-Only eKYC Button on `AccountPage` & `/ekyc` Page

**Files:**
- Create: `frontend/src/api/ekyc.api.ts`
- Create: `frontend/src/pages/caregiver/EkycPage.tsx`
- Modify: `frontend/src/types.ts` (add `EkycStatus`, `EkycVerification`)
- Modify: `frontend/src/components/StatusDot.tsx` (add `UNVERIFIED` / `VERIFIED` labels)
- Modify: `frontend/src/pages/AccountPage.tsx` (show CAREGIVER-only eKYC card with status + "Xác minh danh tính / eKYC" button linking to `/ekyc`)
- Modify: `frontend/src/App.tsx` (register `<Route path="/ekyc" element={<ProtectedRoute roles={['CAREGIVER']}><EkycPage /></ProtectedRoute>} />`)

**Interfaces:**
- Consumes: `GET /api/v1/ekyc/me`, `POST /api/v1/ekyc/verify`
- Produces: `ekycApi.getMe()`, `ekycApi.verify(payload)`, `/ekyc` route accessible only to `CAREGIVER`, and CAREGIVER-only eKYC trigger on `/account`.

- [ ] **Step 1: Add `EkycStatus` and `EkycVerification` types to `frontend/src/types.ts`, `UNVERIFIED`/`VERIFIED` to `StatusDot.tsx`, and create `frontend/src/api/ekyc.api.ts`**
- [ ] **Step 2: Implement `frontend/src/pages/caregiver/EkycPage.tsx` supporting CCCD info (`idNumber`, `fullName`, `dateOfBirth`), webcam capture + file upload with client-side image compression for front CCCD, back CCCD, and selfie, submission to `ekycApi.verify`, and live verification result display**
- [ ] **Step 3: Update `frontend/src/pages/AccountPage.tsx` (only rendered when `user.role === 'CAREGIVER'`) to fetch `ekycApi.getMe()`, display status, and render button "Xác minh danh tính / eKYC" navigating to `/ekyc`, and wire `/ekyc` in `frontend/src/App.tsx`**
- [ ] **Step 4: Run `npm --prefix frontend run build` and `npm --prefix frontend run lint` to verify zero TypeScript/lint errors**

---

### Task 5: Full Verification & Live Service Restart

**Files:** None (verification and restarting live dev servers)

- [ ] **Step 1: Run `npm run build` and `npm run lint` across the entire NestJS monorepo**
- [ ] **Step 2: Run `npm run test:unit`, `npm run test:infra`, and `npm run test:smoke` to verify all backend tests pass**
- [ ] **Step 3: Restart the running `npm run start:all` daemon so `api-gateway` and the new `ekyc-service` (`:3009`) are live, and verify `http://127.0.0.1:3009/health` and `http://127.0.0.1:3000/api/v1/ekyc/me` (via gateway)**
- [ ] **Step 4: Verify `frontend` Vite build/dev serves `/account` and `/ekyc` cleanly without errors**
