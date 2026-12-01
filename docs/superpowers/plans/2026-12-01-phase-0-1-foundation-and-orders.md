# Phase 0–1: Foundation & Orders — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local-server web app where the owner records customers, models and orders, and shop-floor staff move each machine through stages from their phones over HTTPS — with logins, roles, audit log and verified nightly backups.

**Architecture:** One Next.js (App Router, TypeScript) app. Domain logic lives in plain server-side service modules under `src/server/<area>/` (tested directly against a real PostgreSQL test database); pages and API routes are thin wrappers that call services through a role guard. Docker Compose runs `app`, `db`, `caddy` and `backup`; the same images move to the cloud later.

**Tech Stack:** Next.js + TypeScript, PostgreSQL, Prisma (schema + migrations), Zod (input validation), bcryptjs (password/PIN hashing), next-intl (UI strings), Tailwind CSS, `qrcode` (label generation), `@zxing/browser` (camera scanning), Vitest (unit/integration), Playwright (e2e), Docker Compose, Caddy (with Cloudflare DNS module), rclone (off-site backup).

**Spec:** `docs/superpowers/specs/2026-12-01-machine-order-material-tracking-design.md`

## Global Constraints

- Node.js current LTS; install each library at its latest stable version at setup time and commit the lockfile. Do not pin versions from memory.
- Roles enum exactly: `ADMIN`, `STORE`, `SHOP_FLOOR` (`OFFICE` reserved, not implemented).
- Permissions enforced on the server. `orders.orderValue` and `orders.advanceReceived` are **never** serialized to `STORE` or `SHOP_FLOOR` sessions (spec §3).
- Every create/update/delete goes through `audit()` (spec §3, §4).
- Default stages, in this order (spec §5.1): `Order confirmed`, `Design`, `Material procurement`, `Fabrication`, `Assembly`, `Testing/QC`, `Ready for dispatch`, `Dispatched`, `Delivered`, `Installation`, `Warranty`.
- Business dates (`orderDate`, `promisedDeliveryDate`, `targetDispatchDate`) are calendar dates (`@db.Date`), interpreted in the factory time zone from env `FACTORY_TZ` (required, IANA name; the app refuses to start if it is missing).
- Display date format `dd-MMM-yy`; single currency from setting `currency` (spec §12).
- All UI strings in `src/i18n/messages/en.json`; no hard-coded user-facing text in components (spec §11 Q2 default).
- `machines.bomVersionId` exists but is nullable in this phase (BOMs arrive in Phase 3).
- HTTPS required on the LAN (camera access needs a secure context) (spec §8.2).
- Backups: nightly; keep 30 daily + 12 monthly; copies to local drive and off-site; restore tested (spec §8.3).

## Review Focus

1. **Double-tap / two phones moving the same machine at once** → exactly one stage event; the second request gets "This machine was already moved" (409). → Task 8 test `rejects stale move`.
2. **Store/shop-floor sessions reading order money via any route** (order detail, list, search, machine detail) → fields absent from JSON. → Task 4 test + Task 11 e2e `shop floor never sees order value`.
3. **Two orders created at the same moment** → no duplicate order numbers or serials. → Task 5 test `parallel allocation is unique`.
4. **PIN guessing on a lost phone** → 5 failed logins for a username locks it for 15 minutes. → Task 3 test `locks after 5 failures`.
5. **12 MB phone-camera photo on weak Wi-Fi** → resized client-side to max 2000 px long edge; server rejects > 10 MB with a clear message, never crashes. → Task 10 tests.

---

## File Structure

