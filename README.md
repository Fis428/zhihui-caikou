# 智慧菜口

菜口拍照站拍下每一盤菜的照片與重量，上傳到 AWS 主機；團隊在後台標菜名，匯出訓練資料，再把模型接回來。

```
拍照站（樹莓派）─ 上傳 ─▶ AWS 主機 ─▶ 團隊後台標菜名 ─▶ 匯出 ─▶ 訓練模型
                              ▲                                      │
                              └──────── 模型拿待判照片、寫回菜名 ◀────┘
```

## 頁面

- **總覽**：收到幾張、待標幾張、拍照站是否在線
- **標註**：看照片選菜名，跨所有日期。鍵盤 1–9 選菜、0 不使用、Z 復原
- **資料**：選日期看照片、修正菜名、指定用途、匯出訓練資料
- **菜品**：新增菜、管理不出菜理由
- **設定**：門市與拍照站
- **菜口螢幕**（`#pass`）：M2 再接回來，先不放入口

## 資料夾

```
web/      前端（React + TypeScript + Vite），由 Caddy 提供網頁與 HTTPS
  src/data/source.ts   資料來源介面：畫面只透過它拿資料
  src/data/mock.ts     示範資料（不需後端）
  src/data/http.ts     正式資料（呼叫 api/）
api/      後端（Python FastAPI + PostgreSQL）
  app/main.py          所有接口
  app/auth.py          登入與金鑰
  app/models.py        資料表
  app/rules.py         現場規則（和前端 rules.ts 同一套）
  tests/               測試
device/   拍照站上傳、模型程式範例
deploy/   主機設定、產生 .env、備份
```

## 資料接口

除了登入和 `/api/health`，全部都要驗證身分。三種身分各用各的：

| 接口 | 誰呼叫 | 驗證 | 內容 |
|---|---|---|---|
| `POST /api/captures` | 拍照站 | `X-Device-Token` | 上傳一盤：`device_id`、`captured_at`、`weight_g`、`upload_id`、`image`，選填 `removed_at` |
| `POST /api/devices/{id}/heartbeat` | 拍照站 | `X-Device-Token` | 在線、SD 卡用量、未傳張數 |
| `GET /api/devices/{id}/commands` | 拍照站 | `X-Device-Token` | 問主機要不要重拍 |
| `GET /api/model/pending?model_version=` | 模型 | `X-Model-Token` | 這個版本還沒判過的照片 |
| `POST /api/captures/{id}/prediction` | 模型 | `X-Model-Token` | 寫回菜名、信心、判定、模型版本 |
| `GET /photos/...` | 網頁、模型 | 登入或 `X-Model-Token` | 照片 |
| `GET /api/captures?date=&label=&dishId=` | 網頁 | 登入 | 某天的紀錄；`label=todo/done/skip` 跨日期 |
| `GET /api/summary` | 網頁 | 登入 | 標註進度、有資料的日期 |
| `PATCH /api/captures/{id}/annotation` | 網頁 | 登入 | 菜名、用途、理由 |
| `POST /api/exports` | 網頁 | 登入 | 匯出 zip：每道菜一個資料夾＋manifest.csv |
| `/api/stores` `/api/devices` `/api/dishes` `/api/settings` | 網頁 | 登入 | 基本資料 |

- 每台拍照站一把金鑰，只能操作自己那台。
- 同一個 `upload_id` 重送不會重複建立。
- 人確認過的菜名不會被模型覆蓋；匯出只含人確認過的照片。

## 現場規則

- 收資料模式：下一盤上來時，上一盤沒人按，只記為「已端走」。**沒按不代表合格。**
- 照片依編號固定分成訓練 8：測試 2；驗收組在「資料」頁手動指定，「不使用」的不匯出。

規則寫在 `web/src/data/rules.ts` 和 `api/app/rules.py`，兩邊一起改。

## 部署（Amazon Linux 2023）

```bash
sudo bash deploy/setup-host.sh              # Docker、swap、每日備份（只跑一次）
sudo bash deploy/init-env.sh 固定IP或網域     # 產生 .env，密碼金鑰自動亂數（只跑一次）
sudo docker compose up -d --build           # 啟動；之後更新也是這一行
```

- 對外只開 80 和 443。進主機用 AWS 的 Session Manager，不用開 SSH。
- HTTPS 憑證由 Caddy 自動申請與更新。用 IP 當網址時憑證效期約 6 天，80/443 要保持開著才能更新。
- 之後換網域：改 `.env` 的 `SITE_HOST`，再跑一次 `docker compose up -d`。
- 改帳號、密碼、金鑰：改 `.env` 後 `docker compose up -d`。改密碼會讓那個帳號重新登入。
- 備份每天 03:30 放在 `data/backup/`，留 14 天。要同步到 S3，在 `backup.env` 設 `BACKUP_S3=s3://...`，主機要有那個儲存空間的權限。

## 本機開發

```bash
cd web && npm install && npm run dev -- --mode demo      # 示範版，不用後端

cd api && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --reload                  # 用本機 SQLite，帳號 liang／1234
cd web && VITE_DATA_SOURCE=http npm run dev              # 接本機後端

cd api && .venv/bin/pip install pytest httpx2 && .venv/bin/python -m pytest
```

## 資安注意

這個 repo 是公開的：`.env`、金鑰、密碼、現場照片一律不放進來（`.gitignore` 已排除）。本機用的預設帳密只在 SQLite 開發模式有效，正式環境沒設定會拒絕啟動。

## 之後要補的

- 主管標註帳號與權限分級
- 菜品參考照上傳、標準重量範圍
- 資料表版本遷移（Alembic）：目前只會自動建新表，改既有欄位要手動處理
- 照片保留期限、正式網域
