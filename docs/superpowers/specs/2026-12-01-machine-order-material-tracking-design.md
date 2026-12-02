# Machine Order & Material Tracking — Design

| | |
|---|---|
| **Date** | 01-Dec-2026 |
| **Status** | Approved by owner, 01-Dec-2026 (open questions on defaults — see §11) |
| **Hosting decision** | Option A: custom app on a local factory server, packaged to move to the cloud later |

---

## 1. Intent — why this exists

The owner builds **standard machine models** to order. Today there is no single place that shows:

- how many machines have to be built, for whom, and where each one is (order → delivery);
- what material is in the store; and
- **what has to be bought, and by when**, to build the machines already on order.

The app joins these together so the owner can **plan purchasing from open orders** and **keep the full history** (customers, orders, every stage, every part movement) for future management and analysis.

### Success looks like

- Opening one screen shows every machine to be built, its stage, and whether it is late.
- The app tells the owner "order 7 × Motor 3kW by 05-Dec" before a shortage stops the shop floor.
- Store and shop-floor staff record what they do on their phones in seconds (scan, tap, done).
- Any delivered machine can be looked up years later: customer, dates, design version, parts used.

---

## 2. Goals, non-goals, anti-goals

| Goals (v1) | Non-goals (not in v1) | Anti-goals (failure even if it "works") |
|---|---|---|
| Track customers, orders, and each machine through configurable stages | Accounting, invoicing, GST returns, payroll | Staff stop using it because phone entry is slow or fiddly |
| Versioned BOMs per standard model, with release impact preview | Per-customer custom engineering | Purchasing suggestions that are wrong because stock or BOM data is untrustworthy |
| Stock as a ledger of movements (receipt, issue, return, adjust) | Machine-level production scheduling / Gantt / capacity planning | Losing data (no backups, no audit trail) |
| Purchase suggestions with buy-by dates from open orders | Native mobile apps (app store) | A system the owner can't afford to run or move to the cloud later |
| Purchase orders and goods receipt | Offline use on phones outside Wi-Fi coverage | |
| Role-based access: Admin, Store, Shop floor | Supplier/customer portals | |
| Phone-first screens with QR scanning | | |
| Runs on a local server; easy move to cloud later | | |

---

## 3. Users and roles

| Role | Who | Device | Can | Cannot |
|---|---|---|---|---|
| **Admin** | Owner | Office PC mostly; phone/laptop from anywhere | Everything; release BOM versions; approve POs; manage users and settings | — |
| **Store** | Store staff | Phone on factory Wi-Fi | Receive goods against PO; issue/return parts to a machine; stock count; view shortages | See prices, order values, customer commercial details; edit BOMs |
| **Shop floor** | Production staff | Phone on factory Wi-Fi | View machines; move stage; add photos/notes; request parts; tick rework checklists | See prices or customer commercial details; adjust stock |
| **Office / planner** *(later)* | Future office staff | PC | Orders, customers, purchasing | Users, BOM release |

- Permissions are enforced **on the server** (API level), not just hidden in the UI. Price and value fields are never sent to Store / Shop-floor sessions.
- Every write is logged: who, what, when (audit log).

---

## 4. Domain model

### 4.1 Entities

