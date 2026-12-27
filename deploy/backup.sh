#!/bin/bash
# Daily database + files backup into the backups volume, and at once when the
# worker leaves a run-now file. A complete set is marked done-<stamp>; the worker
# encrypts it and puts it in Google Drive (src/lib/backup/service.ts, docs/ops.md).
set -uo pipefail
cd /backups
make() { # name, command…: written under a temporary name, so a half-made file is never taken for a backup
  local out=$1; shift
  if "$@" > "$out.part" && mv "$out.part" "$out"; then echo "backup ok: $out"; else echo "backup FAILED: $out"; rm -f "$out.part"; return 1; fi
}
while true; do
  rm -f run-now ./*.part
  now=$(date -u +%Y%m%dT%H%M%SZ)
  ok=1
  for db in dtcrm gowa; do make "${db}-${now}.dump" pg_dump -h postgres -U dtcrm_owner -Fc "$db" || ok=0; done
  # tar exits 1 when a file changed while being read; the archive is still whole.
  make "files-${now}.tgz" bash -c 'tar -C /data -cz files; [ $? -le 1 ]' || ok=0
  [ $ok = 1 ] && touch "done-${now}"
  find /backups -type f -mtime +"${BACKUP_KEEP_DAYS}" -delete
  for ((i = 0; i < 8640; i++)); do [ -e run-now ] && break; sleep 10; done
done
