# 智慧菜口 系統（M1 版本）

鄧師傅智慧菜口的出菜品管系統。整組可以放在公司自己的主機上，不依賴 Supabase 或其他雲端服務。

- **餐廳端（菜口平板）**：一次顯示一盤。收資料模式只按「不出菜」；AI 判定模式顯示判定、師傅可改判。
- **團隊後台**：總覽、標註（補理由、判定不一致）、資料（照片瀏覽、修正菜名、指定用途、匯出訓練資料）、菜品、設定。

說明與進度另外放在兩個網頁，不在這個 repo 裡（網址也寫在 `web/src/lib/links.ts`）：

- 系統說明（流程、架構、資料接口、模型規劃）：https://claude.ai/artifact/U4CBtC7pvE52SVARiMKAaS
- 進度規劃（查核點、時程、卡點）：https://claude.ai/artifact/JzueTcMygcNKtbzUt6zVZc

## 資料夾

```
web/      前端（React + TypeScript + Vite）
  src/data/source.ts   資料來源介面：畫面只透過它拿資料
  src/data/mock.ts     示範資料（開會展示用，不需後端）
  src/data/http.ts     正式資料（呼叫 api/）
  src/data/rules.ts    現場規則（沒按＝出菜、照片分組）
  src/views/           各畫面
api/      後端（Python FastAPI + PostgreSQL）
  app/main.py          所有接口
  app/models.py        資料表
  app/rules.py         現場規則（和前端同一套）
device/   拍照站程式範例（樹莓派上傳、模型寫回判定）
docker-compose.yml     整組啟動設定
```

## 兩種執行方式

### 1. 示範版（不用後端）

```bash
cd web
npm install
npm run dev -- --mode demo        # 開發
npm run build:demo                # 打包成靜態網頁（dist/）
```

資料存在瀏覽器裡。後台「設定」可以重設示範資料。

### 2. 正式版（公司主機）

主機需要 Docker（含 docker compose）。

```bash
cp .env.example .env              # 改密碼、拍照站金鑰、團隊帳號
docker compose up -d --build
```

打開 `http://主機位址:8080`。照片存在 `data/photos/`，資料庫在 `data/db/`，備份這個 `data/` 資料夾即可。

門市的菜口平板用瀏覽器開同一個網址；拍照站把 `CAIKOU_SERVER` 設成這個網址。門市要能連到公司主機（內網或 VPN），請和公司 IT 確認。

### 本機開發後端

```bash
cd api
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn app.main:app --reload      # 不設 DATABASE_URL 就用本機 SQLite
```

打開 `http://localhost:8000/docs` 可以直接試每個接口。前端另開 `cd web && npm run dev`（預設接後端，會把 /api 轉到 8000）。

## 資料接口

| 接口 | 誰呼叫 | 內容 |
|---|---|---|
| `POST /api/captures` | 拍照站 | 上傳一盤：照片、站號、拍攝時間、重量、upload_id（補傳不重複） |
| `POST /api/devices/{id}/heartbeat` | 拍照站 | 在線、SD 卡用量、未傳張數 |
| `GET /api/devices/{id}/commands` | 拍照站 | 問主機要不要重拍 |
| `POST /api/captures/{id}/prediction` | 模型 | 菜名、信心、判定（O/X/?）、理由、模型版本 |
| `GET /api/captures?storeId=&dishId=&date=` | 平板、後台 | 某天的出餐紀錄 |
| `POST /api/captures/{id}/decision` | 菜口平板 | 師傅決定：不出菜、改判、撤銷 |
| `POST /api/stores/{id}/retake` | 菜口平板 | 請拍照站重拍 |
| `PATCH /api/captures/{id}/annotation` | 團隊後台 | 理由、看不出原因、不一致處理、用途、菜名修正 |
| `GET/POST/PATCH /api/dishes` | 團隊後台 | 菜品與不出菜理由 |
| `GET/PUT /api/settings` | 團隊後台 | 餐廳端模式（收資料 / AI 判定） |
| `POST /api/exports` | 團隊後台 | 匯出訓練資料 zip：每道菜一個資料夾＋manifest.csv |

拍照站和模型的請求要帶 `X-Device-Token`；團隊後台的修改要先登入。

## 現場規則

- 收資料模式：下一盤上來時，上一盤沒按就記為「出菜」（auto）。
- AI 判定模式：下一盤上來時，上一盤沒改判就照 AI 判定記錄；AI「不確定」又沒人按的維持待判。
- 照片依編號固定分成訓練 8：測試 2，驗收組由團隊在「資料」頁手動指定。

規則寫在 `web/src/data/rules.ts` 和 `api/app/rules.py`，改的時候兩邊一起改。

## 之後要補的

- 正式帳號：目前團隊帳號寫在 `.env`，之後改接公司帳號系統
- 資料表版本遷移（Alembic）：目前啟動時自動建表
- 讀取接口（`GET /api/captures`、`/photos/`、`/api/dishes`）目前不用登入，平板直接讀；主機只能放在公司內網或 VPN 後面，不要直接開到網際網路

## 資安注意

這個 repo 是公開的，所以：

- `.env`、金鑰、密碼一律不放進 repo（`.gitignore` 已排除 `.env*`、`*.pem`、`*.key`、`data/`）。推之前跑 `git status` 確認
- `config.py` 裡的預設值（`liang:1234`、`change-me`）只給本機開發用；正式主機一定要用 `.env` 設新的，docker compose 沒設會直接拒絕啟動
- 拍照站金鑰 `DEVICE_TOKEN` 外洩時，改 `.env` 後重啟即可換掉
- 現場收到的照片和資料存在主機的 `data/`，不會進 repo
