#!/usr/bin/env bash
# 新主機（Amazon Linux 2023）第一次設定：Docker、swap、每日 03:30 備份
set -euo pipefail
app="$(cd "$(dirname "$0")/.." && pwd)"
if [ ! -e /swapfile ]; then
  dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
  chmod 600 /swapfile; mkswap /swapfile >/dev/null; swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
dnf install -y -q docker
systemctl enable --now docker
plugins=/usr/local/lib/docker/cli-plugins; mkdir -p $plugins
get() { curl -fsSL -o "$plugins/$1" "$2"; chmod +x "$plugins/$1"; }
docker compose version >/dev/null 2>&1 ||
  get docker-compose https://github.com/docker/compose/releases/latest/download/docker-compose-linux-x86_64
# compose 建置需要 buildx 0.17 以上，系統附的版本太舊
if [ ! -e "$plugins/docker-buildx" ]; then
  v="$(curl -fsSLI -o /dev/null -w '%{url_effective}' https://github.com/docker/buildx/releases/latest)"; v="${v##*/}"
  get docker-buildx "https://github.com/docker/buildx/releases/download/$v/buildx-$v.linux-amd64"
fi
cat > /etc/systemd/system/caikou-backup.service <<EOF
[Unit]
Description=caikou daily backup
[Service]
Type=oneshot
EnvironmentFile=-$app/backup.env
ExecStart=/usr/bin/bash $app/deploy/backup.sh
EOF
cat > /etc/systemd/system/caikou-backup.timer <<EOF
[Unit]
Description=caikou daily backup at 03:30 Taipei
[Timer]
OnCalendar=*-*-* 03:30:00 Asia/Taipei
Persistent=true
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now caikou-backup.timer
echo "主機設定完成"
