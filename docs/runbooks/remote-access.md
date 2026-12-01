# Runbook — Remote access for the owner (Cloudflare Tunnel)

Goal: the owner opens the same `https://<APP_DOMAIN>` from anywhere. Nothing is opened on the factory router.
Cloudflare's free Zero Trust plan covers up to 50 users (check https://www.cloudflare.com/plans/zero-trust-services/ — limits can change).
Remote access needs the factory internet; inside the factory the app keeps working without it.

## How it fits together

```
Owner's phone ──internet──► Cloudflare (login check) ──tunnel──► cloudflared ──► caddy:443 ──► app
Factory phones ──Wi-Fi──► caddy:443 ──► app              (local DNS points APP_DOMAIN to the server)
```

## Steps

Cloudflare's dashboard menus change from time to time; the names below are a guide.

1. **Create the tunnel**: Cloudflare dashboard → *Zero Trust → Networks → Tunnels* → *Create a tunnel* → type **Cloudflared** → name it `factory`. Copy the **token** shown in the install command.
2. Put it in `.env` as `CLOUDFLARE_TUNNEL_TOKEN=...` and start the tunnel container:
   ```bash
   docker compose -f docker-compose.prod.yml --profile remote up -d
   ```
   The tunnel shows **Healthy** in the dashboard.
3. **Public hostname** (on the tunnel): hostname = `APP_DOMAIN`; service = `https://caddy:443`; under *TLS* set **Origin Server Name** = `APP_DOMAIN`.
4. **Protect it with a login**: *Zero Trust → Access → Applications → Add → Self-hosted* → domain = `APP_DOMAIN` → policy **Allow** → *Emails* = the owner's email address. Cloudflare will email a one-time code before showing the app; the app's own login still applies after that.
5. Test from mobile data (Wi-Fi off): `https://<APP_DOMAIN>` → Cloudflare code → app login → dashboard.

## If something is wrong

| Symptom | Check |
|---|---|
| Works outside, not inside | Local DNS override missing — inside the factory `APP_DOMAIN` must point to the server IP. |
| Tunnel "Down" | `docker compose -f docker-compose.prod.yml logs cloudflared`; internet connection; token. |
| 502 from Cloudflare | Origin Server Name not set, or caddy not running. |
