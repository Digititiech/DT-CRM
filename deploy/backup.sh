#!/bin/bash
# Nightly database + files backup into the backups volume. Copy that volume
# off the server (see docs/ops.md); a backup kept only on the server is not a backup.
set -uo pipefail
while true; do
  now=$(date -u +%Y%m%dT%H%M%SZ)
  for db in dtcrm gowa; do
    pg_dump -h postgres -U dtcrm_owner -Fc "$db" > "/backups/${db}-${now}.dump" && echo "backup ok: $db $now" || echo "backup FAILED: $db $now"
  done
  tar -C /data -czf "/backups/files-${now}.tgz" files && echo "backup ok: files $now" || echo "backup FAILED: files $now"
  find /backups -type f -mtime +"${BACKUP_KEEP_DAYS}" -delete
  sleep 86400
done
