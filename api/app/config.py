"""設定都從環境變數讀，部署時改 docker-compose.yml 或 .env，不用改程式。"""
import os
from pathlib import Path

# 開發時不設就用本機 SQLite；docker compose 會設成 PostgreSQL
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./dev.db")

# 照片存放資料夾（主機硬碟）。docker compose 會掛成 volume
PHOTO_DIR = Path(os.getenv("PHOTO_DIR", "./photos"))

# 拍照站與模型上傳用的金鑰（放在請求標頭 X-Device-Token）
DEVICE_TOKEN = os.getenv("DEVICE_TOKEN", "change-me")

# 團隊帳號：「帳號:密碼」用逗號分隔。M1 先這樣，正式上線改接公司帳號系統
TEAM_ACCOUNTS = dict(
    pair.split(":", 1) for pair in os.getenv("TEAM_ACCOUNTS", "liang:1234").split(",") if ":" in pair
)

# 匯出訓練資料的暫存資料夾
EXPORT_DIR = Path(os.getenv("EXPORT_DIR", "./exports"))
