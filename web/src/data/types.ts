/**
 * 智慧菜口 資料型別
 * 前端、後端 API（api/app/schemas.py）與資料庫（api/app/models.py）用同一套欄位名稱。
 * 改欄位時三處一起改。
 */

/** O = 出菜、X = 不出菜、? = 不確定（只有 AI 會給） */
export type Verdict = 'O' | 'X' | '?';

/** 照片用途：訓練 / 測試 / 驗收 / 不使用（模糊、空盤等，不進訓練資料） */
export type Usage = 'train' | 'test' | 'accept' | 'skip';
export const USAGE_LABEL: Record<Usage, string> = { train: '訓練', test: '測試', accept: '驗收', skip: '不使用' };

/** 餐廳端模式：收資料（只按不出菜）/ AI 判定（AI 先判、師傅可改判） */
export type PassMode = 'collect' | 'ai';

export interface Store {
  id: string;
  name: string;
}

/** 拍照站（樹莓派）。狀態由「心跳」接口回報 */
export interface Device {
  id: string;            // 例：PI-01
  storeId: string;
  online: boolean;
  lastUploadAt: string | null;   // ISO 時間
  pending: number;       // 還在 SD 卡、尚未上傳的張數
  sdUsedPct: number;     // SD 卡使用率 0–100
  activeSince: string;   // 啟用日 YYYY-MM-DD
}

export interface Dish {
  id: string;
  name: string;
  plate: string;         // 盛裝方式：白盤紅花邊 / 黑砂鍋 / 其他
  avgWeightG: number;    // 標準重量（公克）
  reasons: string[];     // 不出菜理由選項
  active: boolean;
  sampleImage: string | null;
}

/** 模型判定結果（邊緣端或主機端都寫回同一個接口） */
export interface Prediction {
  dishId: string;        // 模型認出的菜
  confidence: number;    // 0–1
  verdict: Verdict;
  reason: string | null; // 不出菜時的主要理由
  modelVersion: string;
}

/** 師傅在菜口的決定 */
export interface ChefDecision {
  verdict: 'O' | 'X' | null;   // null = 還在台上、尚未決定
  override: boolean;           // AI 判定模式下，師傅改判
  auto: boolean;               // 沒人按、盤子已端走。verdict 是 null 時不代表合格
  decidedAt: string | null;
}

/** 團隊標註 */
export interface Annotation {
  reasons: string[];
  unknown: boolean;                              // 看不出原因
  review: 'model_error' | 'spot_check' | null;   // 判定不一致的處理
  usage: Usage;
}

/** 一盤菜＝一筆出餐紀錄 */
export interface Capture {
  id: string;
  storeId: string;
  deviceId: string;
  dishId: string;        // 目前的菜名；空字串＝還沒有
  dishSource: 'model' | 'team' | null;   // model＝模型猜的、team＝人確認過
  labeledBy: string | null;
  labeledAt: string | null;
  capturedAt: string;    // ISO 時間
  removedAt: string | null;
  weightG: number;
  imageUrl: string;
  thumbUrl: string;      // 小圖，列表用
  prediction: Prediction | null;
  decision: ChefDecision;
  annotation: Annotation;
}

export interface Settings {
  passMode: PassMode;
}

export interface CaptureQuery {
  storeId?: string;
  dishId?: string;
  date?: string;         // YYYY-MM-DD，預設今天
  label?: 'todo' | 'done' | 'skip';   // 有給且沒給日期時，跨所有日期
  limit?: number;
}

/** 標註進度（全部日期） */
export interface Summary {
  total: number;
  todo: number;
  labeled: number;
  skipped: number;
  days: { date: string; total: number; todo: number }[];   // 新到舊
  byDish: { dishId: string; labeled: number }[];
}

/** 訓練資料匯出：每道菜一個資料夾＋manifest.csv */
export interface ExportSummary {
  total: number;
  byDish: { dishId: string; name: string; train: number; test: number; accept: number }[];
  downloadUrl: string | null;   // http 模式由後端產生 zip；示範模式為 null
}
