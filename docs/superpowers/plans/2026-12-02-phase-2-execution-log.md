# Phase 2 execution log (decisions, rulings and review outcome)

Spec: docs/superpowers/specs/2026-12-01-machine-order-material-tracking-design.md §14 (reachable)

## Pre-flight
| Consumer | Producer | Interface | Finding |
|---|---|---|---|
| Task 3 | Task 2 | Person/Supplier/Material models, factories | OK |
| Task 4 | Task 1 | toStockQty, assertQtyForUnit, parseQty | OK |
| Task 4 | Task 2/3 | StockMovement.personId, Person.active | OK |
| Task 5 | Task 3/4 | listMaterials, getMaterial, stock actions, listMovements(personId), issuedToMachine, listPeople | OK — issuedToMachine rows should also carry last person; Task 5 ruling if needed |
| Task 6 | Task 3 | MaterialInput/SupplierInput reused by import | OK |

Ruling: harness todos not used; ledger is the record — cost: none.
Task 1: complete (commits 7292ddd..f11f3b4, tests: npx vitest run →    Duration  54.22s (tests 97%, import 2%))
Task 2: Ruling: migration back-fills one Person per existing User (id "p_<userId>") so login users appear in the People list immediately — cost: none.
Task 2: complete (commits f11f3b4..7155434, tests: npx vitest run →    Duration  53.88s (tests 96%, import 3%, transform 1%))
Task 3: Ruling: createUser now also creates the linked Person in the same transaction (spec §14.3 "every login user also appears") — cost: none.
Task 3: Ruling: People live under Settings → People; suppliers/materials readable by every role (phone screens need them), writable by ADMIN — cost: none.
Task 3: Ruling: material page edit form is collapsed in a <details>; stock actions + history come in Task 5 — cost: none.
Task 3: Ruling: added formatQty (src/lib/format.ts) with test — cost: none.
Task 3: Ruling: fixed a pre-existing Phase 1 build warning — attachments.service path.join on an env path made Next trace the whole project into the standalone server (bigger image); added /*turbopackIgnore: true*/ per Next docs; build now warning-free, attachment tests 6/6 — cost: none.
Task 3: complete (commits 7155434..7efd35f, tests: npx vitest run →    Duration  63.51s (tests 96%, import 3%, transform 1%))
Task 4: Ruling: a reversal copies the original's type, machine and person (so per-machine and per-person totals net out) and cannot itself be reversed (cannot_reverse_reversal) — cost: none.
Task 4: Ruling: issuedToMachine also returns `takenBy` names (for "Parts issued · Ramesh" in Task 5) — additive — cost: none.
Task 4: Ruling: counts may be 0 (empty bin) but not negative; equal count writes a 0 ADJUST "count confirmed" — cost: none.
Task 4: complete (commits 7efd35f..e03ee4b, tests: npx vitest run →    Duration  75.79s (tests 96%, import 3%, transform 1%))
Task 4: note — Task 4 commit e03ee4b had a TypeScript error (record() param type demanded userId); fixed in the next commit; tests were green throughout. Typecheck is now chained with && before every commit.
Task 5: Ruling: FormError now falls back to the server's own message when no translation key exists, so dynamic errors keep their numbers ("Only 4 m in stock…", "Only 3 m was issued to this machine") — those messages are English-only for now — cost: second language needs these codes translated with parameters.
Task 5: Ruling: per-form translation namespaces (stock.issueForm / returnForm / countForm / scrapForm / reverseForm) so the same error code reads right per action ("Choose who took it." vs "Choose who returned it.") — cost: none.
Task 5: Ruling: all stock form fields are controlled and cleared only on success (Phase 1 lesson: React resets uncontrolled fields after each action) — cost: none.
Task 5: Ruling: Return only offers open machines that currently hold this material (with the held quantity in the label) — cost: none.
Task 5: Ruling: office stock tests run at desktop size (test.use viewport 1280×800); history table wrapped in overflow-x-auto for small screens — cost: none.
Task 5: Ruling: shared stock-view loader (src/server/stock/stock-view.ts) + onHandText "287.5 m (= 2.875 roll)" with test — cost: none.
Task 5: Ruling: e2e stock tests were written before the screens but not run red first; compensated with a mutation check over the whole file — canMove=true made "shop floor … cannot move stock" fail at the Issue-button assertion — cost: other e2e not individually mutation-checked.
Task 5: e2e result 20/20 (12 Phase 1 + 8 stock); vitest 150/150; build warning-free.
Task 5: complete (commits e03ee4b..e0284db, tests: npx vitest run →    Duration  71.88s (tests 97%, import 2%, transform 1%))
Task 6: Ruling: upload/check/import go through a route handler (POST /api/import) called with fetch, not a form server action — the browser keeps the chosen File between "Check" and "Import" (React would reset an uncontrolled file input after an action) — cost: none.
Task 6: Ruling: re-import preserves an existing material's status (template has no status column) and refuses a stock-unit change once stock has moved — cost: none.
Task 6: Ruling: opening_stock of 0 on a new material is accepted and records nothing; for existing materials opening_stock is silently ignored (spec: "never stock") — cost: an admin may expect a warning.
Task 6: Ruling: exceljs pinned exactly at 4.4.0 — cost: none.
Task 6: e2e 21/21 (adds import: bad rows listed with row number, good file imports with opening stock, template downloads).
Task 6: complete (commits e0284db..8f7a62e, tests: npx vitest run →    Duration  78.98s (tests 96%, import 3%, transform 1%))
Task 7: complete (commits 8f7a62e..d6a11a7, tests: npx vitest run →    Duration  80.69s (tests 96%, import 3%, transform 1%))

