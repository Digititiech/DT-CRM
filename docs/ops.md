# Operations

## Backups

- The `backup` container writes one set a day to the `backups` volume (kept 14 days): `dtcrm-<stamp>.dump`,
  `gowa-<stamp>.dump`, `files-<stamp>.tgz`, then `done-<stamp>`.
- When Google Drive is connected (Platform → Settings → «الربط»), the worker encrypts each new set and uploads it to
  `DT-CRM/Backups/<stamp>/`, keeping the newest N. A failure, or no new set for 27 hours, emails the platform admins once a day.
- The recovery key is shown on that page. Keep a copy outside the server: without it a set cannot be opened once the
  server is gone. It never changes, and is sealed in the database with `BETTER_AUTH_SECRET`.

## Restoring on a new server

1. Download one folder from Drive and decrypt every file (it asks for the recovery key):

   ```bash
   for f in dtcrm.dump gowa.dump files.tgz secrets.env; do
     openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -in $f.enc -out $f
   done
   ```

2. Install the program (`deploy/install.sh`), then set `BETTER_AUTH_SECRET` in `/opt/dtcrm/.env` to the value in
   `secrets.env`. Saved mail passwords and two-step sign-in only open with it.
3. Stop everything but Postgres, restore, start:

   ```bash
   cd /opt/dtcrm && docker compose stop app worker gowa backup
   docker compose exec -T postgres pg_restore -U dtcrm_owner -d dtcrm --clean --if-exists < dtcrm.dump
   docker compose exec -T postgres pg_restore -U dtcrm_owner -d gowa --clean --if-exists < gowa.dump
   docker run --rm -i -v dtcrm_files:/data/files postgres:16 tar -C /data -xz < files.tgz
   docker compose up -d
   ```

Test a restore monthly.
