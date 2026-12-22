import type { DataSource } from './source';
import type { Capture, Device, Dish, ExportSummary, Prediction, Settings, Store, Summary, Verdict } from './types';
import { closePrevious, defaultUsage, needsDish } from './rules';

/**
 * 示範資料來源：不用後端，資料存在瀏覽器（localStorage）。
 * 照片是 12/4 實拍的 3 道菜，其餘數字都是示範用。
 */

const KEY = 'caikou-demo-v3';
const MODEL = 'demo-0';   // 示範用模型版本名稱

const STORES: Store[] = [
  { id: 'fxb', name: '復興北外婆家裕誠店' },
];

const DISHES: Dish[] = [
  { id: 'gongbao', name: '宮保雞丁', plate: '白盤紅花邊', avgWeightG: 600, active: true, sampleImage: 'img/gb1.jpg',
    reasons: ['太油', '焦', '份量不足', '盤緣髒', '缺料'] },
  { id: 'clam', name: '三杯花蛤', plate: '白盤紅花邊', avgWeightG: 700, active: true, sampleImage: 'img/hg1.jpg',
    reasons: ['湯汁太多', '份量不足', '九層塔不足', '盤緣髒'] },
  { id: 'trio', name: '三杯三兄弟', plate: '黑砂鍋', avgWeightG: 640, active: true, sampleImage: 'img/sb1.jpg',
    reasons: ['太油', '焦', '份量不足', '九層塔不足'] },
];

const IMAGES: Record<string, string[]> = {
  gongbao: ['img/gb1.jpg', 'img/gb2.jpg'],
  clam: ['img/hg1.jpg', 'img/hg2.jpg'],
  trio: ['img/sb1.jpg', 'img/sb2.jpg'],
};

const DEVICES = (last: string | null): Device[] => [
  { id: 'PI-01', storeId: 'fxb', online: true, lastUploadAt: last, pending: 0, sdUsedPct: 38, activeSince: '2026-12-24' },
];

interface State {
  dishes: Dish[];
  captures: Capture[];
  settings: Settings;
  seq: number;
  rnd: number;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const atMinute = (date: string, m: number) =>
  `${date}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00+08:00`;
const minuteOf = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));

function rand(s: State) {
  s.rnd = (s.rnd * 16807) % 2147483647;
  return s.rnd / 2147483647;
}

function makeId(s: State, date: string) {
  s.seq += 1;
  return `D-${date.slice(2).replaceAll('-', '')}-${String(s.seq).padStart(4, '0')}`;
}

function seed(): State {
  const s: State = { dishes: structuredClone(DISHES), captures: [], settings: { passMode: 'collect' }, seq: 0, rnd: 11 };
  const date = today();
  // 和 12/10 原型同一組示範情境
  const CHEF_X: Record<number, string> = { 3: '太油', 9: '焦', 14: '份量不足', 20: '盤緣髒', 27: '太油' };
  const AI_X: Record<number, string> = { 3: '太油', 9: '焦', 20: '盤緣髒', 27: '太油', 6: '焦', 24: '份量不足' };
  let m = 11 * 60 + 2;
  for (let i = 0; i < 31; i++) {
    const D = s.dishes[Math.floor(rand(s) * 3)];
    m += 3 + Math.floor(rand(s) * 4);
    let reason = CHEF_X[i] ?? AI_X[i] ?? null;
    if (reason && !D.reasons.includes(reason)) reason = D.reasons[0];
    const ai: Verdict = i in AI_X ? 'X' : i === 11 ? '?' : 'O';
    const id = makeId(s, date);
    const weight = Math.round(D.avgWeightG + (rand(s) - 0.5) * 70 - (reason === '份量不足' ? 120 : 0));
    const chef = CHEF_X[i] ? 'X' as const : null;
    s.captures.push({
      id, storeId: 'fxb', deviceId: 'PI-01', dishId: D.id, ...labelOf(i < 12, atMinute(date, m)),
      capturedAt: atMinute(date, m), removedAt: null, weightG: weight, ...img(IMAGES[D.id][i % 2]),
      prediction: pred(D.id, ai, ai === 'X' ? reason : null, rand(s)),
      decision: { verdict: chef, override: false, auto: chef === null, decidedAt: atMinute(date, m + 1) },
      annotation: { reasons: i === 3 ? ['太油'] : i === 9 ? ['焦'] : [], unknown: false, review: null, usage: defaultUsage(id) },
    });
  }
  // 最後一盤還在台上
  s.captures[s.captures.length - 1].decision = { verdict: null, override: false, auto: false, decidedAt: null };
  return s;
}

const img = (u: string) => ({ imageUrl: u, thumbUrl: u });
const labelOf = (done: boolean, at: string) => done
  ? { dishSource: 'team' as const, labeledBy: 'liang', labeledAt: at }
  : { dishSource: 'model' as const, labeledBy: null, labeledAt: null };

function pred(dishId: string, verdict: Verdict, reason: string | null, r: number): Prediction {
  const confidence = verdict === '?' ? 0.45 + r * 0.1 : verdict === 'X' ? 0.7 + r * 0.2 : 0.85 + r * 0.14;
  return { dishId, verdict, reason, confidence: Math.round(confidence * 100) / 100, modelVersion: MODEL };
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (s.captures?.[0]?.capturedAt.startsWith(today())) return s;
    }
  } catch { /* 瀏覽器不讓存就用記憶體 */ }
  return seed();
}

const labelState = (c: Capture) => c.annotation.usage === 'skip' ? 'skip' : c.dishSource === 'team' ? 'done' : 'todo';