| Table | Key fields | Notes |
|---|---|---|
| `users` | name, phone/username, role, active | PIN or password login; Admin manages |
| `customers` | name, company, phone, email, address, tax_id (optional), notes | |
| `machine_models` | code (e.g. M-200), name, description, standard_build_days, active | `standard_build_days` drives material need dates |
| `bom_versions` | model_id, version_no, status (`draft` / `current` / `old`), effective_date, change_note, released_by, released_at | Exactly one `current` per model |
| `bom_lines` | bom_version_id, material_id, qty_per_machine | Single-level for v1 — see Open Questions §11 |
| `materials` | part_no, name, unit, category, min_stock, preferred_supplier_id, lead_time_days, status (`active` / `phasing_out` / `obsolete`), bin_location | `lead_time_days` falls back to supplier's if blank |
| `suppliers` | name, contact, phone, email, default_lead_time_days, payment_terms | |
| `orders` | order_no, customer_id, order_date, promised_delivery_date, order_value, advance_received, status, notes | Commercial fields Admin-only |
| `machines` | serial_no, order_id, model_id, bom_version_id, current_stage, target_dispatch_date, dispatched_at, delivered_at | One row per physical machine; an order can hold many |
| `order_addons` | machine_id, material_id, qty, note | Small per-machine extras without a new BOM version |
| `stages` | name, sequence, active | Configurable list (defaults in §5.1) |
| `stage_events` | machine_id, from_stage, to_stage, user_id, at, note | Full history of each machine |
| `bom_change_log` | machine_id, from_version_id, to_version_id, released_by, at | Written when a release switches machines |
| `rework_items` | machine_id, bom_change_log_id, material_id, action (`remove` / `fit`), qty, done_by, done_at | Checklist for machines in progress at release |
| `stock_movements` | material_id, qty (+/−), type (`receipt` / `issue` / `return` / `adjust` / `scrap`), machine_id?, po_line_id?, user_id, at, note | **Stock on hand = sum of movements.** Never edited, only reversed |
| `purchase_orders` | po_no, supplier_id, status (`draft` / `approved` / `sent` / `partly_received` / `closed` / `cancelled`), order_date, expected_date | |
| `po_lines` | po_id, material_id, qty, unit_price, received_qty | |
| `part_requests` | machine_id, material_id, qty, requested_by, status | Raised by shop floor, fulfilled by store via an `issue` movement |
| `attachments` | owner_type (order/machine/po/bom_version), owner_id, file_path, uploaded_by, at | Drawings, photos, test reports, invoices — stored on server disk |
| `audit_log` | user_id, action, entity, entity_id, before, after, at | |

### 4.2 Key rules

- **Each machine is tied to one BOM version** (`machines.bom_version_id`).
- **Delivered machines never change version** — their record is the service/spares history.
- **Stock is derived, not typed.** Corrections are `adjust` movements with a reason.

---

## 5. Workflows

### 5.1 Order → delivery

Default stages (Admin can rename/reorder/add):

`Order confirmed → Design → Material procurement → Fabrication → Assembly → Testing/QC → Ready for dispatch → Dispatched → Delivered → Installation → Warranty`

1. Admin creates customer (or picks existing) and order; adds N machines of a model. Each machine gets a serial number and takes the model's **current** BOM version.
2. Shop floor moves machines through stages from their phones (scan machine QR → "Move to next stage"). Each move is a `stage_event`.
3. On **Dispatched**, the machine is locked to its BOM version permanently.
4. A machine is **late** if today > target_dispatch_date and it is not dispatched; flagged on dashboards.

### 5.2 BOM version release (new design applies to all unfinished machines)

Owner decision: **when a new version is released, every machine not yet dispatched switches to it — including older orders and machines already in progress.**

1. Admin creates a **draft** version (copy of current, then edit lines; write a change note).
2. **Impact preview** (computed, nothing saved):
   - machines switching (split: not started / in progress), and delivered machines staying on old versions;
   - **new parts needed**: stock, need, buy qty, buy-by date;
   - **parts no longer needed**: stock to move to `phasing_out`/`obsolete`;
   - **open POs** for parts no longer needed → flagged "cancel or reduce?";
   - **rework list** for in-progress machines: parts already issued that must be removed (returned to store) and new parts to fit.
3. Admin confirms **Release**: draft → `current`, old current → `old`; all undispatched machines' `bom_version_id` updated; `bom_change_log` and `rework_items` written; purchase suggestions recalculated.
4. Stock changes for rework happen only when staff actually do the work (`return` / `issue` movements), not at release.
5. Parts no longer in any current BOM are set to `phasing_out`; they are **never auto-suggested for purchase** but stay visible as spares.

### 5.3 Store

- **Receive goods**: pick open PO (or scan bin) → enter received qty → `receipt` movement, `po_lines.received_qty` updated, PO status updated.
- **Issue to machine**: scan bin → scan machine (or pick from part request) → qty → `issue` movement.
- **Return**: reverse of issue (rework, excess).
- **Stock count**: count a bin → app records `adjust` for the difference with a reason.

### 5.4 Purchasing

1. Admin opens **Buy suggestions** (§6), selects lines, groups by supplier → creates **draft POs**.
2. Admin approves → PO can be printed/shared (PDF) → marked sent.
3. Store receives against it (§5.3).

---

## 6. Planning engine — "what to buy and when"

Recomputed on demand (and after any release, order change, receipt or issue). Nothing is stored except the result cache.

For each material **M**:

