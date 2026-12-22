"""拍照站上傳程式（樹莓派）範例

  1. 偵測到盤子放上來 → 拍一張俯拍照、讀秤重 → 先存進 SD 卡的 queue/
  2. 背景把 queue/ 依序上傳；斷網就留著，恢復後補傳。某一筆有問題會移到 failed/，不會卡住後面的
  3. 上傳成功的移到 sent/，留 7 天再刪
  4. 每分鐘回報在線、SD 卡用量、未傳張數，順便問主機要不要重拍

拍照與秤重（take_photo、read_weight、plate_detected）依實際硬體補上。
設定放在環境變數或 /etc/caikou.env（不要寫在程式裡，也不要推上 GitHub）：
  CAIKOU_SERVER=https://主機網址
  CAIKOU_DEVICE=PI-01
  CAIKOU_TOKEN=這一台的金鑰
需要 requests：  pip install requests
"""
import json
import os
import shutil
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

import requests

CONF = Path("/etc/caikou.env")
if CONF.exists():
    for line in CONF.read_text().splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip())

SERVER = os.getenv("CAIKOU_SERVER", "http://localhost:8000").rstrip("/")
DEVICE = os.getenv("CAIKOU_DEVICE", "PI-01")
HEADERS = {"X-Device-Token": os.getenv("CAIKOU_TOKEN", "dev-device")}
BASE = Path(os.getenv("CAIKOU_DIR", str(Path.home() / "caikou")))
QUEUE, SENT, FAILED = BASE / "queue", BASE / "sent", BASE / "failed"
KEEP_DAYS = 7
SD_WARN_PCT = 85
for d in (QUEUE, SENT, FAILED):
    d.mkdir(parents=True, exist_ok=True)


# ---------- 硬體（依實際接法補上） ----------
def plate_detected() -> bool:
    """有新的一盤放上來才回傳 True；同一盤還在台上時要回傳 False，不然會重複拍"""
    raise NotImplementedError


def take_photo(path: Path) -> None:
    """拍一張俯拍照存到 path（例如 picamera2 的 capture_file）"""
    raise NotImplementedError


def read_weight() -> int:
    """讀秤，回傳公克（整數）"""
    raise NotImplementedError


# ---------- 存進佇列 ----------
def enqueue() -> None:
    upload_id = uuid.uuid4().hex
    take_photo(QUEUE / f"{upload_id}.jpg")
    meta = {"upload_id": upload_id, "device_id": DEVICE, "weight_g": read_weight(),
            "captured_at": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")}
    tmp = QUEUE / f"{upload_id}.tmp"
    tmp.write_text(json.dumps(meta))
    tmp.rename(QUEUE / f"{upload_id}.json")      # 照片和資料都存好才出現 .json，代表可以上傳


# ---------- 上傳 ----------
def move(meta_file: Path, to: Path) -> None:
    for f in (meta_file.with_suffix(".jpg"), meta_file):
        if f.exists():
            shutil.move(str(f), to / f.name)
            os.utime(to / f.name)                # 從移動的時間開始算 7 天


def upload_once() -> None:
    for meta_file in sorted(QUEUE.glob("*.json"), key=lambda p: p.stat().st_mtime):
        try:
            meta = json.loads(meta_file.read_text())
            image = meta_file.with_suffix(".jpg").read_bytes()
        except (OSError, ValueError) as e:
            print(f"{meta_file.name} 讀不到，移到 failed/：{e}")
            move(meta_file, FAILED)
            continue
        try:
            r = requests.post(f"{SERVER}/api/captures", headers=HEADERS, timeout=30, data=meta,
                              files={"image": ("photo.jpg", image, "image/jpeg")})
        except requests.RequestException as e:
            print(f"連不到主機，等一下再試：{e}")
            return
        if r.ok:
            move(meta_file, SENT)
        elif r.status_code in (400, 413, 422):   # 這一筆本身有問題，重送也沒用
            print(f"{meta_file.name} 主機不收，移到 failed/：{r.text[:200]}")
            move(meta_file, FAILED)
        elif r.status_code in (401, 403):
            print("金鑰或站號不對，檢查 /etc/caikou.env")
            return
        else:                                    # 主機忙碌或出錯：先跳過，下一輪再試
            print(f"{meta_file.name} 上傳失敗（{r.status_code}），稍後重試")


def clean_sent() -> None:
    limit = time.time() - KEEP_DAYS * 86400
    for f in SENT.iterdir():
        if f.stat().st_mtime < limit:
            f.unlink(missing_ok=True)


def upload_loop() -> None:
    while True:
        try:
            upload_once()
            clean_sent()
        except Exception as e:                   # 背景工作不能停
            print(f"上傳程式出錯：{e}")
        time.sleep(5)


def heartbeat_loop() -> None:
    while True:
        try:
            usage = shutil.disk_usage(BASE)
            pct = round(usage.used / usage.total * 100)
            if pct >= SD_WARN_PCT:
                print(f"SD 卡已用 {pct}%，請清理")
            requests.post(f"{SERVER}/api/devices/{DEVICE}/heartbeat", headers=HEADERS, timeout=10,
                          json={"pending": len(list(QUEUE.glob('*.json'))), "sdUsedPct": pct})
            r = requests.get(f"{SERVER}/api/devices/{DEVICE}/commands", headers=HEADERS, timeout=10)
            if r.ok and r.json().get("retake"):
                enqueue()
        except Exception as e:
            print(f"回報失敗：{e}")
        time.sleep(60)


if __name__ == "__main__":
    threading.Thread(target=upload_loop, daemon=True).start()
    threading.Thread(target=heartbeat_loop, daemon=True).start()
    while True:
        if plate_detected():
            enqueue()
        time.sleep(0.3)