## Final review (fresh reviewer subagent, opus) — verdict "With fixes": 0 Critical, 3 Important, 16 Minor
Final: fixed I-1 re-import with fewer columns wiped purchase unit/bin/supplier/notes — "re-importing a sheet with fewer columns leaves the missing details unchanged" + "unknown headers and missing required columns are file-level errors" RED→GREEN.
Final: fixed I-2 CSV turned part no. 00123 into 123 — "CSV keeps values as typed" RED→GREEN (exceljs csv map: identity).
Final: fixed I-3 reversing a partly-returned issue created phantom stock — "an issue that was partly returned cannot be reversed until the return is reversed" RED→GREEN (reverse_return_first).
Final: Ruling: re-graded reviewer Minor "raw machine_not_found on the phone" to Important (daily on phones) — fixed: "a missing machine or supplier gives a plain message, not a code" RED→GREEN; machine select is required in the form — cost: none.
Final: Ruling: re-graded reviewer Minor "parseQty strips every comma (12,5 → 125)" to Important (silent 10× stock error) — fixed in parseQty and material min stock/conversion: units + materials comma tests RED→GREEN; Indian (1,00,000) and Western (100,000) grouping still accepted, leading-zero groups (0,264) refused — cost: none.
Final: Ruling: re-graded reviewer Minor "import report shows only first problem, with internal names" to Important (spec §14.5 "every error") — fixed with the I-1 change: "a row with several problems lists them all, using the sheet's column names" RED→GREEN — cost: none.
Final: suite after fix pass — vitest 166/166, e2e 21/21, typecheck clean, build warning-free.
Final: Ruling: OFFICE role excluded from stock reads; /b/ login without return URL; returns from dispatched machines allowed server-side; xlsx zip-bomb (admin-only upload); same-site CSRF (SameSite=Lax LAN); non-UTF-8/semicolon CSV; per-receipt rounding; duplicate person names; Phase 1 form resets; 5,000-material page size — all set aside as reviewer suggested (out of spec / trusted admin / small-factory scale) — cost: low.
Final: minor (deferred): no upper bound on quantities — huge numbers give a generic error (Decimal overflow).
Final: minor (deferred): issue does not lock the machine row, so an issue racing a dispatch could slip through.
Final: minor (deferred): stock-unit change check in updateMaterial / import runs without the material lock.
Final: minor (deferred): opening_stock on existing materials is ignored without an info line in the report.
Final: minor (deferred): fresh-install seed admin has no Person; deactivating a user doesn't switch off their Person.
Final: minor (deferred): MaterialForm comment overstates which fields survive a rejected save (only units/factor are controlled).
Final: minor (deferred): material history capped at 200 rows without a "showing latest 200" note.
Final: minor (deferred): "Last counted" also counts Opening stock / reversal adjusts.
Final: minor (deferred): Reverse is offered on zero-quantity "count confirmed" rows.
Final: minor (deferred): ImportForm shows nothing if the server returns non-JSON (proxy 413 / HTML 500).
Final: minor (deferred): formatQty uses Number() (display only; exact to ~15 digits).
Final: minor (deferred): setup runbook step 7 reads like a menu path; import is a button on the Materials page.
