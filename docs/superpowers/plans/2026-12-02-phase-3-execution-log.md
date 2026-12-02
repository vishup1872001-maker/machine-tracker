# Phase 3 execution log (decisions, rulings and review outcome)

Spec: docs/superpowers/specs/2026-12-01-machine-order-material-tracking-design.md §15

# SDD ledger — plan: /home/user/machine-tracker/docs/superpowers/plans/2026-12-02-phase-3-boms-builds-planning.md

Spec: docs/superpowers/specs/2026-12-01-machine-order-material-tracking-design.md §15 (reachable)

## Pre-flight
| Consumer | Producer | Interface | Finding |
|---|---|---|---|
| Task 2 | Task 1 | BomVersion/BomLine, Material.kind | OK |
| Task 3 | Task 2 | getVersion, currentVersionId | OK |
| Task 3 | Task 5 | computePlan for preview order-by dates | Plan allows Task 3 to ship without dates; Task 5 wires them — ruling recorded when done |
| Task 4 | Phase 2 stock.service | material locking, onHand | needs multi-material lock helper (sorted ids) — Task 4 adds it |
| Task 5 | Tasks 2–4 | versions, builds, issued per machine | OK |
| Task 6 | Tasks 2–5 | all services | OK |

Ruling: harness todos not used; ledger is the record — cost: none.
Task 1: complete (commits d7f8311..11f6c4e, tests: npx vitest run →    Duration  85.48s (tests 96%, import 3%, transform 1%))
Task 2: complete (commits 11f6c4e..c8748ed, tests: npx vitest run →    Duration  89.42s (tests 96%, import 3%))
Task 3: Ruling: rework is computed live (no rework table) — preview lists per in-progress machine "return to store" (issued > new need) and "to fit" (new or increased lines vs the old version); machine pages show needed vs issued (Task 5) — matches spec §15.2 — cost: none.
Task 3: Ruling: releasing an empty list is refused (empty_bom); "in progress" = machine holds any issued material — cost: none.
Task 3: Ruling: preview ships without order-by dates; Task 5 wires them (as the plan allows) — cost: none.
Task 3: note — first task-done ran after a failed typecheck (commit skipped); bogus line removed, re-done below.
Task 3: complete (commits c8748ed..1404440, tests: npx vitest run →    Duration  95.68s (tests 96%, import 3%))
Task 3: note — commit 1404440 still had a TS error (implicit any loop in release preview); fixed in the next commit with an explicit helper; tests green throughout. Rule for the rest of Phase 3: never commit without "typecheck → 0".
Task 4: Ruling: build quantity is a whole number 1–100 per build — cost: very large batches need two builds.
Task 4: Ruling: returns of leftovers are allowed on open, done or cancelled builds (leftovers often come back after finishing) — cost: none.
Task 4: Ruling: added guard — movements linked to a build can't be reversed with Phase 2's Reverse (code build_movement); use return-to-build or cancel — test added — cost: a wrongly finished quantity has no undo yet (deferred).
Task 4: Ruling: stock.service now exports assertPerson/assertMachineOpen/record/insufficient and a lockMaterials(tx, ids) helper locking in sorted id order (deadlock-safe with concurrent multi-material builds) — cost: none.
Task 4: complete (commits 1404440..30a7fd3, tests: npx vitest run →    Duration  98.48s (tests 97%, import 3%))
Task 5: Ruling: rows list only the machines whose need is still uncovered (not every machine using the part); need = total demand, have = on hand — cost: none.
Task 5: Ruling: min-stock top-up of a MADE item is exploded into component demand dated today + build days; top-up demand never names a machine — cost: none.
Task 5: Ruling: purchase-unit quantity rounds up to whole for whole purchase units (length, roll…), to 3 decimals up for decimal ones (kg) — cost: none.
Task 5: Ruling: rows sorted urgent first, then by date, then part no. — cost: none.
Task 5: Ruling: previewRelease(actor, draftId, today?) now runs the plan with a version override and adds by/urgent to added parts (wires Task 3's deferred dates) — cost: none.
Task 5: complete (commits 30a7fd3..979c1d3, tests: npx vitest run →    Duration  104.70s (tests 96%, import 3%))
Task 6: Ruling: machine page "Parts issued" section becomes "Parts for this machine" (needed / issued / still needed / return to store) keeping data-testid parts-issued; without a parts list it shows issued parts only — cost: none.
Task 6: Ruling: office nav gains Buying and Builds; build detail page lives under /floor/builds/[id] for every role (admin links there too) — cost: none.
Task 6: Ruling: Phase 2 e2e bin-label test updated (seed now has 4 materials) — cost: none.
Task 6: Ruling: e2e written before screens but not run red first; mutation check — finishBuildAction ignoring the machine made the build test fail at "issued to M200-0001" (a first mutation renaming the field only failed on a missing selector, which proves less) — cost: other new e2e not individually mutation-checked.
Task 6: e2e 25/25; vitest all green; build warning-free.
Task 6: complete (commits 979c1d3..cb22e32, tests: npx vitest run →    Duration  103.20s (tests 97%, import 2%))
Task 7: complete (commits cb22e32..10da787, tests: npx vitest run →    Duration  106.15s (tests 97%, import 3%))

## Final review (fresh reviewer subagent) — verdict "With fixes": 0 Critical, 2 Important, 11 Minor
Final: fixed I-1 deleting/editing a draft while it was being released could delete the released list (machines left with no list) — draft edits lock the version row before checking it is a draft; release locks the draft row too — "deleting a draft while it is being released never deletes a released list" RED→GREEN (forced interleaving: an outside connection holds a lock so the two steps always overlap).
Final: fixed I-2 an order saved during a release kept its machines on the old list — order creation takes a share lock on the model before reading its current list — "an order created during a release ends up on the released version" RED→GREEN.
Final: Ruling: re-graded reviewer Minor "frame release vs build start deadlock / old version" to Important (a build could fail with a raw database error or use the old list) — fixed: build start locks the item row first, then reads its list, then locks the parts — "a frame release and a frame build at the same moment both finish (no deadlock)" RED→GREEN — cost: none.
Final: Ruling: re-graded reviewer Minor "cancel while finishing turns a DONE build into CANCELLED" to Important (wrong record of frames made) — fixed: cancel locks the build row — "cancelling a build while it is being finished never turns a finished build into cancelled" RED→GREEN — cost: none.
Final: Ruling: re-graded reviewer Minor "a part dropped in v2 and put back in v3 stays phasing out (never suggested for buying)" to Important — fixed: release makes newly added phasing-out parts active again; preview marks them "was phasing out — will be active again" — release test RED→GREEN. Only parts newly added to the list are reactivated (a part an admin marked phasing out by hand while still in the list stays as set) — cost: none.
Final: race tests run 5× in a row, all green.
Final: suite after fix pass — vitest 208/208, e2e 25/25, typecheck clean.
Final: minor (deferred): two model releases at once can miss a phase-out or deadlock on dropped parts (sort the ids before updating).
Final: minor (deferred): re-opening a cancelled order keeps its machines on the version they had.
Final: minor (deferred): hard-coded "in-house" and "All" strings not in en.json.
Final: minor (deferred): release preview "staying" count includes machines of cancelled/completed orders.
Final: minor (deferred): plan warnings can name "min stock" pseudo-machines.
Final: minor (deferred): stock history doesn't show the build no.
Final: minor (deferred): a material's unit can still be changed while it is in a parts list.
Final: minor (deferred): display uses Number() for excess; "Parts issued" header text reused; `as never` cast in returnFromBuild.
Final: minor (deferred): reviewer suggestions — database-level one-CURRENT/one-DRAFT-per-owner indexes; turn deadlock/serialization errors into "busy, try again".