1. **Demand list** — for every undispatched machine: `need_qty = bom_qty(machine.bom_version, M) + addon_qty − net_already_issued(machine, M)` (issues minus returns), if > 0.
   **Need date** = `target_dispatch_date − model.standard_build_days`. (Builder may refine to per-stage need dates later; v1 uses one date per machine.)
2. **Supply** = stock on hand + open PO quantities (by `expected_date`).
3. **Time-phased netting** — walk demand in need-date order, consuming on-hand stock first, then PO receipts that arrive on or before the need date. The first demand that cannot be covered is a **shortage**.
4. **Suggestion** per material:
   - `buy_qty = total uncovered demand + min_stock − (stock left after netting)` (never negative);
   - `buy_by_date = earliest uncovered need date − lead_time_days`;
   - flag **URGENT** if buy_by_date ≤ today; **LATE PO** if an open PO's expected_date is after the need date it is supposed to cover.
5. Materials with status `phasing_out` / `obsolete` are excluded from suggestions.
6. **Reorder for min stock**: if no order demand but on hand < min_stock, suggest topping up to min_stock (buy-by = today).

Output table: material, on hand, on order, demand, buy qty, buy-by date, supplier, which machines drive it (drill-down).

This logic must be covered by automated tests with worked examples (mixed versions, partial issues, POs arriving late, min stock).

---

## 7. Screens

### 7.1 Office (desktop) — Admin

| Screen | Contents |
|---|---|
| **Dashboard** | Machines per stage (pipeline), late machines, urgent buys, POs due this week, low stock |
| **Orders** | List/filter; order detail with machines, stages, attachments, commercial fields |
| **Machine detail** | Stage timeline, BOM version, parts issued vs required, rework items, photos |
| **Customers** | List, detail with order history |
| **Models & BOMs** | Versions table, draft editor, impact preview, release |
| **Materials / Stock** | On hand, on order, status, movement ledger per material |
| **Buy suggestions** | §6 output → create POs |
| **Purchase orders** | List, detail, print/PDF |
| **Reports** | Orders by period, on-time delivery %, stage durations, material consumption, supplier lead-time actuals |
| **Settings** | Users & roles, stages, numbering formats, company details, backup status |

### 7.2 Phone — Store and Shop floor

Big buttons, minimal typing, QR scan everywhere.

```
┌─ STORE ───────────────────┐   ┌─ SHOP FLOOR ──────────────┐
│  [📷 Scan]                │   │  My machines              │
│  ▸ Receive goods (3 POs)  │   │  M200-0051  Assembly  ⚠   │
│  ▸ Issue to machine       │   │  M200-0052  Assembly      │
│  ▸ Part requests (2)      │   │  M350-0007  Testing       │
│  ▸ Stock count            │   │  [📷 Scan machine]        │
│  ▸ Shortages (5) ⚠        │   │                           │
└───────────────────────────┘   └───────────────────────────┘
```

- QR labels: one per **machine** (serial no.) and one per **store bin** (part no.). App prints label sheets.
- Installable to the phone home screen (web app / PWA); no app store.

---

## 8. Architecture and hosting

### 8.1 Stack

| Layer | Choice | Status |
|---|---|---|
| App | Next.js + TypeScript (server-rendered pages + API routes) | Decided |
| Database | PostgreSQL | Decided (same engine as cloud later) |
| Packaging | Docker Compose: `app`, `db`, `caddy` (+ `backup` job) | Decided |
| HTTPS / reverse proxy | Caddy | Decided |
| ORM / migrations, auth library, UI component kit, QR scanning library, PDF generation | — | **Builder's choice** |

### 8.2 Local deployment (phase 1 of hosting)

```
             FACTORY (local Wi-Fi)                         ANYWHERE
┌──────────────────────────────────────────┐
│ Office server (spare PC / mini-PC + UPS) │
│  ├─ app  (Next.js)                       │      Owner on phone/laptop
│  ├─ db   (PostgreSQL)                    │◄── Cloudflare Tunnel + Access ──
│  ├─ caddy (HTTPS)                        │      (needs internet)
│  └─ backup (nightly)                     │
└───────▲─────────────────▲────────────────┘
   Store phones     Shop-floor phones / Office PC   (Wi-Fi only — works without internet)
```

