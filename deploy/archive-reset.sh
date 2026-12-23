#!/usr/bin/env bash
# 把目前收到的資料打包成一個舊檔案，再清空（帳號、菜品、設定都保留）
# 用法：bash deploy/archive-reset.sh 名稱 預期筆數     筆數不符就停下來，不會刪
# 檔案放在 data/archive/名稱.tar.gz，內含資料庫備份 db.sql.gz 和原始照片 photos/
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
name="${1:?要給名稱}"; expect="${2:?要給預期筆數}"
q() { docker compose exec -T db psql -U caikou -d caikou -v ON_ERROR_STOP=1 -qAt "$@"; }
n="$(q -c 'select count(*) from captures')"
[ "$n" = "$expect" ] || { echo "現在有 $n 筆，不是 $expect 筆，沒有動任何資料"; exit 1; }
out="data/archive/$name"
[ ! -e "$out" ] && [ ! -e "$out.tar.gz" ] || { echo "$out 已存在，沒有動任何資料"; exit 1; }
mkdir -p "$out"
docker compose exec -T db pg_dump -U caikou --clean --if-exists caikou | gzip > "$out/db.sql.gz"
gzip -t "$out/db.sql.gz"
cp -a data/photos "$out/photos"
while read -r f; do [ -s "$out/photos/$f" ] || { echo "備份少了 $f，停止，沒有刪資料"; exit 1; }; done < <(q -c 'select photo_path from captures')
tar -czf "$out.tar.gz" -C data/archive "$name"
tar -tzf "$out.tar.gz" > /dev/null
echo "已備份 $n 筆：$out.tar.gz（$(du -h "$out.tar.gz" | cut -f1)）"
paths="$(q -c 'select photo_path from captures')"
q <<'SQL'
begin;
delete from predictions; delete from chef_decisions; delete from annotations; delete from captures;
update devices set last_upload_at = null;
commit;
SQL
while read -r f; do
  [ -n "$f" ] && unlink "data/photos/$f" && unlink "data/photos/${f%.*}_s.jpg"
done <<< "$paths"
echo "已清空，剩下 $(q -c 'select count(*) from captures') 筆、照片 $(find data/photos -type f | wc -l) 個"