```
machine-tracker/
├─ Dockerfile, docker-compose.yml, docker-compose.prod.yml, Caddyfile, .env.example
├─ prisma/schema.prisma, prisma/seed.ts
├─ src/
│  ├─ server/                     # domain logic, no React
│  │  ├─ db.ts                    # Prisma client singleton
│  │  ├─ auth/  password.ts  session.ts  guard.ts  lockout.ts
│  │  ├─ audit/audit.ts
│  │  ├─ permissions/redact.ts
│  │  ├─ numbering/numbering.ts
│  │  ├─ customers/customers.service.ts
│  │  ├─ models/models.service.ts
│  │  ├─ orders/orders.service.ts
│  │  ├─ machines/stages.service.ts  machines/late.ts
│  │  ├─ dashboard/dashboard.service.ts
│  │  ├─ attachments/attachments.service.ts
│  │  └─ labels/qr.ts
│  ├─ app/
│  │  ├─ login/  api/health/  api/attachments/  m/[serial]/
│  │  ├─ (office)/ dashboard/ orders/ customers/ models/ settings/
│  │  └─ (floor)/ floor/ floor/scan/ floor/machines/[id]/
│  ├─ components/  (office + floor UI pieces)
│  └─ i18n/ config.ts  messages/en.json
├─ ops/backup/ backup.sh  restore.sh  retention.ts
├─ docs/runbooks/ local-server-setup.md  remote-access.md  backup-restore.md
└─ tests/ helpers/db.ts  server/**  e2e/**
```

---

### Task 1: Project skeleton, Docker Compose, test database

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `Dockerfile`, `docker-compose.yml`, `.env.example`, `vitest.config.ts`, `src/server/db.ts`, `src/app/api/health/route.ts`, `tests/helpers/db.ts`
- Test: `tests/server/health.test.ts`

**Interfaces:**
- Produces: `prisma` (PrismaClient singleton) from `src/server/db.ts`; `resetDb(): Promise<void>` (truncates all tables except `_prisma_migrations`, restarts identities) from `tests/helpers/db.ts`; `GET /api/health → { status: "ok", db: "ok" | "down" }`.

- [ ] **Step 1:** `git init`; scaffold Next.js (TypeScript, App Router, Tailwind, `src/` dir). Add Prisma, Vitest. Compose services: `db` (postgres, volume `pgdata`), `db-test` (postgres on port 5433, tmpfs), `app`. `.env.example` lists `DATABASE_URL`, `TEST_DATABASE_URL`, `SESSION_SECRET`, `FACTORY_TZ`, `ATTACHMENTS_DIR`, `APP_BASE_URL`.
- [ ] **Step 2: Write failing test** `health.test.ts`: `GET` handler returns 200 and `{ status: "ok", db: "ok" }` when DB reachable.
- [ ] **Step 3:** Run `npx vitest run tests/server/health.test.ts` → FAIL (route missing).
- [ ] **Step 4:** Implement `src/app/api/health/route.ts` (`SELECT 1` via prisma; `db: "down"` + status 503 on error). Make app fail at boot if `FACTORY_TZ` or `SESSION_SECRET` is missing.
- [ ] **Step 5:** Run test → PASS. Run `docker compose up -d db app` then `curl localhost:3000/api/health` → `{"status":"ok","db":"ok"}`.
- [ ] **Step 6:** Commit `chore: project skeleton with docker compose and health check`.

---

### Task 2: Database schema and seed (Phase 0–1 tables)

**Files:**
- Create: `prisma/schema.prisma`, `prisma/seed.ts`
- Test: `tests/server/seed.test.ts`

**Interfaces:**
- Produces Prisma models (camelCase fields, snake_case tables via `@@map`):
  - `User { id, name, username @unique, passwordHash, role Role, active Boolean @default(true), failedLogins Int @default(0), lockedUntil DateTime? }`
  - `Session { id String @id, userId, expiresAt }`
  - `AuditLog { id, userId?, action String, entity String, entityId String, before Json?, after Json?, at DateTime @default(now()) }`
  - `Customer { id, name, company?, phone?, email?, address?, taxId?, notes?, archived Boolean @default(false) }`
  - `MachineModel { id, code @unique, name, description?, standardBuildDays Int, active Boolean @default(true) }`
  - `Order { id, orderNo @unique, customerId, orderDate @db.Date, promisedDeliveryDate @db.Date, orderValue Decimal(14,2), advanceReceived Decimal(14,2) @default(0), status OrderStatus, notes? }` — `OrderStatus = OPEN | COMPLETED | CANCELLED`
  - `Machine { id, serialNo @unique, orderId, modelId, bomVersionId String?, currentStageId, targetDispatchDate @db.Date, dispatchedAt DateTime?, deliveredAt DateTime? }`
  - `Stage { id, name @unique, sequence Int @unique, active Boolean @default(true), kind StageKind @default(NORMAL) }` — `StageKind = NORMAL | DISPATCHED | DELIVERED`
  - `StageEvent { id, machineId, fromStageId?, toStageId, userId, at DateTime @default(now()), note? }`
  - `Attachment { id, ownerType AttachmentOwner, ownerId, filePath, originalName, mimeType, sizeBytes Int, uploadedBy, at }` — `AttachmentOwner = ORDER | MACHINE | PO | BOM_VERSION`
  - `Counter { key String @id, year Int, value Int }`
  - `Setting { key String @id, value String }`
