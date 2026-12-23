import { useCallback, useEffect, useRef, useState } from 'react';
import { source, type Capture, type Device, type Dish, type Settings, type Store, type Summary } from '../data';
import { HttpError } from '../data/http';

export interface AppData {
  stores: Store[];
  devices: Device[];
  dishes: Dish[];
  captures: Capture[];   // 選定日期的紀錄，由舊到新
  summary: Summary;      // 全部日期的標註進度
  settings: Settings;
  ready: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

const EMPTY: Omit<AppData, 'reload'> = {
  stores: [], devices: [], dishes: [], captures: [], settings: { passMode: 'collect' },
  summary: { total: 0, todo: 0, labeled: 0, skipped: 0, days: [], byDish: [] }, ready: false, error: null,
};

/** 登入後載入畫面需要的資料；動作完成後呼叫 reload() 更新。登入過期時呼叫 onExpired */
export function useAppData(enabled: boolean, date: string, pollMs: number, onExpired: () => void): AppData {
  const [state, setState] = useState(EMPTY);
  const latest = useRef(0);
  const pending = useRef(0);
  const expired = useRef(onExpired);
  expired.current = onExpired;

  const reload = useCallback(async () => {
    pending.current++;
    const n = ++latest.current;     // 只採用最後一次的結果，避免切日期時舊資料蓋回來
    try {
      const [stores, devices, dishes, captures, settings, summary] = await Promise.all([
        source.listStores(), source.listDevices(), source.listDishes(), source.listCaptures({ date }),
        source.getSettings(), source.summary(),
      ]);
      if (n === latest.current) setState({ stores, devices, dishes, captures, settings, summary, ready: true, error: null });
    } catch (e) {
      if (n !== latest.current) return;
      if (e instanceof HttpError && e.status === 401) expired.current();
      else setState(s => ({ ...s, ready: true, error: e instanceof Error ? e.message : String(e) }));
    } finally {
      pending.current--;
    }
  }, [date]);

  useEffect(() => {
    if (enabled) void reload();
    else setState(EMPTY);
  }, [enabled, reload]);
  useEffect(() => {
    if (!enabled || !pollMs) return;
    // 網路慢時上一次還沒回來就先不問，不然結果會一直被下一次蓋掉
    const t = window.setInterval(() => { if (!pending.current) void reload(); }, pollMs);
    return () => window.clearInterval(t);
  }, [enabled, pollMs, reload]);
  return { ...state, reload };
}
