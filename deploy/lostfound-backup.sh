#!/bin/bash
# Ежедневный бэкап «Бюро находок»: база + фото.
# Локально: /srv/backup/lostfound/ (ротация 14 копий),
# offsite: gcrypt:robius-offsite/backups/lostfound/ — Google Drive (ротация 30 дней).
# Запуск: lostfound-backup.timer (04:15) или вручную: systemctl start lostfound-backup.service
set -euo pipefail
umask 077

SRC=/srv/lostfound
LOCAL_DIR=/srv/backup/lostfound
RCLONE="rclone --config /etc/rclone/rclone.conf"
DEST=gcrypt:robius-offsite/backups/lostfound
LOG=/var/log/lostfound-backup.log

mkdir -p "$LOCAL_DIR"
log() { echo "$(date -u +%FT%TZ) $*" >> "$LOG"; }

stamp=$(date -u +%Y%m%dT%H%M%SZ)
dest="$LOCAL_DIR/lostfound-$stamp.tar.gz"
tmp="$dest.tmp"
work=$(mktemp -d /var/tmp/lostfound-backup.XXXXXX)
trap 'rm -rf "$work"' EXIT

# Консистентная онлайн-копия БД (без остановки сервиса)
if ! sqlite3 "$SRC/lostfound.db" ".backup '$work/lostfound.db'"; then
    log "db backup FAILED"
    exit 1
fi

# Фото (сервис туда только дописывает новые файлы — cp -a достаточно)
cp -a "$SRC/uploads" "$work/uploads"

if tar -czf "$tmp" -C "$work" lostfound.db uploads 2>>"$LOG" && gzip -t "$tmp"; then
    mv "$tmp" "$dest"
    log "local ok: $dest ($(du -h "$dest" | cut -f1))"
else
    rm -f "$tmp"
    log "tar FAILED"
    exit 1
fi

if $RCLONE copy "$dest" "$DEST/" --transfers 4 --retries 3 --checksum --log-level ERROR 2>>"$LOG"; then
    log "push ok"
else
    log "push FAILED"
    exit 1
fi

# Ротация: 14 копий локально, 30 дней на Drive
find "$LOCAL_DIR" -name 'lostfound-*.tar.gz' -mtime +14 -delete
$RCLONE delete "$DEST" --min-age 30d --log-level ERROR 2>>"$LOG" || true
exit 0