- Seed: 11 default stages (Global Constraints order; `Dispatched` kind `DISPATCHED`, `Delivered` kind `DELIVERED`); settings `currency`, `companyName`; one `ADMIN` user from env `SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD`. Seed is idempotent.

- [ ] **Step 1: Failing test** `seed.test.ts`: after `resetDb()` + `runSeed()` twice → `stage.count() === 11`; names by `sequence` equal the Global Constraints list; exactly one stage of kind `DISPATCHED` and one `DELIVERED`; exactly one ADMIN user.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Write schema, `npx prisma migrate dev --name init`, implement `export async function runSeed(): Promise<void>` in `prisma/seed.ts` (upserts).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: initial schema and idempotent seed`.

---

### Task 3: Authentication, sessions, lockout

**Files:**
- Create: `src/server/auth/password.ts`, `session.ts`, `lockout.ts`, `guard.ts`, `src/app/login/page.tsx`, `src/app/login/actions.ts`, `src/middleware.ts`
- Test: `tests/server/auth.test.ts`

**Interfaces:**
- Produces:
  - `hashSecret(plain: string): Promise<string>`, `verifySecret(plain: string, hash: string): Promise<boolean>`
  - `login(username: string, secret: string): Promise<{ ok: true; sessionId: string } | { ok: false; reason: "invalid" | "locked" | "inactive" }>`
  - `getSessionUser(sessionId: string | undefined): Promise<SessionUser | null>` where `type SessionUser = { id: string; name: string; role: Role }`
  - `logout(sessionId: string): Promise<void>`
  - `requireRole(user: SessionUser | null, ...roles: Role[]): SessionUser` — throws `AuthError(401)` if null, `AuthError(403)` if role not allowed.
  - `currentUser(): Promise<SessionUser | null>` (reads httpOnly, Secure, SameSite=Lax cookie `mt_session`)
- Values: session lifetime 12 h for `ADMIN`, 30 days for `STORE`/`SHOP_FLOOR` (phones stay logged in); lockout after **5** consecutive failures for **15 min**; minimum secret length 4 digits for floor roles, 10 chars for `ADMIN`.

- [ ] **Step 1: Failing tests:** `logs in with correct secret`; `rejects wrong secret with reason "invalid"`; `locks after 5 failures` (6th attempt with the *correct* secret → `"locked"`; after advancing time 15 min → ok); `inactive user cannot log in`; `expired session returns null`; `requireRole throws 403 for SHOP_FLOOR on ADMIN-only`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Middleware redirects unauthenticated requests to `/login`; after login `ADMIN` → `/dashboard`, others → `/floor`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: login, sessions, role guard, lockout`.

---

### Task 4: Audit log and role-based redaction

**Files:**
- Create: `src/server/audit/audit.ts`, `src/server/permissions/redact.ts`
- Test: `tests/server/audit.test.ts`, `tests/server/redact.test.ts`

**Interfaces:**
- Produces:
  - `audit(tx: Prisma.TransactionClient, entry: { userId: string; action: "create" | "update" | "delete" | "move_stage" | "login"; entity: string; entityId: string; before?: unknown; after?: unknown }): Promise<void>` — always called inside the same transaction as the change.
  - `redactOrder<T extends { orderValue?: unknown; advanceReceived?: unknown }>(order: T, role: Role): T | Omit<T, "orderValue" | "advanceReceived">`
  - `redactMachine<T extends { order?: { orderValue?: unknown; advanceReceived?: unknown } }>(machine: T, role: Role): T` — applies `redactOrder` to `machine.order`
  - `COMMERCIAL_FIELDS = ["orderValue", "advanceReceived"] as const`

