# Phase 3: Parts lists, frame builds, buying suggestions — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Versioned parts lists for machine models and in-house units, two-step frame builds, and a buying/building suggestion list with order-by dates, so the owner knows what to buy or build and when.

**Architecture:** As before — services in `src/server/<area>/`, tested against the real test DB; thin pages. The planning engine is a **pure function** (`computePlan`) over plain data, plus a loader that reads the DB; release preview reuses it with version overrides. Stock-changing build steps reuse `stock.service` locking (material rows locked in sorted id order).

**Tech Stack:** unchanged (exceljs already present for the Excel download).

**Spec:** `docs/superpowers/specs/2026-12-01-machine-order-material-tracking-design.md` §15 (binding), §5.2, §6.

## Global Constraints

- `MaterialKind = BOUGHT | MADE`; MADE needs a whole-number stock unit and `buildDays` 0–365; a MADE item's BOM may contain BOUGHT items only; no item contains itself.
- `BomStatus = DRAFT | CURRENT | OLD`; exactly one CURRENT and at most one DRAFT per owner; `versionNo` 1, 2, 3… per owner; lines unique per material, qty > 0 and valid for the line material's stock unit.
- Release switches undispatched machines of OPEN orders of that model (including `bomVersionId = null`); dispatched/delivered never change.
- Movement type added: `BUILT`. Build component issues are `ISSUE` rows with `buildJobId` (no `machineId`); leftovers `RETURN` with `buildJobId`.
- All quantities `Prisma.Decimal`; whole-number rules from Phase 2 units apply.
- Permissions: BOM edit/preview/release and planning = ADMIN; builds = ADMIN + STORE; reads of BOMs = all roles.
- Every write audited; every UI string in `en.json`.

## Review Focus

1. **Release while a store user is issuing to the same machine** → the machine ends on the new version and the issue is still counted against it (no lost or double movement). → Task 3 test `release during issue`.
2. **Build start with one short component** → nothing issued, every shortage listed with have/need. → Task 4 test.
3. **Planning nets in date order**: 1 frame in stock, 3 machines needing a frame on different dates → the earliest machine is covered, 2 frames to build, start-by from the 2nd machine's date. → Task 5 test.
4. **Machine already holds parts** (issued 12.5 m of 12.5 m) → contributes 0 demand; **excess** issued after a version drop shows as "return to store". → Task 5 test.
5. **Phasing-out part still needed by an in-progress order** → not suggested for buying, appears as a warning. → Task 5 test.

---

### Task 1: Schema + material kind

**Files:** Modify `prisma/schema.prisma`, `src/server/materials/materials.service.ts`, `src/app/(office)/materials/{MaterialForm,actions}.tsx`, `tests/helpers/factories.ts`; Test `tests/server/materials.test.ts` (extend).

**Produces (Prisma):** `enum MaterialKind {BOUGHT MADE}`, `enum BomStatus {DRAFT CURRENT OLD}`, `enum BuildStatus {OPEN DONE CANCELLED}`, `MovementType += BUILT`; `Material.kind @default(BOUGHT)`, `Material.buildDays Int?`; `BomVersion {id, modelId?, materialId?, versionNo, status, changeNote?, createdAt, releasedAt?, releasedById?}` (@@unique modelId+versionNo, materialId+versionNo); `BomLine {id, bomVersionId, materialId, qty Decimal(14,3)}` (@@unique bomVersionId+materialId); `Machine.bomVersion` relation; `BuildJob {id, jobNo @unique, materialId, bomVersionId, qty Int, finishedQty Int @default(0), status, personId, userId, note?, startedAt, closedAt?}`; `StockMovement.buildJobId?`. Factories: `makeMadeItem(partNo, buildDays)`.
**MaterialInput:** `kind` (default BOUGHT), `buildDays` (MADE only; required for MADE); MADE with decimal stock unit → error; kind change refused once the material is in any BOM or has movements (`kind_locked`).

- [ ] Failing tests: MADE with `m` unit rejected; MADE without buildDays rejected; BOUGHT ignores buildDays; `kind_locked`. → FAIL → migrate + implement → PASS → commit `feat(bom): schema and material kind`.

