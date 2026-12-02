# Runbook — Backups and restore

With a local server, **you are the data centre**. Backups are not optional (design §8.3).

## What runs automatically

| What | When | Where | Kept |
|---|---|---|---|
| Database dump (`db-YYYY-MM-DD.dump`) | Every night 01:30 (factory time) | `BACKUP_HOST_DIR/db/` | 30 newest + first of each of the last 12 months |
| Photos & files (`files-YYYY-MM-DD.tar.gz`) | Same run | `BACKUP_HOST_DIR/files/` | Same rule |
| Off-site copy | Same run, if `BACKUP_REMOTE` is set | your cloud folder, encrypted | mirrors the local folder |
| Status | After every run | Settings → Backup; red banner on the dashboard if no success for 36 h | — |

The `backup` service in `docker-compose.prod.yml` does all of this; log: `BACKUP_HOST_DIR/backup.log`.

## 1. Local copy on a USB / external drive

1. Plug in the drive and mount it permanently, e.g. at `/mnt/backup` (add it to `/etc/fstab`).
2. Create the backup folder **on the drive** and mark it as the real target:
   ```bash
   mkdir -p /mnt/backup/machine-tracker && touch /mnt/backup/machine-tracker/.backup-target
   ```
   The backup refuses to run if this marker file is missing — that is how it notices the drive is not
   mounted (otherwise it would write to the system disk and the off-site sync could delete history).
3. In `.env`: `BACKUP_HOST_DIR=/mnt/backup/machine-tracker`
4. `docker compose -f docker-compose.prod.yml up -d`

## 2. Off-site encrypted copy (recommended)

Uses rclone, which supports Google Drive, OneDrive, Dropbox, S3 and others.

```bash
mkdir -p rclone
docker compose -f docker-compose.prod.yml run --rm backup rclone config
#  1) add a remote for your cloud drive, e.g. "gdrive"
#  2) add a remote of type "crypt" named "offsite" wrapping gdrive:machine-tracker-backups
#     (choose a strong password and WRITE IT DOWN somewhere safe — without it the copies are unreadable)
```

Then in `.env`: `BACKUP_REMOTE=offsite:` and restart: `docker compose -f docker-compose.prod.yml up -d`.

## 3. Run a backup now (any time)

```bash
docker compose -f docker-compose.prod.yml exec backup /opt/backup/backup.sh
```

Then check **Settings → Backup** shows today's date and "OK".

## 4. Restore

```bash
docker compose -f docker-compose.prod.yml stop app
ls backups/db/                      # pick a date
docker compose -f docker-compose.prod.yml run --rm backup /opt/backup/restore.sh db-2027-02-20.dump files-2027-02-20.tar.gz
docker compose -f docker-compose.prod.yml start app
```

To restore from the off-site copy (e.g. the server died): set up the new server (local-server-setup.md), configure the same rclone remotes, then
`docker compose -f docker-compose.prod.yml run --rm backup rclone copy offsite: /backups` and restore as above.

## 5. Monthly restore test (tick and date)

Do this on a spare PC or laptop, never on the live server:

- [ ] Copy the newest `db-*.dump` and `files-*.tar.gz` to the test machine.
- [ ] Start the app there with `docker compose -f docker-compose.prod.yml up -d --build` (its own `.env`).
- [ ] Run the restore (section 4).
- [ ] Log in; open three recent orders; open a machine photo; numbers match the live system.
- [ ] Record: date ______ by ______ result ______

## If the dashboard shows the backup banner

| Settings → Backup says | Do |
|---|---|
| "backup drive not mounted" | Plug in / mount the drive (`mount -a`), check `.backup-target` exists on it, then run a backup now (section 3). |
| "pg_dump failed" | `docker compose -f docker-compose.prod.yml logs backup`; is `db` running? Was `POSTGRES_PASSWORD` changed? |
| "attachments archive failed" | Disk full? `df -h` on the backup drive. |
| Off-site ✗ | Internet down or rclone login expired: `docker compose -f docker-compose.prod.yml run --rm backup rclone config reconnect gdrive:` |
| "No backup has run yet" | Backup container not running: `docker compose -f docker-compose.prod.yml ps` |