- [ ] **Step 1: Failing tests:** `audit row written in same transaction` (transaction rolled back → no audit row); `redactOrder removes commercial fields for STORE and SHOP_FLOOR` (`"orderValue" in result === false`); `ADMIN keeps them`; `redacts nested order inside machine object` (`redactMachine(machine, role)` with `machine.order`).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: transactional audit log and commercial-field redaction`.

---

### Task 5: Number allocation (orders and serials)

**Files:**
- Create: `src/server/numbering/numbering.ts`
- Test: `tests/server/numbering.test.ts`

**Interfaces:**
- Produces: `nextOrderNo(tx, date: Date): Promise<string>` → `ORD-2026-0001` (resets yearly); `nextSerialNo(tx, modelCode: string): Promise<string>` → `M200-0001` (model code with non-alphanumerics removed, 4-digit sequence per model, never resets).
- Implementation note: `UPDATE "counter" ... RETURNING value` inside the caller's transaction (row lock) — upsert the counter row first.

- [ ] **Step 1: Failing tests:** `first order of year is ORD-2026-0001`; `new year restarts at 0001`; `serial strips dash: model "M-200" → "M200-0001"`; `parallel allocation is unique` (50 concurrent `nextOrderNo` in separate transactions → 50 distinct values, max = `ORD-2026-0050`).
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: transactional order and serial numbering`.

---

### Task 6: Customers and machine models (services + office pages)

**Files:**
- Create: `src/server/customers/customers.service.ts`, `src/server/models/models.service.ts`, `src/app/(office)/customers/**`, `src/app/(office)/models/**`
- Test: `tests/server/customers.test.ts`, `tests/server/models.test.ts`

**Interfaces:**
- Produces:
  - `createCustomer(user: SessionUser, input: CustomerInput): Promise<Customer>`; `updateCustomer(user, id, input)`; `listCustomers(user, { search?: string; includeArchived?: boolean })`; `archiveCustomer(user, id)`
  - `createModel(user, { code, name, description?, standardBuildDays })`; `updateModel(user, id, input)`; `listModels(user, { activeOnly?: boolean })`
  - `CustomerInput` / `ModelInput` are Zod schemas exported from the same files.
- Rules: all write functions `requireRole(user, "ADMIN")`. Customers with orders cannot be deleted — only archived. `standardBuildDays` integer 1–365. Model `code` unique, case-insensitive.

- [ ] **Step 1: Failing tests:** create/list/search by name or company (case-insensitive); `SHOP_FLOOR cannot create customer (403)`; `archived customers hidden by default`; `duplicate model code "m-200" vs "M-200" rejected`; `standardBuildDays 0 rejected`; each write produces one audit row.
- [ ] **Step 2:** FAIL. **Step 3:** Implement services, then office list/form pages using them. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: customers and machine models`.

---

### Task 7: Orders with machines

**Files:**
- Create: `src/server/orders/orders.service.ts`, `src/app/(office)/orders/**`
- Test: `tests/server/orders.test.ts`

**Interfaces:**
- Consumes: `nextOrderNo`, `nextSerialNo` (Task 5), `audit`, `redactOrder` (Task 4).
- Produces:
  - `createOrder(user, input: { customerId: string; orderDate: string /* yyyy-mm-dd */; promisedDeliveryDate: string; orderValue: string; advanceReceived?: string; notes?: string; lines: { modelId: string; qty: number }[] }): Promise<OrderWithMachines>`
  - `getOrder(user, id): Promise<OrderWithMachines>` (redacted for non-admins)
  - `listOrders(user, { status?: OrderStatus; search?: string }): Promise<OrderSummary[]>` (redacted)
  - `updateMachineTargetDate(user, machineId, date: string)`
- Rules: ADMIN only for create/update. Each line creates `qty` machines (1–50 per line), each with `currentStageId` = stage at sequence 1, `targetDispatchDate` = `promisedDeliveryDate`, an initial `StageEvent` (`fromStageId` null). `promisedDeliveryDate` ≥ `orderDate`. Whole create is one transaction. Order status becomes `COMPLETED` automatically when all its machines reach a `DELIVERED`-kind stage (done in Task 8).

- [ ] **Step 1: Failing tests:** `order with lines [{M-200,2},{M-350,1}] creates 3 machines with serials M200-0001, M200-0002, M350-0001`; `each machine has initial stage "Order confirmed" and one stage event`; `promised date before order date rejected`; `qty 0 rejected`; `failure mid-create leaves no order, machines or counters advanced` (force error on second line); `listOrders as STORE has no orderValue`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement service + office pages (list with filters, create form with model lines, detail showing machines and stage). **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: orders create machines with serials`.

