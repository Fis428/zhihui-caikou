import type {
  Annotation, Capture, CaptureQuery, Device, Dish, ExportSummary, Settings, Store,
} from './types';

/**
 * 資料來源介面。畫面只透過這個介面拿資料，不直接呼叫 fetch。
 *  - MockSource：示範資料，存在瀏覽器裡，開會展示用
 *  - HttpSource：接公司主機上的後端（api/），正式上線用
 * 切換方式：環境變數 VITE_DATA_SOURCE=mock | http
 */
export interface DataSource {
  readonly kind: 'mock' | 'http';

  /** 團隊登入（M1 示範版任何帳密都可進） */
  login(account: string, password: string): Promise<{ account: string }>;

  listStores(): Promise<Store[]>;
  listDevices(): Promise<Device[]>;

  listDishes(): Promise<Dish[]>;
  createDish(input: { name: string; plate: string }): Promise<Dish>;
  updateDish(id: string, patch: Partial<Omit<Dish, 'id'>>): Promise<Dish>;

  /** 出餐紀錄，依拍攝時間由舊到新 */
  listCaptures(q?: CaptureQuery): Promise<Capture[]>;

  /** 師傅決定：X = 不出菜、O = 出菜、null = 取消（回到待判） */
  decide(captureId: string, verdict: 'O' | 'X' | null, opts?: { override?: boolean }): Promise<Capture>;

  /** 請拍照站重拍目前這盤 */
  requestRetake(storeId: string): Promise<void>;

  /** 團隊標註：理由、看不出原因、不一致處理、用途、菜名修正 */
  annotate(captureId: string, patch: Partial<Annotation> & { dishId?: string }): Promise<Capture>;

  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<Settings>;

  /** 匯出訓練資料（給 Colab 用） */
  exportTrainingSet(q?: { dishId?: string }): Promise<ExportSummary>;

  /** 只有示範模式有：模擬拍照站送來下一盤、重設示範資料 */
  readonly demo?: {
    nextPlate(storeId: string): Promise<void>;
    reset(): Promise<void>;
  };
}
