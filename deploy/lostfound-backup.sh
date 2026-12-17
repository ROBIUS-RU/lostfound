#!/bin/bash
# Daily backup of Campus Lost & Found: DB + photos.
# Local: /srv/backup/lostfound/ (rotate 14 copies),
# offsite: gcrypt:robius-offsite/backups/lostfound/ — Google Drive (rotate 30 days).
# Run: lostfound-backup.timer (04:15) or manually: systemctl start lostfound-backup.service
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

# Consistent online DB copy (without stopping the service)
if ! sqlite3 "$SRC/lostfound.db" ".backup '$work/lostfound.db'"; then
    log "db backup FAILED"
    exit 1
fi

# Photos (the service only appends new files there — cp -a is enough)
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

# Rotation: 14 copies locally, 30 days on Drive
find "$LOCAL_DIR" -name 'lostfound-*.tar.gz' -mtime +14 -delete
$RCLONE delete "$DEST" --min-age 30d --log-level ERROR 2>>"$LOG" || true
exit 0