### Task 2: Parts list service

**Files:** Create `src/server/bom/bom.service.ts`; Modify `src/server/orders/orders.service.ts` (new machines take model's current version); Test `tests/server/bom.test.ts`.

**Produces:** `type BomOwner = { modelId: string } | { materialId: string }`; `listVersions(actor, owner)`; `getVersion(actor, versionId)` → lines with material partNo/name/unit/kind; `createDraft(actor, owner, changeNote?)` (copy of current, `draft_exists` if one exists); `setLine(actor, versionId, { materialId, qty: string })` (add/update), `removeLine(actor, versionId, materialId)`, `setChangeNote`; `currentVersionId(owner)`; `deleteDraft`. Errors: `not_draft`, `made_in_made`, `self_reference`, `bad_quantity`, `material_inactive` (OBSOLETE lines refused).

- [ ] Failing tests: first draft is v1 and empty; second draft copies current lines; only one draft; lines validated (2.5 pcs, MADE inside MADE, self, obsolete); editing a CURRENT version → `not_draft`; STORE cannot edit (403); new order machines get current version id. → FAIL → implement → PASS → commit `feat(bom): versioned parts lists`.

### Task 3: Release with preview

**Files:** Create `src/server/bom/release.service.ts`; Test `tests/server/release.test.ts`.

**Consumes:** Task 2; Task 5's `computePlan` for order-by dates (Task 3 first ships preview without dates; Task 5 adds them — ledger ruling allowed). **Produces:**
- `previewRelease(actor, draftId)` → `{ owner, versionNo, switching: {notStarted: n, inProgress: [{machineId, serialNo, returnToStore: Row[], toFit: Row[]}]}, staying: n, added: Row[] (material, qtyPerUnit delta, totalForSwitching), removed: Row[] (material, onHand, willPhaseOut), openBuilds?: n, framesInStock?: n }` where `Row = {materialId, partNo, name, unit, qty: string}`.
- `releaseVersion(actor, draftId)` — in one transaction: lock owner's versions, draft→CURRENT, old CURRENT→OLD, set `releasedAt/By`; for models `UPDATE machines SET bom_version_id` for undispatched machines of OPEN orders of the model; phase out dropped materials no longer in any CURRENT list; audit.

- [ ] Failing tests: preview counts switching/staying; in-progress machine with issued part dropped → returnToStore; added part → toFit; release switches undispatched only (dispatched keeps old); machines with null version switch; dropped part used elsewhere stays ACTIVE, else PHASING_OUT; **release during issue** (parallel `releaseVersion` + `issueStock` to same machine → both succeed, machine on new version, movement present); MADE release leaves machines alone. → FAIL → implement → PASS → commit `feat(bom): release with impact preview`.

### Task 4: Frame builds

**Files:** Create `src/server/builds/builds.service.ts`; Modify `src/server/stock/stock.service.ts` (export lock helper for several materials; `listMovements` shows build no.); Test `tests/server/builds.test.ts`.

**Produces:** `startBuild(actor, {materialId, qty: string, personId, note?})` → BuildJob (jobNo `B-0001` via counter `build`); `returnFromBuild(actor, {buildJobId, materialId, qty, personId})`; `finishBuild(actor, {buildJobId, qty, machineId?, personId?})`; `cancelBuild(actor, {buildJobId, reason})` (ADMIN); `listBuilds(actor, {status?})`; `getBuild(actor, id)` (components issued net). Errors: `not_made`, `no_parts_list`, `shortage` (message lists every short part: "MS channel: need 28 m, have 10 m"), `person_required`, `finish_exceeds`, `build_closed`, `return_exceeds_issued`, `reason_required`.

- [ ] Failing tests: start issues every component × qty and links the build; **one short component → nothing issued, all shortages listed**; finish 1 of 2 keeps OPEN, finish rest → DONE, frames on hand +2; finish-and-issue moves frame to machine with taken-by; return leftovers ≤ issued; parallel starts competing for the same steel never go negative; STORE allowed, SHOP_FLOOR 403; cancel needs reason and admin. → FAIL → implement → PASS → commit `feat(builds): two-step frame builds`.

### Task 5: Planning engine + needed vs issued

**Files:** Create `src/server/planning/plan.ts` (pure), `src/server/planning/planning.service.ts` (loader, `getPlan(actor, today, overrides?)`), `src/server/planning/needs.ts` (`machineNeeds(machineId)` → rows {material, needed, issued, stillNeeded, excess}); Test `tests/server/plan.test.ts` (pure, no DB), `tests/server/planning.test.ts` (loader).

**Produces:** `computePlan(input: PlanInput): Plan` with `Plan = { build: PlanRow[], buy: PlanRow[], warnings: {kind: "phasing_out"|"no_bom", text}[] }`, `PlanRow = { materialId, partNo, name, unit, need, have, beingBuilt?, qty, purchaseQty?, purchaseUnit?, by: string (date), urgent, machines: string[] }`. Algorithm in spec §15.4 (date-ordered netting; MADE first, explode uncovered units at need − buildDays; BOUGHT net vs stock, + min top-up; lead time material → supplier → 0).

- [ ] Failing tests (pure): single machine single bought part; issued parts reduce demand; netting in date order (Review Focus 3); min-stock top-up with and without demand; purchase-unit rounding up (18 m → 3 length @6 m); urgent when by ≤ today; phasing-out → warning not row; machine without BOM → warning; open build covers frames; exploded component dates. Loader tests: real DB end to end (order + BOM + stock → expected rows); `machineNeeds` shows excess after version drop. → FAIL → implement → PASS → wire preview order-by dates (Task 3 extension) → commit `feat(planning): buying and building suggestions`.

### Task 6: Screens

**Files:** Create `src/app/(office)/bom/[versionId]/{page,actions,BomEditor}.tsx`, `src/app/(office)/bom/[versionId]/release/page.tsx`, `src/components/bom/BomPanel.tsx` (versions + current lines, on model page and MADE material page), `src/app/(office)/planning/page.tsx`, `src/app/api/planning/xlsx/route.ts`, `src/app/(office)/builds/page.tsx`, `src/app/(floor)/floor/builds/[id]/page.tsx`, `src/components/builds/BuildActions.tsx`; Modify `src/app/(office)/models/[id]/page.tsx`, `src/app/(office)/materials/[id]/page.tsx` (BomPanel + builds for MADE), `src/app/(floor)/floor/stock/[id]/page.tsx` (Start build for MADE), `src/app/(floor)/floor/machines/[id]/page.tsx` (Needed vs issued replaces Parts issued), `src/app/(floor)/floor/page.tsx` (store bar: Builds), office nav (Buying), `MaterialForm` (kind, build days), `en.json`; Test `tests/e2e/phase3.spec.ts`, e2e seed additions.

- [ ] Failing e2e (desktop for office, Pixel 7 for phone): admin creates M-200 draft (cable 12.5 m, BF-200 ×1), releases → preview shows switching machines → machine page shows needed vs issued; admin creates BF-200 parts list; store starts build of 2 (shortage message when steel short, then after receive succeeds), finishes 1 and issues it to a machine; buying page shows BUILD and BUY rows with order-by dates and URGENT; Excel download returns a spreadsheet. → FAIL → implement → PASS → commit `feat(phase3): parts list, builds and buying screens`.

### Task 7: Docs

**Files:** Modify `docs/runbooks/store-guide.md` (Builds), `docs/runbooks/local-server-setup.md` (set up parts lists), `README.md` if present.
- [ ] Write; check names against en.json; full vitest + e2e + typecheck green; commit `docs: parts lists, builds and buying`.

## Spec coverage

| §15 item | Task |
|---|---|
| 15.1 kinds, BOMs, versions, machines, phase-out | 1, 2, 3 |
| 15.2 preview, needed vs issued | 3, 5, 6 |
| 15.3 builds | 4, 6 |
| 15.4 suggestions, Excel | 5, 6 |
