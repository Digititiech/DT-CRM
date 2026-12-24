#!/bin/bash
# DT-CRM one-shot server install. Paste the whole file into Oracle Cloud's
# "Cloud-init script" box when creating the instance (Ubuntu 24.04, arm64 or amd64),
# or run it as root on any fresh Ubuntu server. Safe to run again.
# Short form for the cloud-init box (values given before the command win):
#   #!/bin/bash
#   export APP_DOMAIN=crm.example.com SETUP_CODE=your-long-code
#   curl -fsSL https://raw.githubusercontent.com/Digititiech/DT-CRM/main/deploy/install.sh | bash
#
# ======== Edit these two lines before pasting ========
APP_DOMAIN="${APP_DOMAIN:-crm.example.com}"   # the (sub)domain that will point at this server
SETUP_CODE="${SETUP_CODE:-CHANGE-ME-to-a-long-code}" # any long code you choose; used once on https://APP_DOMAIN/setup
# =====================================================

set -euo pipefail
exec > >(tee -a /var/log/dtcrm-install.log) 2>&1
echo "== DT-CRM install $(date -Is) =="
REPO="https://github.com/Digititiech/DT-CRM.git"
DIR=/opt/dtcrm
export DEBIAN_FRONTEND=noninteractive

if [[ "$SETUP_CODE" == CHANGE-ME* || ${#SETUP_CODE} -lt 12 ]]; then
  echo "SETUP_CODE is not set (needs 12+ characters); the /setup page will stay closed."
fi

apt-get update -y
apt-get install -y git curl ca-certificates openssl iptables-persistent
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh
systemctl enable --now docker

# Building the app needs memory: add 4 GB swap once.
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi

# Oracle's Ubuntu images reject everything but SSH in iptables: open web ports only.
for p in 80 443; do
  iptables -C INPUT -p tcp --dport $p -m conntrack --ctstate NEW -j ACCEPT 2>/dev/null ||
    iptables -I INPUT 1 -p tcp --dport $p -m conntrack --ctstate NEW -j ACCEPT
done
iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p udp --dport 443 -j ACCEPT
netfilter-persistent save

if [ -d "$DIR/.git" ]; then git -C "$DIR" pull --ff-only; else git clone "$REPO" "$DIR"; fi
cd "$DIR"
# The domain in deploy/site.env (in the repo) wins unless one was given explicitly.
if [ "$APP_DOMAIN" = "crm.example.com" ] && [ -f deploy/site.env ]; then
  APP_DOMAIN=$(sed -n 's/^APP_DOMAIN=//p' deploy/site.env)
fi

# Secrets are generated here, on the server, and never leave it.
if [ ! -f .env ]; then
  r() { openssl rand -hex 24; }
  umask 077
  cat > .env <<ENV
APP_DOMAIN=$APP_DOMAIN
SETUP_TOKEN=$SETUP_CODE
POSTGRES_PASSWORD=$(r)
APP_DB_PASSWORD=$(r)
GOWA_DB_PASSWORD=$(r)
BETTER_AUTH_SECRET=$(r)$(r)
GOWA_BASIC_AUTH=dtcrm:$(r)
GOWA_WEBHOOK_SECRET=$(r)
GOWA_VERSION=latest
BACKUP_KEEP_DAYS=14
APP_VERSION=$(git rev-parse --short HEAD)
GHL_PRIVATE_TOKEN=
GHL_LOCATION_ID=
ENV
  chmod 600 .env
fi

docker compose up -d --build --remove-orphans

# Auto-update: every 5 minutes, deploy new commits on main.
install -m 755 deploy/update.sh /usr/local/bin/dtcrm-update
cat > /etc/systemd/system/dtcrm-update.service <<UNIT
[Unit]
Description=DT-CRM update from GitHub
After=docker.service
[Service]
Type=oneshot
ExecStart=/usr/local/bin/dtcrm-update
UNIT
cat > /etc/systemd/system/dtcrm-update.timer <<UNIT
[Unit]
Description=Check for DT-CRM updates every 5 minutes
[Timer]
OnBootSec=2min
OnUnitActiveSec=5min
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now dtcrm-update.timer
echo "== DT-CRM installed. Open https://$APP_DOMAIN/setup once the domain points here. =="
