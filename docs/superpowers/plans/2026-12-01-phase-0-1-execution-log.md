# Phase 0–1 execution log (decisions, rulings and review outcome)

Spec: docs/superpowers/specs/2026-12-01-machine-order-material-tracking-design.md (reachable)

## Pre-flight
| Consumer | Producer | Interface | Finding |
|---|---|---|---|
| Task 7 | Task 5 | nextOrderNo(tx, date: Date), nextSerialNo(tx, modelCode) | OK — Task 7 parses orderDate string to Date before calling |
| Task 7 | Task 4 | audit(tx, entry), redactOrder(order, role) | OK |
| Task 8 | Task 7 | order status COMPLETED set when all machines delivered | OK — Task 8 owns the transition, Task 7 states it |
| Task 9 | Task 8 | isLate(m, today) | OK |
| Task 11 | Task 8/10/4 | moveStage({expectedFromStageId}), saveAttachment, redactMachine | OK |

Ruling: Docker daemon started inside the session container; dev/test Postgres run as docker containers (postgres:16-alpine) — matches plan — cost if wrong: none.
Ruling: Harness todos not used; this ledger is the progress record — cost if wrong: none.
Task 1: Ruling: Next.js installed is 16.x — `middleware.ts` is deprecated/renamed to `proxy.ts`; Task 3 will create `src/proxy.ts` instead of `src/middleware.ts`; params/cookies are async — cost if wrong: none (documented in node_modules/next/dist/docs).
Task 1: Ruling: Prisma pinned to 7.10.1 (npm "latest" tag is 8.0.0-rc — a release candidate). Prisma 7 requires prisma.config.ts + driver adapter (@prisma/adapter-pg); client generated to src/generated/prisma (git-ignored, `postinstall: prisma generate`) — cost if wrong: later upgrade to 8 needs a migration pass.
Task 1: Ruling: @types/node raised to 22 (vitest peer requirement; runtime is Node 22) — cost: none.
Task 1: Ruling: fail-fast env check implemented in src/server/env.ts + src/instrumentation.ts, with tests/server/env.test.ts (proved failing against a stub, then passing) — beyond plan wording, satisfies Step 4 — cost: none.
Task 1: Ruling: in this sandbox, docker build needs proxy+CA; verified with a session-only Dockerfile variant (/tmp) — committed Dockerfile is the plain one for the factory server. Step 5 verified via `docker run` of the built image: /api/health → {"status":"ok","db":"ok"}; missing FACTORY_TZ → refuses to start — cost if wrong: plain Dockerfile untested outside sandbox until first factory build.
Task 1: complete (commits 216a8cd..e235493, tests: npx vitest run →    Duration  1.22s (tests 47%, import 22%, transform 21%, setup 7%, worker 3%))
Task 2: Ruling: stage `sequence` seeded as 10,20,…,110 (gaps) so admins can insert stages without renumbering; order is what the spec fixes — cost: none.
Task 2: Ruling: `currency` setting seeded empty (from optional SEED_CURRENCY) rather than guessing a country; admin sets it in Settings; amounts show without symbol until then — cost: cosmetic.
Task 2: Ruling: Prisma 7 `migrate dev` no longer runs `generate`; run `npx prisma generate` after schema changes (postinstall covers fresh installs) — cost: none.
Task 2: complete (commits e235493..5f01307, tests: npx vitest run →    Duration  2.50s (tests 87%, import 8%, transform 3%, setup 2%, worker 1%))
Task 3: Ruling: plan had no task creating non-admin users, but spec §3/§7.1 needs "Users & roles" in Settings and Task 11 e2e needs a floor user — added src/server/auth/users.ts (createUser/setUserActive/resetSecret/listUsers, secret rules enforced) + Settings → Users page, tested in auth.test.ts — cost if wrong: none (spec requires it).
Task 3: Ruling: `audit()` (Task 4's file) created now because createUser must be audited; Task 4 adds its dedicated tests — cost: none.
Task 3: Ruling: login/getSessionUser take optional `now: Date` (default new Date()) for deterministic lockout/expiry tests — additive to plan signature — cost: none.
Task 3: Ruling: session cookie holds a random token; DB stores only its SHA-256 (DB leak ≠ live sessions); deactivating a user or resetting the secret kills their sessions — stricter than plan — cost: none.
Task 3: Ruling: `currentUser()`/`pageUser()` live in src/server/auth/current.ts (not session.ts) so session.ts stays free of next/headers and unit-testable; `src/proxy.ts` (Next 16) instead of middleware.ts — cost: none.
Task 3: Ruling: service functions take `actor: SessionUser | null` so requireRole raises 401 for signed-out callers — cost: none.
Task 3: Ruling: next-intl wired up now (not Task 11) so every page uses en.json from the start (Global Constraint) — cost: none.
Task 3: Ruling: Next "cacheComponents" left off (all pages per-user dynamic); Google fonts removed (offline-safe build, system fonts) — cost: none.
Task 3: Ruling: browser smoke found a real bug — React 19 resets the form after a failed login, clearing the username; fixed by returning username in action state. Not unit-testable; e2e check added to Task 11 list — cost: none.
Task 3: complete (commits 5f01307..61ab81c, tests: npx vitest run →    Duration  13.76s (tests 98%, import 1%, transform 1%))
Task 4: Ruling: audit tests passed on first run because audit() was built in Task 3; proved they detect a no-op audit (2 failed against a stub) before restoring — cost: none.
Task 4: Ruling: redactOrder/redactMachine return type `T` (fields removed at runtime) rather than the plan's union, to keep call sites simple; tests assert absence at runtime — cost if wrong: a component reading `orderValue` gets undefined (blank, never a leak).
Task 4: note — a premature completion line (empty commit range, tsc had failed) was removed and the task re-completed below.
Task 4: complete (commits 61ab81c..b525d1c, tests: npx vitest run →    Duration  15.05s (tests 97%, import 2%, transform 1%))
Task 5: Ruling: one counter row per year (`order:2026`) instead of resetting a single counter — a back-dated order entered after New Year would otherwise restart the old year at 0001 and duplicate numbers; test added — cost: none.
Task 5: Ruling: serial sequence keyed by the cleaned prefix (`serial:M200`), so codes "M-200" and "M200" share one sequence (still unique); serials grow past 9999 as M200-10000 — cost: none.
Task 5: Ruling: order year = UTC year of the date-only orderDate (stored as UTC midnight), not FACTORY_TZ conversion, which would shift dates for negative-offset zones — cost: none.
Task 5: complete (commits b525d1c..a7e255c, tests: npx vitest run →    Duration  15.88s (tests 97%, import 2%))
Task 6: Ruling: model codes stored upper-case, so the unique index gives case-insensitive uniqueness; duplicate → ValidationError("code_taken") — cost: none.
Task 6: Ruling: no delete for customers at all (archive/restore only) — spec keeps full history — cost: none.
Task 6: Ruling: `typecheck` script now runs `next typegen` first (Next 16 PageProps route types) — cost: none.
Task 6: complete (commits a7e255c..b8b5b66, tests: npx vitest run →    Duration  18.84s (tests 97%, import 2%))
Task 7: Ruling: added validations beyond plan — archived customer → "customer_archived", inactive model → "model_inactive", money must be a non-negative amount (commas stripped in the form so "7,50,000" works), max 20 lines per order — cost: none.
Task 7: Ruling: services return plain DTOs (dates "yyyy-mm-dd", Decimals as strings) so pages/client components never receive Prisma Decimal objects — cost: none.
Task 7: Ruling: added src/server/dates.ts (parseDateOnly/toDateOnly/todayInFactory), src/lib/format.ts (dd-MMM-yy, money with currency) and src/server/settings.ts, each with tests — cost: none.
Task 7: Ruling: getOrder/listOrders callable by STORE/SHOP_FLOOR (redacted) for later floor screens; the office /orders pages remain ADMIN-only via layout — cost: none.
Task 7: complete (commits b8b5b66..dd019e4, tests: npx vitest run →    Duration  24.41s (tests 96%, import 3%))
Task 8: Ruling: moving to an inactive stage or to the current stage is rejected (ValidationError); admin moving straight to Delivered also stamps dispatchedAt — cost: none.
Task 8: Ruling: moving back below Delivered clears deliveredAt and reopens a COMPLETED order (CANCELLED orders untouched) — plan only stated the forward case — cost: none.
Task 8: Ruling: stages are never deleted (history references them); updateStages requires every existing stage in the list, enforces Dispatched < Delivered, at least one active stage before Dispatched, unique names/positions — cost: none.
Task 8: Ruling: stage settings save redirects to ?saved=1 so the confirmation survives the form re-mount — cost: none.
Task 8: Ruling: "Late" badge shown on order detail now (uses isLate + todayInFactory); dashboard list comes in Task 9 — cost: none.
Task 8: complete (commits dd019e4..47462b0, tests: npx vitest run →    Duration  30.36s (tests 97%, import 2%))
Task 9: Ruling: pipeline shows stages before Delivered (Dispatched included — machines in transit), inactive stages only if they still hold machines; dueThisWeek = target in [today, today+7) and not dispatched; late list capped at 200 rows — cost: none.
Task 9: Ruling: pipeline drawn as single-hue horizontal bars with the count as text beside each (dataviz: one series → no legend, title names it; value text in text ink; per-row title tooltip) — cost: none.
Task 9: complete (commits 47462b0..35278ac, tests: npx vitest run →    Duration  31.22s (tests 97%, import 2%))
Task 10: Ruling: Next 16 proxy buffers request bodies and silently TRUNCATES above 10 MB (experimental.proxyClientMaxBodySize). Set to 12mb, plus a Content-Length pre-check (>10.5 MB → 413 file_too_large) and unreadable multipart → file_too_large, so oversize uploads are rejected clearly, never corrupted — cost: none.
Task 10: Ruling: readAttachment returns { meta, fullPath } (route streams it) instead of a ReadableStream — easier to test, same behaviour — cost: none.
Task 10: Ruling: STORE may attach to MACHINE and PO (receiving photos later); empty files rejected as file_type; owner (order/machine) must exist (404) — cost: none.
Task 10: Ruling: order detail page gets a Photos & files section now (ADMIN); machine photos appear on the floor screen in Task 11. Browser check: 36 MB 4000×3000 PNG → stored 2000×1500 JPEG 1.3 MB; 11 MB PDF → "larger than 10 MB"; direct oversize POST → 413 — cost: none.
Task 10: complete (commits 35278ac..9675210, tests: npx vitest run →    Duration  34.57s (tests 97%, import 2%))
Task 11: Ruling: floor home lists ALL undispatched machines grouped by stage (plan: Fabrication..Ready for dispatch by name) — stage names are admin-editable, so a name-bounded range would silently break after a rename; shop floor also benefits from seeing what is coming — cost if wrong: longer list on the phone.
Task 11: Ruling: unknown serial on /m/:serial redirects to the scan page with a clear "No machine with serial …" message (route handlers can't render a 404 page) plus a manual serial-entry box as camera fallback — cost: none.
Task 11: Ruling: shop floor visiting /orders/:id is redirected to /floor (pageUser) instead of a 403 page — no order data rendered either way; e2e asserts it — cost: none.
Task 11: Ruling: STORE sees floor screens read-only (no Move button) and can add machine photos — cost: none.
Task 11: Ruling: e2e tests (tests/e2e, Pixel 7, `npm run test:e2e`) run against TEST_DATABASE_URL with their own seed; optional PW_CHROMIUM_PATH env lets them use a preinstalled Chromium (this sandbox) — cost: none.
Task 11: Ruling: UI screens were written before their e2e tests (not strict TDD); compensated with a mutation check — making Move visible to STORE made "store user … has no Move button" fail — cost: other e2e tests not individually mutation-checked.
Task 11: e2e result: 7/7 passed (wrong-PIN keeps username, move Fabrication→Assembly, double-tap moves one stage, no order value for shop floor, QR link + unknown serial, store read-only, admin label sheet).
Task 11: complete (commits 9675210..8620bb5, tests: npx vitest run →    Duration  35.54s (tests 97%, import 2%))
Task 12: Ruling: app container runs `prisma migrate deploy && tsx prisma/seed.ts && node server.js` on start (idempotent), so first start creates schema, stages and first admin; Dockerfile now copies src + tsconfig into the run image for the seed — cost: slightly larger image.
Task 12: Ruling: Caddy request_body max 12MB matches the app's proxyClientMaxBodySize; fallback Caddyfile.internal (tls internal) selectable via CADDYFILE env; cloudflared under compose profile "remote" — cost: none.
Task 12: Ruling: Step 4 verified only partially in the sandbox (no real domain, Cloudflare token or phone camera): prod stack (db+app+caddy, Caddyfile.internal) built and started — migrations + seed ran, https://localhost:8443/api/health → db ok; Pixel 7 browser over HTTPS: login works, mt_session cookie Secure+HttpOnly, window.isSecureContext true, getUserMedia present. Real-certificate DNS challenge, camera scanning of a printed label and "internet unplugged" test are on the site checklist in docs/runbooks/local-server-setup.md §6 — cost if wrong: discovered at install, not now.
Task 12: Ruling: Caddy+Cloudflare module image built here only via a session proxy/CA variant (Docker Hub rate-limited 429 at times); committed caddy/Dockerfile is the plain one — cost: plain build untested outside sandbox.
Task 12: complete (commits 8620bb5..915cd77, tests: npx vitest run →    Duration  37.53s (tests 97%, import 3%))
Task 13: Ruling: "keep newest 30 daily" = the 30 newest existing backups (count), not a 30-day calendar window — if backups silently stop, a window rule would prune the last good copies; test added — cost: none.
Task 13: Ruling: added src/server/backup/status.ts (+4 tests): banner only when BACKUP_DIR is set (prod compose sets it); failed runs keep lastSuccessAt; corrupt status file → stale, never throws — cost: none.
Task 13: Ruling: backup.sh/restore.sh paths overridable (BACKUP_ROOT, ATTACHMENTS_SRC, RETENTION_SCRIPT; container defaults unchanged); failed runs remove .tmp files — cost: none.
Task 13: Ruling: backup image could NOT be built in this sandbox (dl-cdn.alpinelinux.org blocked by session network policy, 403). Verified instead on the host against the dev DB: backup with 45 pre-existing dumps → kept 32 (30 newest + Oct/Nov month-firsts); orders truncated to 0 → restore.sh → 1 order / 3 machines back; wrong password → status ok:false "pg_dump failed" with previous lastSuccessAt, no .tmp left; Settings → Backup and dashboard banner checked in browser — cost if wrong: image build issue found at install (site checklist).
Task 13: Ruling: encryption of off-site copies via an rclone "crypt" remote configured by the owner (runbook), not built into the script — cost: owner must keep the crypt password safe.
Task 13: complete (commits 915cd77..491d851, tests: npx vitest run →    Duration  36.14s (tests 97%, import 2%))

## Final review (fresh reviewer subagent, opus) — verdict "With fixes": 0 Critical, 8 Important, 15 Minor
Final: fixed I-4 .env.example untracked / artifacts committed / data+backups not ignored (scaffold .gitignore had overwritten ours in Task 1) — verified with git ls-files (no code test possible).
Final: fixed I-8 seed admin username not lower-cased — "stores the seed admin username lower-cased and trimmed" RED→GREEN.
Final: fixed I-7 timestamps shown as UTC date — "formatTimestamp shows the factory's local date and time" RED→GREEN; applied to attachments, floor history, backup page.
Final: fixed I-1 lockout bypass by parallel requests — "20 wrong PINs sent in parallel still lock the account" RED→GREEN (attempt reserved atomically before bcrypt; success only if not locked meanwhile).
Final: fixed I-2 order completion race — "last machines delivered at the same moment still complete the order (10 runs)" RED→GREEN (order row locked after machine row; fixed lock order, no deadlock).
Final: fixed I-3 rclone sync could wipe off-site history when the drive is unmounted — "refuses to run when the backup drive marker is missing" + "caps off-site deletions" RED→GREEN (.backup-target marker, --max-delete 20; runbook updated).
Final: fixed I-5 move feedback lost + no admin correction — e2e "after a move the phone says where the machine went", "two phones: the second one is told…", "admin can correct a stage, but only with a note" RED→GREEN; also found & fixed: admin form lost the chosen stage after a validation error (controlled fields).
Final: fixed I-6 orders not editable/cancellable — order-edit.test.ts (4) + e2e "admin records a later advance, then cancels and reopens" RED→GREEN; cancelled orders' machines excluded from floor list/dashboard and cannot be moved.
Final: suite after fix pass — vitest 107/107, e2e 12/12, typecheck clean.
Final: Ruling: Task 2 ruling text "admin sets currency in Settings" was wrong — no settings form exists yet (reviewer Minor-2); left as deferred minor; currency comes from SEED_CURRENCY on first start — cost: changing it later needs a small settings page.
Final: minor (deferred): M1 getOrder returns notes/customer phone to STORE/SHOP_FLOOR (no route exposes it today).
Final: minor (deferred): M2 no Settings form for currency/company name.
Final: minor (deferred): M3 web manifest has no icons (Android won't offer "Install app").
Final: minor (deferred): M4 SESSION_SECRET required but unused.
Final: minor (deferred): M6 void server actions (target date, toggle user, archive) show Next's error page on bad input; no error.tsx.
Final: minor (deferred): M7 service doesn't stop an admin deactivating themselves / the last admin (UI hides the button).
Final: minor (deferred): M8 PO/BOM_VERSION attachments not owner-checked; file written before DB row (orphan on insert failure).
Final: minor (deferred): M9 retention pipe hides node errors; off-site failure not on dashboard banner; backup.log never rotated.
Final: minor (deferred): M10 pure-JS bcrypt cost 12 is CPU-heavy under bursts; unknown usernames skip bcrypt (timing reveals usernames).
Final: minor (deferred): M11 reordering a stage holding machines across Dispatched/Delivered leaves dispatchedAt inconsistent.
Final: minor (deferred): M12 1000-machine order ~2.8 s vs Prisma 5 s interactive-transaction timeout on slow hardware.
Final: minor (deferred): M13 /m/[serial] decodeURIComponent on malformed % could 500.
Final: minor (deferred): M14 expired sessions never purged; logins/lockouts not audited.
Final: minor (deferred): M15 photo upload has no timeout/progress on weak Wi-Fi.
Final: minor (deferred): M5 (MoveButton showing raw English server message) — FIXED incidentally by I-5 (now mapped via en.json).
Final: Ruling: materials/BOMs/stock/POs/planning, reports, office machine-detail parts view — later phase plans, as designed — cost: none.
Final: Ruling: configurable numbering formats (spec §12) not built; formats are fixed ORD-YYYY-NNNN / MODEL-NNNN — cost: small settings task later if the owner wants another format.
Final: Ruling: real certificate, camera scan of a printed label, internet-unplugged test, and building all three images on the server stay on the site checklist (local-server-setup.md §6) — cost: issues surface at install.
Final: Ruling: Indian digit grouping (7,50,000) in displayed amounts not done; input accepts it — cost: cosmetic.
Final: Ruling: no HSTS/security headers, images run as root — LAN app behind Cloudflare Access; revisit at cloud move — cost: low.
Final: Ruling: absolute 30-day floor sessions (no sliding renewal) kept as planned — cost: staff re-enter PIN monthly.
