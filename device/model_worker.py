"""模型程式範例：向主機拿還沒判的照片 → 判斷 → 寫回

模型放主機、自己的電腦或樹莓派都可以，只要連得到主機。
把 predict() 換成真的模型就能用。換新版本時改 CAIKOU_MODEL，舊照片會重新判一次。
  CAIKOU_SERVER=https://主機網址  CAIKOU_MODEL_TOKEN=模型金鑰  CAIKOU_MODEL=dish-v0
"""
import os
import time

import requests

SERVER = os.getenv("CAIKOU_SERVER", "http://localhost:8000").rstrip("/")
VERSION = os.getenv("CAIKOU_MODEL", "dish-v0")
api = requests.Session()
api.headers["X-Model-Token"] = os.getenv("CAIKOU_MODEL_TOKEN", "dev-model")


def predict(image: bytes, weight_g: int) -> tuple[str, float]:
    """回傳（菜品編號, 信心 0–1）。菜品編號要和後台的菜品一致，例如 gongbao、clam、trio"""
    raise NotImplementedError


def run_once() -> int:
    r = api.get(f"{SERVER}/api/model/pending", params={"model_version": VERSION}, timeout=15)
    r.raise_for_status()
    for c in r.json():
        img = api.get(SERVER + c["imageUrl"], timeout=30)
        img.raise_for_status()
        dish, conf = predict(img.content, c["weightG"])
        api.post(f"{SERVER}/api/captures/{c['id']}/prediction", timeout=15, json={
            "dishId": dish, "confidence": conf, "modelVersion": VERSION,
            "verdict": "?",          # 出菜判斷還沒做，先固定填「不確定」
        }).raise_for_status()
    return len(r.json())


if __name__ == "__main__":
    while True:
        try:
            n = run_once()
        except requests.RequestException as e:
            print(f"連線失敗，等一下再試：{e}")
            n = 0
        if not n:
            time.sleep(5)
