import type { DataSource } from './source';
import type { Capture, Device, Dish, ExportSummary, Settings, Store } from './types';

/**
 * 正式資料來源：呼叫公司主機上的後端（api/，FastAPI）。
 * 所有路徑都在 VITE_API_BASE 底下（預設 /api，由 nginx 轉給後端）。
 * 接口清單見 README.md「資料接口」與 api/app/main.py。
 */
export function createHttpSource(base = '/api'): DataSource {
  let token = '';

  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status}`);
    return res.status === 204 ? (undefined as T) : res.json();
  }
  const qs = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(o)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `?${s}` : '';
  };

  return {
    kind: 'http',

    async login(account, password) {
      const r = await call<{ account: string; token: string }>('POST', '/auth/login', { account, password });
      token = r.token;
      return { account: r.account };
    },

    listStores: () => call<Store[]>('GET', '/stores'),
    listDevices: () => call<Device[]>('GET', '/devices'),

    listDishes: () => call<Dish[]>('GET', '/dishes'),
    createDish: (input) => call<Dish>('POST', '/dishes', input),
    updateDish: (id, patch) => call<Dish>('PATCH', `/dishes/${encodeURIComponent(id)}`, patch),

    listCaptures: (q = {}) => call<Capture[]>('GET', `/captures${qs({ storeId: q.storeId, dishId: q.dishId, date: q.date })}`),

    decide: (id, verdict, opts = {}) =>
      call<Capture>('POST', `/captures/${encodeURIComponent(id)}/decision`, { verdict, override: !!opts.override }),

    requestRetake: (storeId) => call<void>('POST', `/stores/${encodeURIComponent(storeId)}/retake`),

    annotate: (id, patch) => call<Capture>('PATCH', `/captures/${encodeURIComponent(id)}/annotation`, patch),

    getSettings: () => call<Settings>('GET', '/settings'),
    saveSettings: (s) => call<Settings>('PUT', '/settings', s),

    exportTrainingSet: (q = {}) => call<ExportSummary>('POST', '/exports', { dishId: q.dishId ?? null }),
  };
}
