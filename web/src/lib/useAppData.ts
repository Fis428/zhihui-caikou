import { useCallback, useEffect, useState } from 'react';
import { source, type Capture, type Device, type Dish, type Settings, type Store } from '../data';

export interface AppData {
  stores: Store[];
  devices: Device[];
  dishes: Dish[];
  captures: Capture[];   // 今天所有門市，由舊到新
  settings: Settings;
  ready: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

/** 一次載入畫面需要的資料；動作完成後呼叫 reload() 更新 */
export function useAppData(pollMs = 0): AppData {
  const [state, setState] = useState<Omit<AppData, 'reload'>>({
    stores: [], devices: [], dishes: [], captures: [], settings: { passMode: 'collect' }, ready: false, error: null,
  });
  const reload = useCallback(async () => {
    try {
      const [stores, devices, dishes, captures, settings] = await Promise.all([
        source.listStores(), source.listDevices(), source.listDishes(), source.listCaptures(), source.getSettings(),
      ]);
      setState({ stores, devices, dishes, captures, settings, ready: true, error: null });
    } catch (e) {
      setState(s => ({ ...s, ready: true, error: e instanceof Error ? e.message : String(e) }));
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    if (!pollMs) return;
    const t = window.setInterval(() => void reload(), pollMs);
    return () => window.clearInterval(t);
  }, [pollMs, reload]);
  return { ...state, reload };
}
