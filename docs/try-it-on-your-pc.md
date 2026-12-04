# Try the app on your own computer

A trial copy runs on one Windows or Mac computer, with sample data so you can click through everything.
It is **not** the factory setup — phones and QR scanning from other devices need the factory server (`docs/runbooks/local-server-setup.md`).

## 1. Install Docker Desktop (one time, about 10 minutes)

Docker Desktop is the free program that runs the app and its database in the background.

1. Download it from https://www.docker.com/products/docker-desktop/ (choose Windows or Mac).
2. Install it with the normal settings and restart the computer if asked.
3. Open **Docker Desktop** and wait until it says it is running.

> Licence: Docker Desktop is free for businesses with fewer than 250 employees **and** under US$10 million yearly revenue (https://docs.docker.com/subscription-billing/desktop-license/).

## 2. Download the app

1. Open https://github.com/vishup1872001-maker/machine-tracker (log in to GitHub).
2. Green **Code** button → **Download ZIP**.
3. Unzip it, for example to `Documents\machine-tracker`.

## 3. Start it

1. Open a terminal **in that folder**:
   - Windows: open the folder in File Explorer, click the address bar, type `powershell`, press Enter.
   - Mac: right-click the folder in Finder → **New Terminal at Folder**.
2. Type this and press Enter (the first start takes 5–10 minutes; later starts take seconds):

```bash
docker compose -f docker-compose.trial.yml up -d --build
```

3. Open **http://localhost:3000** in your browser.

## 4. Log in and try it

| Who | Username | Password / PIN | What to try |
|---|---|---|---|
| Owner (you) | `admin` | `trial-password-1` | Dashboard, Orders, Materials, Settings |
| Shop floor | `ravi` | `4821` | Move a machine to its next stage |
| Store | `sita` | `1234` | Stock → open a material → Receive / Issue / Count |

To see the phone screens on the computer, make the browser window narrow, or open it in a second browser and log in as `ravi` or `sita`.

## 5. Stop, restart, start fresh

| To… | Type |
|---|---|
| Stop it (your trial data is kept) | `docker compose -f docker-compose.trial.yml down` |
| Start again | `docker compose -f docker-compose.trial.yml up -d` |
| Delete **all** trial data and start fresh | `docker compose -f docker-compose.trial.yml down -v` then the start command |

Optional, before starting: set your time zone (default UTC) and/or start without sample data — Windows PowerShell:

```bash
$env:FACTORY_TZ="Asia/Kolkata"; $env:DEMO_DATA="0"; docker compose -f docker-compose.trial.yml up -d --build
```

Mac: `FACTORY_TZ=Asia/Kolkata DEMO_DATA=0 docker compose -f docker-compose.trial.yml up -d --build`

## If something goes wrong

| Problem | Fix |
|---|---|
| `docker` is not recognised | Docker Desktop isn't installed or not running — open it and wait. |
| Page doesn't open | Wait a minute after starting (first start sets up the database), then refresh. |
| "port is already allocated" | Something else uses port 3000 — close it, or restart the computer. |
| Want to see what it's doing | `docker compose -f docker-compose.trial.yml logs app` |
