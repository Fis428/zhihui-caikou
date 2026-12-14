"""模型寫回判定的範例（模型放樹莓派或放主機都一樣）

用法：python3 send_prediction.py D-1228-001 gongbao 0.93 O
"""
import os
import sys

import requests

SERVER = os.getenv("CAIKOU_SERVER", "http://localhost:8080")
TOKEN = os.getenv("CAIKOU_TOKEN", "change-me")

capture_id, dish_id, confidence, verdict = sys.argv[1:5]
reason = sys.argv[5] if len(sys.argv) > 5 else None
r = requests.post(
    f"{SERVER}/api/captures/{capture_id}/prediction",
    headers={"X-Device-Token": TOKEN},
    json={"dishId": dish_id, "confidence": float(confidence), "verdict": verdict, "reason": reason,
          "modelVersion": os.getenv("CAIKOU_MODEL", "tm-baseline")},
    timeout=10,
)
r.raise_for_status()
print(r.json()["prediction"])
