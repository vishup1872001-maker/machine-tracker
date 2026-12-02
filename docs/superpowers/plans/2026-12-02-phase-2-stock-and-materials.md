# Phase 2: Stock & Materials — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The store keeps (and knows who took) an exact, auditable stock of every material — received in purchase units, issued to machines in stock units — from phones (bin QR labels) and the office, with low-stock alerts and Excel/CSV import of the existing parts list.

**Architecture:** Same shape as Phase 0–1: domain services in `src/server/<area>/` tested against the real PostgreSQL test DB, thin pages/actions/routes on top. Stock is a ledger (`stock_movements`); on-hand is `SUM(qty)`; every stock-changing write locks the material row first. Quantities are `Decimal(14,3)` handled with Prisma's `Decimal` (decimal.js) — never JS floats.

**Tech Stack:** as Phase 0–1, plus `exceljs` (read/write .xlsx and .csv for import and templates).

**Spec:** `docs/superpowers/specs/2026-12-01-machine-order-material-tracking-design.md` — §14 is the binding Phase 2 design; §3, §4, §5.3, §7 for context.

**Base:** branch `phase-2` from `phase-0-1` (PR #1 not merged yet).

## Global Constraints

- Units (spec §14.1), exactly: whole-number `pcs, set, nos, sheet, length, roll, drum, box, pair`; decimal (max 3 places) `m, kg, L, m2`.
- `purchase_factor` = stock units per 1 purchase unit; required when `purchase_unit` is set, `> 0`, max 6 decimal places; `purchase_unit` must differ from `stock_unit`.
- Quantities: `Decimal(14,3)` in DB; all arithmetic/comparisons with `Prisma.Decimal`. Converted receipt quantities are rounded half-up to 3 places; for whole-number stock units the converted value must be an integer, else `ValidationError("not_whole")`.
- Movement types exactly: `RECEIPT, ISSUE, RETURN, ADJUST, SCRAP`. Signs: RECEIPT/RETURN `+`, ISSUE/SCRAP `−`, ADJUST either.
- Stock never negative (issue, scrap, reversal); checked after `SELECT … FOR UPDATE` on the material row.
- Permissions (spec §14.3): STORE + ADMIN move stock; ADMIN edits materials/suppliers, imports, reverses; every role may read stock; nothing in this phase shows prices.
- Every write audited (`audit()`); every user-facing string in `src/i18n/messages/en.json`; part numbers stored upper-case and trimmed.
- Material status values `ACTIVE, PHASING_OUT, OBSOLETE` (Phase 3 uses them; Phase 2 only stores/edits them and excludes non-ACTIVE from low stock).

## Review Focus

1. **Two store phones issue the last 5 m at the same moment** → exactly one succeeds; the other gets `insufficient_stock` ("Only 0 m in stock…"); on hand never below 0. → Task 4 test `parallel issues never go negative`.
2. **Whole-number units**: issuing 2.5 pcs is refused; receiving 80 kg of a sheet material (1 kg = 0.013158 sheet) is refused with "doesn't make whole sheets — receive in sheets". → Task 4 tests.
3. **Returning more than was issued to that machine** → `return_exceeds_issued`. → Task 4 test.
4. **An import file with bad rows** (duplicate part no. within the file, unknown unit, negative minimum, purchase unit without factor, text in a number column, blank part no.) → nothing saved, report lists each row number and problem. → Task 6 test.
5. **Decimal drift**: receive 0.1 m then 0.2 m → on hand is exactly `0.3`; issuing 0.3 m is allowed and leaves exactly `0`. → Task 4 test.

---

## File Structure

```
prisma/schema.prisma                         + Supplier, Material, StockMovement, enums
src/server/stock/units.ts                    unit table + conversion helpers
src/server/suppliers/suppliers.service.ts
src/server/materials/materials.service.ts    CRUD, list with on-hand, low stock
src/server/stock/stock.service.ts            receive/issue/return/count/scrap/reverse, onHand, issuedToMachine
src/server/stock/import.service.ts           templates, parse, validate, apply
src/server/labels/qr.ts                      + binQrPayload
src/app/b/[partNo]/route.ts                  bin QR target
src/app/(office)/materials/**                list, new, [id], import, labels
src/app/(office)/suppliers/**                list, new, [id]
src/app/(floor)/floor/stock/**               phone list + material screen
src/components/stock/StockActions.tsx        shared receive/issue/return/count/scrap forms
tests/server/{units,suppliers,materials,stock,import}.test.ts
tests/e2e/stock.spec.ts
```

---

### Task 1: Units module

**Files:** Create `src/server/stock/units.ts`; Test `tests/server/units.test.ts`

**Interfaces — Produces:**
- `UNITS: Record<UnitCode, { whole: boolean }>`; `type UnitCode = "pcs"|"set"|"nos"|"sheet"|"length"|"roll"|"drum"|"box"|"pair"|"m"|"kg"|"L"|"m2"`; `isUnit(s: string): s is UnitCode`
- `toStockQty(entered: Decimal, enteredUnit: UnitCode, m: { stockUnit: UnitCode; purchaseUnit: UnitCode | null; purchaseFactor: Decimal | null }): Decimal` — identity when `enteredUnit === stockUnit`; `entered × factor` rounded half-up to 3 dp when it is the purchase unit; throws `ValidationError("wrong_unit")` otherwise, `ValidationError("not_whole")` when the stock unit is whole and the result is not an integer.
- `assertQtyForUnit(q: Decimal, unit: UnitCode): void` — `> 0`, ≤ 3 dp, integer for whole units → else `ValidationError("bad_quantity")`.
- `parseQty(s: string): Decimal` — accepts `"12.5"`, `"1,250.5"`; rejects text → `ValidationError("bad_quantity")`.

- [ ] **Step 1: Failing tests:** `3 roll × 100 = 300 m`; `10 kg × 0.264 = 2.640 m`; `0.3333 rounds to 0.333` (decimal unit, half-up: `0.0005 → 0.001`); `80 kg into sheet (factor 0.013158) → not_whole` (whole-number stock units should be received in their own unit or in an exact multiple such as `1 box = 10 pcs`; the material form shows this hint when the stock unit is whole and the factor is not an integer); `1 box × 10 = 10 pcs`; `2.5 pcs → bad_quantity`; `0 → bad_quantity`; `parseQty("1,250.5") = 1250.5`; `parseQty("abc") throws`.
- [ ] **Step 2:** run `npx vitest run tests/server/units.test.ts` → FAIL (module missing).
- [ ] **Step 3:** implement with `Prisma.Decimal` (`toDecimalPlaces(3, Decimal.ROUND_HALF_UP)`, `isInteger()`).
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5:** commit `feat(stock): units and conversion`.

---

### Task 2: Schema — suppliers, materials, stock movements

**Files:** Modify `prisma/schema.prisma`; Modify `tests/helpers/factories.ts`; Test `tests/server/schema-stock.test.ts`

**Interfaces — Produces (Prisma):**
- `enum MaterialStatus { ACTIVE PHASING_OUT OBSOLETE }`, `enum MovementType { RECEIPT ISSUE RETURN ADJUST SCRAP }`
- `Supplier { id, name, contactPerson?, phone?, email?, address?, leadTimeDays Int?, notes?, archived Boolean @default(false) }` → `suppliers`
- `Material { id, partNo @unique, name, category?, stockUnit String, purchaseUnit String?, purchaseFactor Decimal? @db.Decimal(18,6), binLocation?, minStock Decimal @default(0) @db.Decimal(14,3), preferredSupplierId?, leadTimeDays Int?, status MaterialStatus @default(ACTIVE), notes?, createdAt }` → `materials`
- `Person { id, name, team?, active Boolean @default(true), userId String? @unique, createdAt }` → `people`; migration back-fills one person per existing user.
- `StockMovement { id, materialId, qty Decimal @db.Decimal(14,3), type MovementType, machineId?, supplierId?, reference?, enteredQty Decimal? @db.Decimal(14,3), enteredUnit String?, reason?, reversalOfId String? @unique, personId String?, userId, at DateTime @default(now()) }` → `stock_movements`, indexes on `(materialId)`, `(machineId)`; self-relation `reversalOf`/`reversedBy`.
- Factories: `makePerson(name?)`, `makeSupplier(name?)`, `makeMaterial(over?: Partial<{partNo; stockUnit; purchaseUnit; purchaseFactor: string; minStock: string}>)`.

- [ ] **Step 1: Failing test** `schema-stock.test.ts`: creating a material with `partNo "BRG-6205"` twice fails (unique); a movement's `reversalOfId` can be used once only (second insert with same `reversalOfId` fails).
- [ ] **Step 2:** FAIL. **Step 3:** schema + `npx prisma migrate dev --name stock` + `npx prisma generate`; factories. **Step 4:** PASS (and full suite still green).
- [ ] **Step 5:** commit `feat(stock): schema for suppliers, materials, movements`.

---

### Task 3: Suppliers and materials (services + office pages)

**Files:** Create `src/server/people/people.service.ts`, `src/app/(office)/settings/people/**`, `src/server/suppliers/suppliers.service.ts`, `src/server/materials/materials.service.ts`, `src/app/(office)/suppliers/**`, `src/app/(office)/materials/{page,new/page,[id]/page,actions,MaterialForm}.tsx`; Modify `src/app/(office)/layout.tsx` (nav: Materials, Suppliers); Test `tests/server/suppliers.test.ts`, `tests/server/materials.test.ts`

**Interfaces — Produces:**
- `createPerson(actor, {name, team?})`, `updatePerson(actor, id, {name, team?, active})`, `listPeople(actor, { activeOnly? })` (reads: any role; writes: ADMIN); `createUser` (Phase 1) now also creates the linked person in the same transaction; renaming a user's person is allowed.
- `createSupplier / updateSupplier / archiveSupplier / listSuppliers(actor, {search?, includeArchived?}) / getSupplier` (ADMIN for writes, any role for reads) with Zod `SupplierInput`.
- `MaterialInput` (Zod): `partNo` (trim, upper, 1–40, `[A-Z0-9._/-]`), `name`, `category?`, `stockUnit` (isUnit), `purchaseUnit?` (isUnit, ≠ stockUnit), `purchaseFactor?` (string → Decimal > 0, ≤ 6 dp, required iff purchaseUnit), `binLocation?`, `minStock` (≥ 0, valid for stockUnit), `preferredSupplierId?` (must exist, not archived), `leadTimeDays?` (0–365), `status`, `notes?`.
- `createMaterial(actor, input)`, `updateMaterial(actor, id, input)` — ADMIN; **changing `stockUnit` is refused once the material has movements** (`ValidationError("unit_locked")`).
- `listMaterials(actor, { search?, category?, lowOnly?, includeObsolete? }): Promise<MaterialRow[]>` where `MaterialRow = { id, partNo, name, category, stockUnit, purchaseUnit, purchaseFactor: string|null, binLocation, minStock: string, onHand: string, low: boolean, status }` — on-hand via one grouped SUM query; any role.
- `getMaterial(actor, id)` → MaterialRow + `preferredSupplier` + `lastCountedAt: string|null`.
- `listCategories(): Promise<string[]>`.

- [ ] **Step 1: Failing tests** (`people.test.ts`, `suppliers.test.ts`, `materials.test.ts`): people create/rename/deactivate, `activeOnly` hides switched-off people, `createUser` creates a linked person, STORE cannot create people (403); supplier CRUD/search/archive + 403 for STORE writes + audit rows; material create stores `partNo` upper-case; duplicate part no. (`brg-6205` vs `BRG-6205`) → `part_no_taken`; purchase unit without factor rejected; purchase unit = stock unit rejected; `minStock 2.5` for `pcs` rejected; `listMaterials` shows `onHand` from movements and `low` when below min (inserted movements directly); `lowOnly` filter; obsolete hidden unless `includeObsolete`; `unit_locked` after a movement exists; SHOP_FLOOR can list but not create.
- [ ] **Step 2:** FAIL. **Step 3:** implement services, then pages: suppliers list/new/edit; materials list (search, category select, "Low stock only" checkbox, columns part no / name / category / on hand + unit / min / bin / status), new and edit pages (`MaterialForm` with unit selects; factor field shown with live hint "1 roll = 100 m"). **Step 4:** PASS + `npm run -s typecheck`.
- [ ] **Step 5:** commit `feat(stock): suppliers and materials`.

---

### Task 4: Stock movements service

**Files:** Create `src/server/stock/stock.service.ts`; Test `tests/server/stock.test.ts`

**Interfaces — Consumes:** Task 1 units, Task 2 schema. **Produces:**
- `receiveStock(actor, { materialId, qty: string, unit: UnitCode, supplierId?, reference?, note? })`
- `issueStock(actor, { materialId, machineId, personId, qty: string, note? })` — `personId` = taken by (required)
- `returnStock(actor, { materialId, machineId, personId, qty: string, note? })` — `personId` = returned by (required)
- `countStock(actor, { materialId, counted: string, reason? })` → `{ difference: string }`
- `scrapStock(actor, { materialId, qty: string, reason, personId? })` — reported by (optional)
- `reverseMovement(actor, { movementId, reason })` — ADMIN only
- `onHand(materialId, tx?): Promise<Decimal>`; `issuedToMachine(machineId): Promise<{ materialId, partNo, name, stockUnit, qty: string }[]>` (net ISSUE−RETURN, excluding zero rows)
- `listMovements(materialId, { take? = 200, personId? })` → rows with person name (taken/returned/reported by), user name (entered by), machine serial, supplier name, `qty` as string, `enteredQty/enteredUnit`, `reversible: boolean`.
- Errors: `person_required`, `person_inactive`, `insufficient_stock` (message includes on-hand and unit), `return_exceeds_issued`, `reason_required`, `not_whole`, `bad_quantity`, `wrong_unit`, `machine_dispatched` (no issues to dispatched machines or machines of cancelled orders: `order_cancelled`), `already_reversed`, `material_inactive` (no receipts/issues to OBSOLETE materials; counts and scrap still allowed).
- Every function: `requireRole(actor, "ADMIN", "STORE")` (reverse: ADMIN), one transaction, `SELECT id FROM materials WHERE id = $1 FOR UPDATE` first, audit row.

Algorithm notes: `countStock` with counted = on-hand writes an `ADJUST` of `0` with reason "count confirmed" (no reason needed); otherwise reason required and qty = counted − on-hand. `reverseMovement` writes the negated qty with `reversalOfId`, same `type`, and must not drive stock negative.

- [ ] **Step 1: Failing tests** in `stock.test.ts`:
  - `receive 3 roll records +300 m with entered 3 roll`; `receive in stock unit`; `wrong_unit for a third unit`
  - `issue reduces stock and links machine`; `insufficient_stock with message "Only 4 m in stock"`; **`parallel issues never go negative`** (stock 5 m; 5 concurrent issues of 5 m → exactly 1 fulfilled, 4 `insufficient_stock`, on hand `0`)
  - `2.5 pcs issue → bad_quantity`; **`80 kg receipt into sheet material → not_whole`**
  - **`return_exceeds_issued`** (issued 3, return 4 → error; return 3 → ok; issuedToMachine then empty)
  - `count with difference requires reason; records adjust; count equal records 0 and lastCountedAt`
  - `scrap requires reason and cannot exceed stock`
  - **`0.1 + 0.2 = 0.3 exactly`** then issue 0.3 → on hand `0`
  - `reverse once only (already_reversed); reversal that would go negative is refused; STORE cannot reverse (403)`
  - `issue without personId → person_required; inactive person → person_inactive; return requires returned by; scrap works without a person`; `listMovements filtered by personId`
  - `SHOP_FLOOR cannot move stock (403)`; `issue to a dispatched machine → machine_dispatched`; `receipt to OBSOLETE material → material_inactive`
  - each write leaves one `audit_log` row with entity `stock_movement`.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS + full suite.
- [ ] **Step 5:** commit `feat(stock): ledger movements with locking`.

---

### Task 5: Screens — phone store flow, office material page, bin labels, dashboard

**Files:** Create `src/components/stock/StockActions.tsx` (client; forms for receive/issue/return/count/scrap, controlled fields, `FormError ns="stock"`), `src/app/(floor)/floor/stock/page.tsx` (search + low-only list), `src/app/(floor)/floor/stock/[id]/page.tsx`, `src/app/(floor)/floor/stock/actions.ts`, `src/app/b/[partNo]/route.ts`, `src/app/(office)/materials/labels/page.tsx`; Modify `src/server/labels/qr.ts` (+`binQrPayload(partNo)`), `src/app/(floor)/floor/scan/Scanner.tsx` (accept `/b/`), `src/app/(floor)/floor/page.tsx` (store bar for STORE/ADMIN: Scan · Stock · Low stock), `src/app/(floor)/floor/machines/[id]/page.tsx` (Parts issued), `src/app/(office)/materials/[id]/page.tsx` (StockActions + ledger + Reverse for admin), `src/server/dashboard/dashboard.service.ts` + page (Low stock tile + list, max 20), `src/i18n/messages/en.json`; Test `tests/server/qr.test.ts` (extend), `tests/server/dashboard.test.ts` (extend), `tests/e2e/stock.spec.ts`, e2e seed (add materials, supplier, store user flows).

**Interfaces — Consumes:** Tasks 3–4. **Produces:** `binQrPayload(partNo: string): string` → `${APP_BASE_URL}/b/${encodeURIComponent(partNo)}`; `Dashboard.lowStock: { materialId, partNo, name, onHand: string, minStock: string, stockUnit }[]` and `Dashboard.lowStockCount: number`.

Screen rules: phone material screen shows on hand as "300 m (= 3 roll)" when a purchase unit exists; Receive offers a unit toggle (stock unit / purchase unit); Issue and Return require a person from the active People list ("Taken by" / "Returned by"), and pick the machine from a select of undispatched machines of open orders (serial — customer), Return only lists machines that have net issues of this material; SHOP_FLOOR sees the screen read-only; each action shows "Done: −12.5 m to M200-0001" (role=status) and keeps component state across refresh (key on material id — lesson from Phase 1 review).

- [ ] **Step 1: Failing tests:** `binQrPayload("BRG-6205")` → `https://app.example.test/b/BRG-6205`; dashboard `lowStock` lists a material below min and not one at min; e2e (Pixel 7): store user scans/opens bin URL `/b/<partNo>` → sees "300 m (= 3 roll)" → issues 12.5 m to a machine, taken by "Ramesh" → sees "Done: −12.5 m to M200-0001" and on hand 287.5 m → machine page (shop floor) lists "12.5 m · Ramesh" under Parts issued; office ledger filtered by Ramesh shows the issue; count 287 with reason → on hand 287; shop-floor user sees no action buttons on a material; admin reverses the issue → on hand back +12.5; admin material list "Low stock only" shows the low item.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** `npx vitest run` + `npm run test:e2e` → PASS (with `PW_CHROMIUM_PATH` in sandbox).
- [ ] **Step 5:** commit `feat(stock): phone store flow, material page, bin labels, low stock`.

---

### Task 6: Excel/CSV import

**Files:** Create `src/server/stock/import.service.ts`, `src/app/(office)/materials/import/{page,ImportForm,actions}.tsx`, `src/app/api/import/template/[kind]/route.ts`; Test `tests/server/import.test.ts`

**Interfaces — Produces:**
- `type ImportKind = "materials" | "suppliers"`
- `templateXlsx(kind): Promise<Buffer>` — header row + one example row. Material columns exactly: `part_no, name, category, stock_unit, purchase_unit, purchase_factor, bin_location, min_stock, preferred_supplier, lead_time_days, opening_stock, notes`. Supplier columns: `name, contact_person, phone, email, address, lead_time_days, notes`.
- `parseImport(kind, file: { name: string; bytes: Buffer }): Promise<ParsedRow[]>` — .xlsx or .csv (by extension), header names case/space-insensitive, empty rows skipped.
- `checkImport(actor, kind, rows): Promise<ImportReport>` where `ImportReport = { create: number; update: number; errors: { row: number; message: string }[] }` (row = spreadsheet row number, header = 1) — reuses `MaterialInput`/`SupplierInput` validation, plus: duplicate key within file, `preferred_supplier` must match an existing supplier name (case-insensitive), `opening_stock` valid for the unit and only for new materials.
- `applyImport(actor, kind, rows): Promise<ImportReport>` — ADMIN; re-checks; if any error → `ValidationError("import_has_errors")` and nothing written; else one transaction: upsert by part no. / supplier name (details only), opening stock as `ADJUST` reason "Opening stock"; one audit row per created/updated record.
- Limits: max 5,000 rows, file ≤ 5 MB.

- [ ] **Step 1: Failing tests** (build files in-test with exceljs): template has exact headers; valid 3-row materials file → `create 3`, apply → materials exist with opening stock movements; re-import same file with a changed name → `update 3`, stock unchanged; **bad file** (duplicate part no., unknown unit `kgs`, min `-1`, purchase unit without factor, `abc` in min_stock, blank part no.) → six errors with correct row numbers, apply throws `import_has_errors`, DB unchanged; CSV with `Part No` / `Stock Unit` headers parses; suppliers import + preferred_supplier lookup; non-admin → 403.
- [ ] **Step 2:** FAIL. **Step 3:** `npm i exceljs` (pin exact version in lockfile), implement; page: choose kind, download template, upload → report table → "Import N rows" button (resubmits the same file with `confirm=1`). **Step 4:** PASS.
- [ ] **Step 5:** commit `feat(stock): Excel/CSV import with check report`.

---

### Task 7: Docs and demo

**Files:** Modify `docs/runbooks/local-server-setup.md` (§5: import parts list, print bin labels, opening count), Create `docs/runbooks/store-guide.md` (one page for store staff: scan, receive in rolls/kg, issue, return, count, scrap — with the phone screens)

- [ ] **Step 1:** write both docs; check every screen/button name against `en.json`.
- [ ] **Step 2:** full `npx vitest run` + `npm run test:e2e` + `npm run -s typecheck` → all green.
- [ ] **Step 3:** commit `docs: store guide and stock setup`.

---

## Spec coverage

| Spec §14 item | Task |
|---|---|
| 14.1 units, whole/decimal, conversion, exact decimals | 1, 4 |
| 14.2 tables | 2 |
| 14.3 people / taken by | 2, 3, 4, 5 |
| 14.3 ledger, reversal, no negative, returns, count, scrap, receipts, low stock, permissions | 3, 4, 5 |
| 14.4 phone + office screens, dashboard | 3, 5 |
| 14.5 import | 6 |
| 14.6 bin labels | 5 |
| Store guide / setup steps | 7 |