export function createMockSource(): DataSource {
  let s = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } };
  const find = (id: string) => {
    const c = s.captures.find(x => x.id === id);
    if (!c) throw new Error(`找不到 ${id}`);
    return c;
  };
  const ok = <T,>(v: T) => Promise.resolve(structuredClone(v));
  const nowIso = () => new Date().toISOString();

  return {
    kind: 'mock',

    login: (account) => ok({ account: account || 'team' }),
    me: () => Promise.resolve(null),
    logout: () => Promise.resolve(),

    listStores: () => ok(STORES),
    listDevices: () => ok(DEVICES(s.captures[s.captures.length - 1]?.capturedAt ?? null)),

    listDishes: () => ok(s.dishes),
    createDish: ({ name, plate }) => {
      const d: Dish = { id: `dish-${Date.now()}`, name, plate, avgWeightG: 600, active: true, sampleImage: null, reasons: ['份量不足', '盤緣髒'] };
      s.dishes.push(d); save(); return ok(d);
    },
    updateDish: (id, patch) => {
      const d = s.dishes.find(x => x.id === id);
      if (!d) return Promise.reject(new Error('找不到菜品'));
      Object.assign(d, patch); save(); return ok(d);
    },

    listCaptures: (q = {}) => ok(s.captures.filter(c =>
      (!q.storeId || c.storeId === q.storeId) && (!q.dishId || c.dishId === q.dishId) &&
      (q.label ? labelState(c) === q.label && (!q.date || c.capturedAt.startsWith(q.date)) : c.capturedAt.startsWith(q.date ?? today())))
      .slice(0, q.limit ?? 1000)),

    summary: () => {
      const by = (f: (c: Capture) => boolean) => s.captures.filter(f).length;
      const dates = [...new Set(s.captures.map(c => c.capturedAt.slice(0, 10)))].sort().reverse();
      const res: Summary = {
        total: s.captures.length, todo: by(needsDish), labeled: by(c => labelState(c) === 'done'), skipped: by(c => labelState(c) === 'skip'),
        days: dates.map(date => ({ date, total: by(c => c.capturedAt.startsWith(date)), todo: by(c => c.capturedAt.startsWith(date) && needsDish(c)) })),
        byDish: s.dishes.map(d => ({ dishId: d.id, labeled: by(c => c.dishId === d.id && labelState(c) === 'done') })),
      };
      return ok(res);
    },

    decide: (id, verdict, opts = {}) => {
      const c = find(id);
      c.decision = { verdict, override: !!opts.override, auto: false, decidedAt: verdict ? nowIso() : null };
      save(); return ok(c);
    },

    requestRetake: () => Promise.resolve(),

    annotate: (id, patch) => {
      const c = find(id);
      const { dishId, usage, ...rest } = patch;
      if (dishId) Object.assign(c, { dishId, ...labelOf(true, nowIso()) });
      if (dishId === null) Object.assign(c, { dishId: c.prediction?.dishId ?? '', ...labelOf(false, '') });
      c.annotation = { ...c.annotation, ...rest, usage: usage === null ? defaultUsage(id) : usage ?? c.annotation.usage };
      save(); return ok(c);
    },

    getSettings: () => ok(s.settings),
    saveSettings: (v) => { s.settings = { ...v }; save(); return ok(s.settings); },

    exportTrainingSet: (q = {}) => {
      const rows = s.dishes.filter(d => !q.dishId || d.id === q.dishId).map(d => {
        const cs = s.captures.filter(c => c.dishId === d.id && labelState(c) === 'done');
        return { dishId: d.id, name: d.name,
          train: cs.filter(c => c.annotation.usage === 'train').length,
          test: cs.filter(c => c.annotation.usage === 'test').length,
          accept: cs.filter(c => c.annotation.usage === 'accept').length };
      });
      const res: ExportSummary = { total: rows.reduce((a, r) => a + r.train + r.test + r.accept, 0), byDish: rows, downloadUrl: null };
      return ok(res);
    },

    demo: {
      async nextPlate(storeId) {
        const date = s.captures[0]?.capturedAt.slice(0, 10) ?? today();
        const mine = s.captures.filter(c => c.storeId === storeId);
        const prev = mine[mine.length - 1];
        if (prev) closePrevious(prev, s.settings.passMode, nowIso());
        const pool = s.dishes.filter(d => d.active && IMAGES[d.id]);
        const D = pool[Math.floor(rand(s) * pool.length)] ?? s.dishes[0];
        const r = rand(s);
        const verdict: Verdict = r < 0.12 ? 'X' : r < 0.18 ? '?' : 'O';
        const reason = verdict === 'X' ? D.reasons[Math.floor(rand(s) * D.reasons.length)] ?? null : null;
        const lastAll = s.captures[s.captures.length - 1];
        const m = (lastAll ? minuteOf(lastAll.capturedAt) : 11 * 60) + 2 + Math.floor(rand(s) * 4);
        const id = makeId(s, date);
        s.captures.push({
          id, storeId, deviceId: 'PI-01', dishId: D.id, ...labelOf(false, ''), removedAt: null,
          capturedAt: atMinute(date, Math.min(m, 23 * 60 + 59)),
          weightG: Math.round(D.avgWeightG + (rand(s) - 0.5) * 70 - (reason === '份量不足' ? 120 : 0)),
          ...img(IMAGES[D.id][Math.floor(rand(s) * 2)]),
          prediction: pred(D.id, verdict, reason, rand(s)),
          decision: { verdict: null, override: false, auto: false, decidedAt: null },
          annotation: { reasons: [], unknown: false, review: null, usage: defaultUsage(id) },
        });
        save();
      },
      async reset() { s = seed(); save(); },
    },
  };
}