- **HTTPS on the LAN is required**: phone browsers only allow camera access (QR scanning) on secure connections.
  - **Preferred:** a cheap domain on Cloudflare DNS; Caddy obtains a real Let's Encrypt certificate via DNS challenge; **split DNS** — inside the factory, `app.<domain>` resolves to the server's LAN IP (router DNS override or a small DNS service on the server); outside, it resolves via the tunnel. Same URL everywhere, no certificate install on phones. Renewal needs internet only occasionally.
  - **Fallback:** Caddy internal CA, root certificate installed on each phone.
- **Remote access:** Cloudflare Tunnel (free tier up to 50 users) with Cloudflare Access login in front of the app; app login still required behind it.
- **Server:** stays on during working hours (ideally 24/7), on a UPS; fixed LAN IP.
- **Wi-Fi coverage** must reach the store and shop floor — a site check, not software.

### 8.3 Backups (mandatory before go-live)

| What | How | Retention |
|---|---|---|
| Database | Nightly `pg_dump`, compressed | 30 daily + 12 monthly |
| Attachments folder | Nightly sync | Mirrors DB retention |
| Copies | USB/external drive **and** an off-site cloud folder (e.g. Google Drive via rclone), encrypted | — |
| Check | Backup status shown in Settings; monthly test restore documented in a runbook | — |

### 8.4 Moving to the cloud later

Same Docker images on a cloud VM (or app container + managed PostgreSQL); restore latest DB dump; copy attachments; point DNS at the cloud; remove tunnel. No code changes expected. Note: once in the cloud, shop-floor use depends on the factory's internet.

---

## 9. Approaches considered

| Option | Summary | Decision |
|---|---|---|
| **A. Custom app on local server, cloud-ready (Docker + PostgreSQL)** | Fits the process exactly; same containers move to the cloud | **Chosen by owner** |
| B. Custom app with SQLite on the office PC | Cheapest/simplest, but the cloud move needs a database conversion and a rebuild of the base | Rejected — "later go to cloud" would mean rework |
| C. Self-hosted open-source ERP (e.g. ERPNext) | Ready-made MRP, but owner adapts to its process; heavy for a small team | Rejected — owner wants the app built around their process |
| Cloud-first on free tiers | No hardware, but work stops when internet drops; budget/limits | Rejected — owner wants local until proven |
| Tailscale for remote access | Popular, but free Personal plan is non-commercial only | Rejected in favour of Cloudflare Tunnel |

---

## 10. Build phases

| Phase | Delivers | Done when |
|---|---|---|
| **0. Foundation** | Docker Compose, Caddy HTTPS on LAN, login & roles, audit log, backups | Phone opens the app over Wi-Fi with HTTPS; nightly backup verified by a restore |
| **1. Orders** | Customers, orders, machines, stages, dashboard, machine QR labels | Owner can see every machine and its stage; shop floor moves stages from phone |
| **2. Inventory** | Materials, suppliers, stock movements, Excel/CSV import, bin QR labels, stock count | Store's stock matches a physical count |
| **3. BOMs & planning** | BOM versions, release with impact preview, rework lists, buy suggestions | Planning tests pass; suggestions match a hand-checked example |
| **4. Purchasing** | POs, approval, PDF, goods receipt, part requests | Shortage → PO → receipt → stock closes the loop |
| **5. Insights** | Reports, on-time %, stage durations, supplier lead-time actuals | Owner reviews a month of history from reports |
| **Later** | Cloud move (§8.4); Office/planner role | — |

---

## 11. Open questions (owner to answer)

The owner approved the design without answering these; the defaults below apply until the owner says otherwise. None blocks Phases 0–2.

| # | Question | Default applied | Must be confirmed before |
|---|---|---|---|
| 1 | Are machines built from sub-assemblies, and are some parts made in-house from raw material (bought by kg/m/roll, used by piece/length)? | **Answered 02-Dec-2026 (units): yes, some materials are bought in a different unit than they are used in** → purchase unit + conversion, see §14. Sub-assemblies still on default: single-level BOM of bought parts. | Phase 3 (sub-assemblies) |
| 2 | Language of phone screens for store / shop-floor staff? | **English**, with every UI string in translation files (i18n-ready) so a second language is a translation task, not a rebuild. | Phase 1 go-live |
| 3 | Where is stock / customer / BOM data kept today, and roughly how many parts? | **Generic Excel/CSV import** with downloadable templates for materials, suppliers, customers and BOM lines; validation report before anything is saved. | Phase 2 |