---

### Task 8: Stage transitions and lateness

**Files:**
- Create: `src/server/machines/stages.service.ts`, `src/server/machines/late.ts`, `src/app/(office)/settings/stages/**`
- Test: `tests/server/stages.test.ts`, `tests/server/late.test.ts`

**Interfaces:**
- Produces:
  - `moveStage(user, input: { machineId: string; expectedFromStageId: string; toStageId: string; note?: string }): Promise<Machine>`
  - `isLate(m: { targetDispatchDate: Date; dispatchedAt: Date | null }, today: Date): boolean`
  - `listStages()`, `updateStages(user, stages: { id?: string; name: string; sequence: number; active: boolean }[])` (ADMIN)
- Rules:
  - Allowed roles: `ADMIN`, `SHOP_FLOOR` (store cannot move stages).
  - If machine's current stage ≠ `expectedFromStageId` → `ConflictError(409, "already_moved")`, no event written.
  - Forward to the **next active** stage: allowed, note optional. Any other move (skip ahead or go back): `ADMIN` only and `note` required.
  - Entering `DISPATCHED`-kind stage sets `dispatchedAt` (once); `DELIVERED`-kind sets `deliveredAt`; moving back before Dispatched clears `dispatchedAt` (ADMIN correction).
  - After a machine is delivered, if all machines of its order are delivered → order `COMPLETED`.
  - `isLate`: `today > targetDispatchDate && dispatchedAt === null` (dates compared in `FACTORY_TZ`).
  - Stage kinds `DISPATCHED`/`DELIVERED` cannot be deactivated or deleted.

- [ ] **Step 1: Failing tests:** `shop floor moves to next stage`; `rejects stale move` (two moves with same `expectedFromStageId` → second throws 409, exactly one new event); `shop floor cannot skip a stage (403)`; `admin back-move without note rejected`; `dispatch sets dispatchedAt`; `last machine delivered completes order`; `isLate false on target date, true day after, false once dispatched`; `inactive stage is skipped by "next"`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement (row lock on machine with `SELECT ... FOR UPDATE`). **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: stage transitions with conflict detection and lateness`.

---

### Task 9: Dashboard

**Files:**
- Create: `src/server/dashboard/dashboard.service.ts`, `src/app/(office)/dashboard/page.tsx`
- Test: `tests/server/dashboard.test.ts`

**Interfaces:**
- Produces: `getDashboard(user, today: Date): Promise<{ perStage: { stageId: string; name: string; count: number }[]; late: { machineId: string; serialNo: string; customerName: string; targetDispatchDate: string; daysLate: number; stageName: string }[]; dueThisWeek: number; openOrders: number }>` — ADMIN only. `perStage` excludes `DELIVERED`-kind and later stages; `late` sorted by `daysLate` desc.

- [ ] **Step 1: Failing test** with fixture: 3 machines in Assembly (one late by 4 days), 1 delivered → `perStage` Assembly = 3, delivered not counted, `late[0].daysLate === 4`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement + page (stage pipeline bar, late table, two KPI tiles). **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: owner dashboard`.

---

### Task 10: Attachments and photos

