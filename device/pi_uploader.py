"""拍照站上傳程式（樹莓派）範例

做三件事：
  1. 偵測到盤子放上來 → 拍一張俯拍照、讀秤重 → 先存進 SD 卡的 queue/ 資料夾
  2. 背景把 queue/ 裡的照片依序上傳到公司主機；斷網就留著，恢復後補傳
  3. 每分鐘送心跳（在線、SD 卡用量、未傳張數），順便問主機要不要重拍

拍照與秤重的部分（take_photo、read_weight、plate_detected）由孟筑依實際硬體補上。
只用 Python 標準函式庫＋requests：  pip install requests
執行：  CAIKOU_SERVER=http://公司主機 CAIKOU_DEVICE=PI-01 CAIKOU_TOKEN=... python3 pi_uploader.py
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

SERVER = os.getenv("CAIKOU_SERVER", "http://localhost:8080")
DEVICE = os.getenv("CAIKOU_DEVICE", "PI-01")
TOKEN = os.getenv("CAIKOU_TOKEN", "change-me")
QUEUE = Path(os.getenv("CAIKOU_QUEUE", "/home/pi/caikou/queue"))
HEADERS = {"X-Device-Token": TOKEN}
QUEUE.mkdir(parents=True, exist_ok=True)


# ---------- 硬體（依實際接法補上） ----------
def plate_detected() -> bool:
    """回傳 True 表示有新的一盤放上來（例如秤重量從 0 跳到 >100 g）"""
    raise NotImplementedError


def take_photo(path: Path) -> None:
    """拍一張俯拍照存到 path（例如 picamera2 的 capture_file）"""
    raise NotImplementedError


def read_weight() -> int:
    """讀秤，回傳公克（扣掉盤子重量與否由團隊決定）"""
    raise NotImplementedError


# ---------- 存進佇列 ----------
def enqueue() -> None:
    upload_id = uuid.uuid4().hex
    img = QUEUE / f"{upload_id}.jpg"
    take_photo(img)
    meta = {"upload_id": upload_id, "captured_at": datetime.now(timezone.utc).isoformat(), "weight_g": read_weight()}
    (QUEUE / f"{upload_id}.json").write_text(json.dumps(meta))   # 照片存好才寫這個檔，代表可以上傳


# ---------- 上傳（斷網自動重試） ----------
def upload_loop() -> None:
    while True:
        for meta_file in sorted(QUEUE.glob("*.json"), key=lambda p: p.stat().st_mtime):
            meta = json.loads(meta_file.read_text())
            img = QUEUE / f"{meta['upload_id']}.jpg"
            try:
                with img.open("rb") as f:
                    r = requests.post(f"{SERVER}/api/captures", headers=HEADERS, timeout=15,
                                      data={"device_id": DEVICE, **meta}, files={"image": ("photo.jpg", f, "image/jpeg")})
                r.raise_for_status()
            except requests.RequestException:
                break   # 網路不通：留在佇列，等一下再試
            img.unlink(missing_ok=True)
            meta_file.unlink(missing_ok=True)
        time.sleep(3)


def heartbeat_loop() -> None:
    while True:
        usage = shutil.disk_usage(QUEUE)
        body = {"pending": len(list(QUEUE.glob("*.json"))), "sdUsedPct": round(usage.used / usage.total * 100)}
        try:
            requests.post(f"{SERVER}/api/devices/{DEVICE}/heartbeat", json=body, headers=HEADERS, timeout=10)
            cmd = requests.get(f"{SERVER}/api/devices/{DEVICE}/commands", headers=HEADERS, timeout=10).json()
            if cmd.get("retake"):
                enqueue()
        except requests.RequestException:
            pass
        time.sleep(60)


if __name__ == "__main__":
    threading.Thread(target=upload_loop, daemon=True).start()
    threading.Thread(target=heartbeat_loop, daemon=True).start()
    while True:
        if plate_detected():
            enqueue()
        time.sleep(0.3)
