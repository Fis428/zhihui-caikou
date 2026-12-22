#!/usr/bin/env bash
# 第一次部署時產生 .env。密碼金鑰都是亂數，不會印在畫面上；已經有 .env 就不動
set -euo pipefail
cd "$(dirname "$0")/.."
host="${1:?用法：bash deploy/init-env.sh 主機IP或網域}"
[ -e .env ] && { echo ".env 已存在，沒有更動"; exit 0; }
rnd() { openssl rand -hex "$1"; }
umask 077
cat > .env <<EOF
SITE_HOST=$host
DB_PASSWORD=$(rnd 24)
DEVICE_TOKENS=PI-01:$(rnd 24)
MODEL_TOKEN=$(rnd 24)
TEAM_ACCOUNTS=liang:$(rnd 6),mengzhu:$(rnd 6)
SESSION_SECRET=$(rnd 32)
TLS_MODE=${TLS_MODE:-acme}
EOF
echo "已產生 .env（只有 root 能讀）"