**Files:**
- Create: `src/server/attachments/attachments.service.ts`, `src/app/api/attachments/route.ts`, `src/app/api/attachments/[id]/route.ts`, `src/components/PhotoUpload.tsx`
- Test: `tests/server/attachments.test.ts`

**Interfaces:**
- Produces: `saveAttachment(user, { ownerType: AttachmentOwner; ownerId: string; file: { name: string; type: string; bytes: Buffer } }): Promise<Attachment>`; `readAttachment(user, id): Promise<{ meta: Attachment; stream: ReadableStream }>`; `listAttachments(user, ownerType, ownerId)`.
- Rules: allowed MIME `image/jpeg`, `image/png`, `image/webp`, `application/pdf`; max **10 MB** → `ValidationError("file_too_large")`; stored at `${ATTACHMENTS_DIR}/<yyyy>/<mm>/<uuid>.<ext>` (never the original name on disk). `SHOP_FLOOR` may attach only to `MACHINE`; `ADMIN` to any. `PhotoUpload` resizes on the client to max 2000 px long edge, JPEG quality 0.8, before upload.

- [ ] **Step 1: Failing tests:** `saves jpeg and lists it`; `rejects 11 MB file with file_too_large`; `rejects .exe disguised as image/jpeg` (magic-byte check); `shop floor cannot attach to ORDER (403)`; `path traversal in name "../../x.jpg" has no effect on stored path`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: attachments with size/type checks and client resize`.

---

### Task 11: Phone screens, QR labels and scanning, i18n

**Files:**
- Create: `src/i18n/config.ts`, `src/i18n/messages/en.json`, `src/server/labels/qr.ts`, `src/app/m/[serial]/route.ts`, `src/app/(office)/orders/[id]/labels/page.tsx`, `src/app/(floor)/floor/page.tsx`, `src/app/(floor)/floor/scan/page.tsx`, `src/app/(floor)/floor/machines/[id]/page.tsx`
- Test: `tests/server/qr.test.ts`, `tests/e2e/floor.spec.ts`

**Interfaces:**
- Consumes: `moveStage` (Task 8), `saveAttachment` (Task 10), `redactMachine` (Task 4).
- Produces: `machineQrPayload(serialNo: string): string` → `${APP_BASE_URL}/m/${serialNo}`; `GET /m/:serial` → 302 to `/floor/machines/:id` (floor roles) or `/orders/:orderId` (ADMIN), 404 page if unknown.
- Floor home ("Machines on floor"): machines whose current stage is between `Fabrication` and `Ready for dispatch` inclusive (by sequence), big tap targets (min 48 px), Scan button. *(Spec says "My machines"; there is no assignment field in the spec, so v1 shows all machines on the floor — label text from i18n.)*
- Machine page: serial, model, stage timeline, **one primary button "Move to <next stage>"** (sends `expectedFromStageId`), Add photo, note field. On 409, show "This machine was already moved — refreshed" and reload.
- Labels page: A4 sheet, 2×4 labels: QR + serial + model + customer name.

- [ ] **Step 1: Failing tests:** `machineQrPayload("M200-0001")` equals `https://app.example.test/m/M200-0001` with `APP_BASE_URL=https://app.example.test`; e2e (Playwright, mobile viewport `Pixel 7`): shop-floor user logs in → sees machine in Fabrication → taps Move → stage shows Assembly; `shop floor never sees order value` (visit `/orders/<id>` → 403, and machine page HTML has no currency string); double-click Move → one event only.
- [ ] **Step 2:** FAIL. **Step 3:** Implement; every visible string from `en.json`. **Step 4:** `npx vitest run` and `npx playwright test --trace off` → PASS.
- [ ] **Step 5:** Commit `feat: phone floor screens, QR labels and scan`.

---

### Task 12: HTTPS on the LAN, production compose, remote access runbook

**Files:**
- Create: `docker-compose.prod.yml`, `Caddyfile`, `caddy/Dockerfile` (Caddy built with the Cloudflare DNS module), `docs/runbooks/local-server-setup.md`, `docs/runbooks/remote-access.md`

