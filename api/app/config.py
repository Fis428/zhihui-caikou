"""設定都從環境變數讀，部署時改 .env，不用改程式。"""
import os
from pathlib import Path


def _pairs(raw: str) -> dict[str, str]:
    """「名稱:值,名稱:值」→ dict"""
    return {k.strip(): v.strip() for k, v in (p.split(":", 1) for p in raw.split(",") if ":" in p) if v.strip()}


# 開發時不設就用本機 SQLite；docker compose 會設成 PostgreSQL
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./dev.db")
DEV = DATABASE_URL.startswith("sqlite")

# 照片與匯出檔資料夾（docker compose 會掛成 volume）
PHOTO_DIR = Path(os.getenv("PHOTO_DIR", "./photos"))
EXPORT_DIR = Path(os.getenv("EXPORT_DIR", "./exports"))

# 拍照站金鑰：每台一把，「站號:金鑰」用逗號分隔。放在請求標頭 X-Device-Token
DEVICE_TOKENS = _pairs(os.getenv("DEVICE_TOKENS", "PI-01:dev-device" if DEV else ""))

# 模型金鑰：只能拿待判照片、寫回判定。放在請求標頭 X-Model-Token
MODEL_TOKEN = os.getenv("MODEL_TOKEN", "dev-model" if DEV else "")

# 團隊帳號：「帳號:密碼」用逗號分隔
TEAM_ACCOUNTS = _pairs(os.getenv("TEAM_ACCOUNTS", "liang:1234" if DEV else ""))

# 登入 cookie 的簽章密鑰；換掉就會讓所有人重新登入
SESSION_SECRET = os.getenv("SESSION_SECRET", "dev-secret" if DEV else "")
SESSION_DAYS = 14

MAX_PHOTO_BYTES = 15 * 1024 * 1024

if not DEV:
    _missing = [k for k, v in {"DEVICE_TOKENS": DEVICE_TOKENS, "MODEL_TOKEN": MODEL_TOKEN,
                               "TEAM_ACCOUNTS": TEAM_ACCOUNTS, "SESSION_SECRET": SESSION_SECRET}.items() if not v]
    if _missing:
        raise RuntimeError(f"正式環境缺少設定：{', '.join(_missing)}（見 .env.example）")