---

## 12. Left to the builder

- ORM, migration tool, auth library (session-based; PIN login for phones acceptable), UI component kit, QR scan and label-print libraries, PDF generation.
- Numbering formats (order no., serial no., PO no.) — configurable in Settings with sensible defaults.
- Date display format (default `dd-MMM-yy`), single currency set in Settings.
- Exact dashboard layout and chart types.
- Caching/recalculation strategy for the planning engine (correctness first; data volumes are small).

## 13. Calls made by the designer (not explicitly decided by the owner)

- Commercial fields on orders limited to order value and advance received; no invoicing.
- One store with bin locations (no multiple warehouses) in v1.
- One material need date per machine (`target_dispatch_date − standard_build_days`).
- Per-machine add-ons allowed without creating a new BOM version.
- Phasing-out parts excluded from purchase suggestions.
- Stock as an append-only ledger.

---

## 14. Phase 2 detailed design — stock and materials (approved by owner 02-Dec-2026)

### 14.1 Units

- Every material has a **stock unit** (how the store counts and issues it) and optionally a **purchase unit** with a fixed conversion: `1 purchase unit = purchase_factor stock units` (e.g. 1 roll = 100 m; 1 kg = 0.264 m of a given angle section; 1 drum = 210 L).
- **Stock is always held in the stock unit.** Receipts may be entered in either unit; the app converts and shows both ("3 roll = 300 m").
- Unit list (fixed in code for now): whole-number units `pcs, set, nos, sheet, length, roll, drum, box, pair`; decimal units (up to 3 places) `m, kg, L, m2`.
- Whole-number stock units only accept whole quantities for every movement; a receipt in a purchase unit that does not convert to a whole number of stock units is refused with a clear message.
- Quantities are exact decimals end to end (never floating point).

### 14.2 Data (additions to §4)

| Table | Key fields |
|---|---|
| `suppliers` | name, contact_person, phone, email, address, lead_time_days, notes, archived |
| `materials` | part_no (unique, upper-case), name, category, stock_unit, purchase_unit?, purchase_factor?, bin_location, min_stock, preferred_supplier_id?, lead_time_days?, status (`active` / `phasing_out` / `obsolete`), notes |
| `people` | name, team?, active, user_id? (unique; set for people who also have a login) |
| `stock_movements` | material_id, qty (signed, stock unit), type (`receipt` / `issue` / `return` / `adjust` / `scrap`), machine_id?, supplier_id?, reference (invoice/challan no.)?, entered_qty + entered_unit (as typed), reason?, reversal_of_id?, **person_id** (taken by / returned by / reported by)?, user_id (entered by), at |

### 14.3 Rules

| Rule | Behaviour |
|---|---|
| Ledger only | Stock on hand = sum of movements. Movements are never edited or deleted; an admin can **reverse** one (creates the opposite movement, reason required, once only). |
| No negative stock | Issue and scrap cannot exceed stock on hand; checked under a lock so two phones cannot both take the last units. Message: "Only 4 m in stock — receive it first, or count the bin." |
| Returns | A return to stock cannot exceed what was issued (net) to that machine. |
| Stock count | Store enters the counted quantity; the difference is recorded as an `adjust` with a reason (reason not needed when the count matches; a zero movement records "count confirmed" and the date). |
| Scrap | Reason required; "reported by" person optional. |
| Who took it (added 02-Dec-2026) | Every **issue** requires **taken by** and every **return** requires **returned by**, picked from the People list (Settings → People: name, team, active). People need not have a login; every login user also appears as a person automatically. Switched-off people cannot be picked but stay in history. Histories show "taken by X · entered by Y"; the office stock history can be filtered by person. |
| Receipts | Supplier optional, reference optional; not linked to purchase orders until Phase 4. |
| Low stock | on hand < min_stock (min_stock > 0, status active). |
| Permissions | STORE: receive, issue, return, count, scrap. SHOP_FLOOR: view stock. ADMIN: everything, plus material/supplier editing, import and reversals. |

### 14.4 Screens

| Where | Screen |
|---|---|
| Phone (store) | Floor home gets a store bar: Scan · Stock · Low stock. Scanning a bin label opens the material: on hand (stock unit and purchase-unit equivalent), bin, and Receive / Issue / Return / Count / Scrap. Issue asks for the machine (pick from list). Machine page shows "Parts issued". |
| Office | Materials list (search, category, low-stock filter), material page (details, edit, stock actions, full ledger with reversal), suppliers list/edit, Excel/CSV import, bin QR label sheet. |
| Dashboard | "Low stock" tile and list. |