**Interfaces:**
- Env: `APP_DOMAIN` (e.g. `app.<company-domain>`), `CLOUDFLARE_API_TOKEN` (DNS-edit scoped to the one zone; stored only in `.env` on the server, never committed).
- `Caddyfile`: `{$APP_DOMAIN}` → reverse proxy `app:3000`, TLS via DNS-01 challenge with Cloudflare; fallback block documented for `tls internal`.

- [ ] **Step 1:** Write prod compose (`app` built image, `db` with volume, `caddy` on 80/443, `restart: unless-stopped` on all).
- [ ] **Step 2:** Runbook `local-server-setup.md`: server fixed LAN IP; router (or server DNS) override `APP_DOMAIN → LAN IP`; UPS; Docker install; `.env` creation; first start; create users; print QR labels; Wi-Fi coverage check in store and shop floor.
- [ ] **Step 3:** Runbook `remote-access.md`: Cloudflare Tunnel (`cloudflared` as a compose service) to `https://caddy:443`; Cloudflare Access policy allowing only the owner's email; note that app login still applies.
- [ ] **Step 4: Verify** on a test machine: phone on Wi-Fi opens `https://$APP_DOMAIN` with a valid certificate (no warning); `/floor/scan` asks for camera permission and reads a printed label; with the internet cable unplugged, the phone still loads and moves a stage.
- [ ] **Step 5:** Commit `ops: production compose, LAN HTTPS, remote access runbooks`.

---

### Task 13: Backups and restore

**Files:**
- Create: `ops/backup/backup.sh`, `ops/backup/restore.sh`, `ops/backup/retention.ts`, `ops/backup/Dockerfile`, `src/app/(office)/settings/backup/page.tsx`, `docs/runbooks/backup-restore.md`
- Test: `tests/server/retention.test.ts`

**Interfaces:**
- Produces: `selectForDeletion(files: { name: string; date: Date }[], today: Date): string[]` — keep the newest **30 daily** and the **first backup of each of the last 12 months**; everything else returned for deletion.
- `backup.sh` (runs nightly at 01:30 `FACTORY_TZ` in the `backup` container): `pg_dump -Fc` → `/backups/db/db-YYYY-MM-DD.dump`; tar attachments → `/backups/files/files-YYYY-MM-DD.tar.gz`; apply retention; `rclone sync` encrypted remote (`BACKUP_REMOTE`); write `/backups/last-status.json` `{ at, ok, dbBytes, filesBytes, offsiteOk, error? }`.
- Settings → Backup page (ADMIN) shows `last-status.json`; red banner on the dashboard if last success is older than 36 h.

- [ ] **Step 1: Failing tests** for `selectForDeletion`: 400 consecutive days → keeps exactly 30 recent + 12 month-firsts (overlaps counted once); empty list → `[]`; same-day duplicates → older one deleted.
- [ ] **Step 2:** FAIL. **Step 3:** Implement script, retention, status page, dashboard banner. **Step 4:** PASS.
- [ ] **Step 5: Verify restore:** run `backup.sh`, drop the dev DB, run `restore.sh db-<date>.dump` → app loads with same orders; record the steps in `backup-restore.md` including the monthly restore test checklist.
- [ ] **Step 6:** Commit `ops: nightly backups with retention, off-site copy and restore runbook`.

---

## Spec coverage for this plan

| Spec section | Covered by |
|---|---|
| §3 Roles, server-side permissions, audit | Tasks 3, 4 |
| §4 Entities (Phase 0–1 subset) | Task 2 |
| §5.1 Order → delivery, stages, late | Tasks 7, 8, 9 |
| §7.1 Dashboard, Orders, Machine detail, Customers, Settings (stages, backup) | Tasks 6–9, 13 |
| §7.2 Phone screens, QR labels, PWA install | Task 11 (add `manifest.webmanifest` in Task 11 Step 3) |
| §8.2 Local deployment, HTTPS, remote access | Task 12 |
| §8.3 Backups | Task 13 |
| §11 Q2 i18n-ready | Global Constraints + Task 11 |
| §4 Materials, BOMs, stock, POs, planning (§5.2–5.4, §6) | **Later plans** (Phase 2, 3, 4) |
