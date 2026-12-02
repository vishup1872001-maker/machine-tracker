# Backup runner: pg_dump/pg_restore (PostgreSQL 16), Node (retention rule), rclone (off-site copy), cron.
FROM node:22-alpine
RUN apk add --no-cache postgresql16-client rclone tzdata
COPY backup.sh restore.sh retention.ts /opt/backup/
RUN chmod +x /opt/backup/*.sh \
 && echo "30 1 * * * /opt/backup/backup.sh >> /backups/backup.log 2>&1" > /etc/crontabs/root
CMD ["crond", "-f", "-l", "6"]
