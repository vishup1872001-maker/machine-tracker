# Machine Tracker

Machine order tracking (order → delivery, stage by stage) and stock & materials for a machine-building workshop.
Office screens for the owner, phone screens for store and shop floor, QR labels for machines and bins.

| I want to… | Read |
|---|---|
| Try it on my own computer | [docs/try-it-on-your-pc.md](docs/try-it-on-your-pc.md) |
| Install it on the factory server | [docs/runbooks/local-server-setup.md](docs/runbooks/local-server-setup.md) |
| Teach the store staff | [docs/runbooks/store-guide.md](docs/runbooks/store-guide.md) |
| Back up / restore | [docs/runbooks/backup-restore.md](docs/runbooks/backup-restore.md) |
| Understand the design | [docs/superpowers/specs/](docs/superpowers/specs/) |

Developers: `npm test` (server tests, needs `docker compose up -d db db-test`), `npm run test:e2e` (browser tests), `npm run typecheck`.
