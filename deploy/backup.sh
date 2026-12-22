#!/usr/bin/env bash
# 每日備份資料庫，本機留 14 天。設定 BACKUP_S3=s3://儲存空間/路徑 時，會連照片一起同步到 S3
# 還原：gunzip -c 備份檔 | docker compose exec -T db psql -U caikou -d caikou
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
mkdir -p data/backup
out="data/backup/caikou-$(TZ=Asia/Taipei date +%Y%m%d-%H%M).sql.gz"
docker compose exec -T db pg_dump -U caikou --clean --if-exists caikou | gzip > "$out.tmp"
mv "$out.tmp" "$out"
find data/backup -name 'caikou-*.sql.gz' -mtime +14 -delete
if [ -n "${BACKUP_S3:-}" ]; then
  aws s3 cp --only-show-errors "$out" "$BACKUP_S3/db/"
  aws s3 sync --only-show-errors data/photos "$BACKUP_S3/photos"
fi
echo "備份完成 $out"
