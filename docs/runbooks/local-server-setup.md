# Runbook — Factory server setup

Audience: whoever installs the app at the factory (owner or a local IT person).
Result: staff phones open `https://<APP_DOMAIN>` over the factory Wi-Fi with a valid certificate; the app keeps working when the internet is down.

## 1. What you need

| Item | Notes |
|---|---|
| Server | Spare PC or mini-PC, 8 GB RAM, 256 GB SSD is plenty. Stays switched on. |
| UPS | Protects the database during power cuts. |
| OS | Ubuntu Server LTS (or any Linux that runs Docker). |
| Domain name | e.g. `yourcompany-factory.com`, using Cloudflare for DNS (free plan is fine). |
| USB / external drive | For nightly backups (see `backup-restore.md`). |

## 2. Network

1. Give the server a **fixed LAN IP** (DHCP reservation in the router), e.g. `192.168.1.50`.
2. Choose the app address, e.g. `app.yourcompany-factory.com` → this is `APP_DOMAIN`.
3. **Inside the factory**, `APP_DOMAIN` must resolve to the server's LAN IP:
   - Router DNS override / "local DNS record": `app.yourcompany-factory.com → 192.168.1.50`, **or**
   - if the router can't do this, run a small DNS service (e.g. dnsmasq/Pi-hole) and hand it out via DHCP.
4. Walk the store and shop floor with a phone and confirm Wi-Fi signal everywhere staff will scan.

## 3. Cloudflare API token (for the certificate)

Cloudflare dashboard → *My Profile → API Tokens → Create Token* → template **Edit zone DNS** → limit to your domain only → copy the token.
It goes in `.env` as `CLOUDFLARE_API_TOKEN`. Caddy uses it only to prove domain ownership (DNS challenge); no ports are opened to the internet.

## 4. Install and start

```bash
# Docker: follow https://docs.docker.com/engine/install/ubuntu/ then:
git clone <your machine-tracker repository> && cd machine-tracker
cp .env.example .env
nano .env     # fill in everything in the "Factory server" block, plus SESSION_SECRET, FACTORY_TZ, SEED_ADMIN_*
docker compose -f docker-compose.prod.yml up -d --build
```

`.env` checklist:

| Variable | Example | Notes |
|---|---|---|
| `POSTGRES_PASSWORD` | long random string | `openssl rand -base64 24` |
| `SESSION_SECRET` | long random string | `openssl rand -base64 32` |
| `FACTORY_TZ` | `Asia/Kolkata` | IANA time zone of the factory — required |
| `APP_DOMAIN` | `app.yourcompany-factory.com` | |
| `CLOUDFLARE_API_TOKEN` | (from step 3) | never commit `.env` |
| `SEED_ADMIN_USERNAME` / `SEED_ADMIN_PASSWORD` | `owner` / 10+ chars | first admin only; change the password after first login |
| `SEED_CURRENCY` | `INR` | shown next to amounts |

On first start the app applies database migrations, creates the default stages and the first admin.

## 5. First login and set-up

1. Office PC → `https://<APP_DOMAIN>` → log in as the seed admin.
2. **Settings → Users**: set a new admin password; add store and shop-floor staff (4+ digit PIN each).
3. **Settings → Stages**: rename/reorder stages to match the shop.
4. **Machine models**: add each model with its standard build days.
5. Add customers and orders; on each order use **Print QR labels** and stick one on each machine.
6. **Settings → People**: add everyone who takes or returns material (fitters, helpers) — they don't need a login.
7. **Suppliers → Materials → Import from Excel**: download each template, fill it in (or paste your list under the same headings), upload, check, import. Import **suppliers first**. Use the `opening_stock` column for what is on the shelf today.
8. **Materials → Print bin labels** and stick one on each bin/rack.
9. **Parts lists:** for each in-house unit (e.g. base frame), open it under **Materials** (type *Made in-house*, with its build days) → **New draft** → add its parts → **Preview release** → **Release**. Then do the same for each **Machine model**. Every open machine switches to the released list; **Buying** then shows what to build and buy, and by when.
10. Do an **opening count** of every bin with the phone (**Count**) so the system starts from the real shelf quantities. Store staff: see `store-guide.md`.

## 6. Verify (tick every line)

- [ ] Phone on factory Wi-Fi opens `https://<APP_DOMAIN>` — padlock, no certificate warning.
- [ ] Phone → *Scan QR code* asks for camera permission and opens the machine from a printed label.
- [ ] Unplug the router's **internet** cable: phone still loads the app and can move a stage. Plug back in.
- [ ] Nightly backup configured and one restore tested (`backup-restore.md`).

## 7. Updating the app

```bash
cd machine-tracker
git pull
docker compose -f docker-compose.prod.yml up -d --build
```

## Fallback: no domain (self-signed certificate)

If you can't use a domain yet, Caddy can act as its own certificate authority:

```bash
CADDYFILE=./Caddyfile.internal docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml cp caddy:/data/caddy/pki/authorities/local/root.crt ./caddy-root.crt
```

Install `caddy-root.crt` on **every phone** (Android: *Settings → Security → Encryption & credentials → Install a certificate → CA certificate*; iPhone: open the file, install the profile, then *Settings → General → About → Certificate Trust Settings* → enable it). Menu names vary by phone model. Without this the browser will refuse camera access for QR scanning.
