import type { DataSource } from './source';
import type { Capture, Device, Dish, ExportSummary, Settings, Store, Summary } from './types';

/**
 * 正式資料來源：呼叫主機上的後端（api/，FastAPI）。
 * 所有路徑都在 VITE_API_BASE 底下（預設 /api，由 Caddy 轉給後端）。
 * 登入狀態是 HttpOnly cookie，瀏覽器自動帶，這裡不碰金鑰。
 * 接口清單見 README.md「資料接口」與 api/app/main.py。
 */
export class HttpError extends Error {
  constructor(readonly status: number, detail: unknown) { super(typeof detail === 'string' ? detail : `錯誤 ${status}`); }
}

export function createHttpSource(base = '/api'): DataSource {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new HttpError(res.status, (await res.json().catch(() => null))?.detail ?? `${method} ${path} → ${res.status}`);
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

    login: (account, password) => call<{ account: string }>('POST', '/auth/login', { account, password }),
    logout: () => call<void>('POST', '/auth/logout'),
    async me() {
      try { return await call<{ account: string }>('GET', '/auth/me'); }
      catch (e) { if (e instanceof HttpError && e.status === 401) return null; throw e; }
    },

    listStores: () => call<Store[]>('GET', '/stores'),
    listDevices: () => call<Device[]>('GET', '/devices'),

    listDishes: () => call<Dish[]>('GET', '/dishes'),
    createDish: (input) => call<Dish>('POST', '/dishes', input),
    updateDish: (id, patch) => call<Dish>('PATCH', `/dishes/${encodeURIComponent(id)}`, patch),

    listCaptures: (q = {}) => call<Capture[]>('GET', `/captures${qs({ storeId: q.storeId, dishId: q.dishId, date: q.date, label: q.label, limit: q.limit?.toString() })}`),
    summary: () => call<Summary>('GET', '/summary'),

    decide: (id, verdict, opts = {}) =>
      call<Capture>('POST', `/captures/${encodeURIComponent(id)}/decision`, { verdict, override: !!opts.override }),

    requestRetake: (storeId) => call<void>('POST', `/stores/${encodeURIComponent(storeId)}/retake`),

    annotate: (id, patch) => call<Capture>('PATCH', `/captures/${encodeURIComponent(id)}/annotation`, patch),

    getSettings: () => call<Settings>('GET', '/settings'),
    saveSettings: (s) => call<Settings>('PUT', '/settings', s),

    exportTrainingSet: (q = {}) => call<ExportSummary>('POST', '/exports', { dishId: q.dishId ?? null }),
  };
}
