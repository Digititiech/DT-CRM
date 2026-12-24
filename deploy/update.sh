#!/bin/bash
# Pulls main and redeploys when it changed. Run by dtcrm-update.timer.
set -euo pipefail
cd /opt/dtcrm
exec 9>/run/dtcrm-update.lock
flock -n 9 || exit 0
git fetch -q origin main
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] && exit 0
echo "updating $(git rev-parse --short HEAD) -> $(git rev-parse --short origin/main)"
git reset -q --hard origin/main
# Site settings from the repo (non-secret): keep .env in step.
if [ -f deploy/site.env ]; then
  d=$(sed -n 's/^APP_DOMAIN=//p' deploy/site.env)
  [ -n "$d" ] && sed -i "s/^APP_DOMAIN=.*/APP_DOMAIN=$d/" .env
fi
sed -i "s/^APP_VERSION=.*/APP_VERSION=$(git rev-parse --short HEAD)/" .env
docker compose up -d --build --remove-orphans
docker image prune -f >/dev/null