### 14.5 Import

- Templates (downloadable .xlsx) for **materials** (including an optional `opening_stock` column) and **suppliers**; .xlsx and .csv accepted.
- Two steps: upload → check report (rows to create / update, every error with its row number) → confirm. If any row has an error nothing is saved.
- Existing part numbers are updated (details only, never stock); opening stock applies to new materials only and is recorded as an `adjust` "Opening stock".

### 14.6 Bin labels

QR payload `<APP_BASE_URL>/b/<part_no>` → opens the material (phone screen for store/shop floor, office page for admin). Label shows part no., name, bin location and stock unit.

---

## 15. Phase 3 detailed design — parts lists, versions, frame builds, buying suggestions (approved by owner 02-Dec-2026)

Owner answers: some units are **built in-house** first (e.g. base frame) — two levels; frames are **sometimes made ahead and kept in stock**; frame builds are recorded in **two steps** (option A).

### 15.1 Materials and parts lists

| Item | Design |
|---|---|
| Material kind | `BOUGHT` (default) or `MADE` (in-house unit, e.g. BF-200 base frame). MADE items use a whole-number stock unit and have `build_days` (build time). |
| Parts list (BOM) | Owned by a **machine model** or a **MADE material**. Lines: material + quantity per unit (valid for the material's stock unit). A model's list may contain BOUGHT and MADE items; a MADE item's list contains BOUGHT items only (two levels, no self-reference). |
| Versions | `DRAFT` → release → `CURRENT`; previous current becomes `OLD`. One draft per owner at a time; a new draft starts as a copy of the current version. Each version has a change note, released by/at. |
| Machines | Every machine is tied to its model's BOM version. New orders take the model's current version. Releasing a model version switches every **undispatched machine of an open order** (also those without a version yet). Dispatched/delivered machines keep theirs. |
| Phasing out | On release, materials dropped from the list and not used by any other current list become `PHASING_OUT` (never suggested for buying). |

### 15.2 Release preview (computed, nothing saved)

Machines switching (not started / in progress) and staying; parts added or increased (with order-by dates from §15.4 run as if released); parts dropped (stock on hand, will be marked phasing out); per in-progress machine: parts issued but no longer needed (**return to store**) and parts newly needed (**fit**). For a MADE item: open builds keep their version; frames in stock remain usable (count shown).

Rework is not stored separately: every machine page shows **needed vs issued** live — "still needed" and "issued but not needed (return)".

### 15.3 Frame builds (two steps)

| Step | Behaviour |
|---|---|
| Start build | `B-0001`: MADE item, quantity (whole), started/taken by (person), uses the item's current version. Issues all components × qty to the build at once; if anything is short, nothing is issued and every shortage is listed. |
| Return leftovers | Back to stock from the build (≤ issued to that build). |
| Finish | Finished quantity (≤ remaining) goes into stock (movement type `BUILT`); partial finishes allowed; build closes when all are finished. "Finish and issue to machine" also issues the frame(s) to a machine (taken by required). |
| Cancel | Admin, reason required; leftovers should be returned first. |
| Permissions | STORE and ADMIN. |

### 15.4 Buying suggestions

1. Demand per undispatched machine of an open order with a version: `BOM qty − net issued to that machine` per line; need date = `target_dispatch_date − model.standard_build_days`.
2. MADE items, in need-date order: covered first by stock, then by open builds' unfinished quantity; uncovered units → **BUILD** row (start-by = earliest uncovered need date − build_days) and are exploded into component demand dated `need date − build_days` using the item's current version. Min stock of MADE items is topped up the same way.
3. BOUGHT items: covered by stock (no purchase orders before Phase 4); `buy = uncovered + min_stock top-up`; order-by = earliest uncovered need date − lead time (material lead time, else preferred supplier's, else 0); **URGENT** when order-by ≤ today; no demand but below minimum → buy to minimum, order-by today. Shows purchase-unit equivalent rounded up ("= 3 length").
4. Each row lists the machines behind it. PHASING_OUT/OBSOLETE items are never suggested; if still needed they are listed as warnings. Machines without a parts list are listed as warnings.
5. Admin only; downloadable as Excel.
