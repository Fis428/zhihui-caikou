import { useCallback, useEffect, useRef, useState } from 'react';
import { source, type AnnotatePatch, type Capture } from '../../data';
import type { AppData } from '../../lib/useAppData';
import { hhmm, useToast, ymd } from '../../lib/ui';

const BATCH = 100;

/** 標菜名：看照片按菜名，按完自動到下一張。跨所有日期，由舊到新 */
export default function LabelDish({ data }: { data: AppData }) {
  const toast = useToast();
  const [queue, setQueue] = useState<Capture[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [done, setDone] = useState<{ c: Capture; index: number }[]>([]);   // 可復原的紀錄
  const [busy, setBusy] = useState(false);
  const saved = useRef(new Set<string>());     // 這次已經標過的，避免更新時又跑回清單
  const dishes = data.dishes.filter(d => d.active);

  const load = useCallback(async () => {
    try {
      const todo = await source.listCaptures({ label: 'todo', limit: BATCH });
      // 只把沒看過的接在後面，正在標的那張和順序不會跳掉
      setQueue(q => {
        const seen = new Set([...(q ?? []).map(c => c.id), ...saved.current]);
        return [...(q ?? []), ...todo.filter(c => !seen.has(c.id))];
      });
    } catch { toast('讀取失敗，請重新整理'); }
  }, [toast]);
  // 有新照片進來就自動補進清單
  useEffect(() => { void load(); }, [load, data.summary.total]);

  const cur = queue?.find(c => c.id === sel) ?? queue?.[0];
  const index = cur && queue ? queue.indexOf(cur) : 0;

  async function save(patch: AnnotatePatch, msg: string) {
    if (!cur || !queue || busy) return;
    setBusy(true);
    try {
      await source.annotate(cur.id, patch);
      saved.current.add(cur.id);
      const rest = queue.filter(c => c.id !== cur.id);
      setQueue(rest);
      setSel(rest[Math.min(index, rest.length - 1)]?.id ?? null);
      setDone(d => [...d, { c: cur, index }]);
      toast(msg);
      if (!rest.length) await load();
      void data.reload();
    } catch { toast('沒有存到，請再按一次'); }
    setBusy(false);
  }

  async function undo() {
    const last = done[done.length - 1];
    if (!last || busy) return;
    setBusy(true);
    try {
      const c = await source.annotate(last.c.id, { dishId: null, usage: null });
      saved.current.delete(c.id);
      setQueue(q => { const n = (q ?? []).filter(x => x.id !== c.id); n.splice(last.index, 0, c); return n; });
      setSel(c.id);
      setDone(d => d.slice(0, -1));
      toast('已復原上一張');
      void data.reload();
    } catch { toast('復原失敗，請再試一次'); }
    setBusy(false);
  }

  // 鍵盤：1–9 選菜、0 不使用、Z 復原
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const d = dishes[Number(e.key) - 1];
      if (d) void save({ dishId: d.id }, d.name);
      else if (e.key === '0') void save({ usage: 'skip' }, '不使用這張');
      else if (e.key.toLowerCase() === 'z') void undo();
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  });

  if (!queue) return <div className="empty">讀取中</div>;
  const undoBtn = <button className="btn" disabled={!done.length || busy} onClick={undo}>復原上一張</button>;
  if (!cur) {
    return (
      <div className="empty">
        <p style={{ marginTop: 0 }}>{data.summary.total ? '菜名都標完了' : '還沒有照片，拍照站上傳後會出現在這裡'}</p>
        {done.length > 0 && undoBtn}
      </div>
    );
  }
  const guess = cur.prediction ? data.dishes.find(d => d.id === cur.prediction!.dishId) : undefined;

  return (
    <div className="rv">
      <div className="ql">
        {queue.map(c => (
          <button className="qi" key={c.id} aria-current={c.id === cur.id} onClick={() => setSel(c.id)}>
            <img src={c.thumbUrl} alt="" loading="lazy" />
            <span>{ymd(c.capturedAt).slice(5)} {hhmm(c.capturedAt)}<br />{c.weightG} g</span>
          </button>
        ))}
      </div>
      <div className="panel">
        <div className="work">
          <div>
            <img src={cur.imageUrl} alt="這盤菜的俯拍照" />
            <p className="meta" style={{ margin: '8px 0 0' }}>
              {ymd(cur.capturedAt)} {hhmm(cur.capturedAt)}・<b>{cur.weightG} g</b>・{cur.id}
            </p>
          </div>
          <div>
            <h3>這是哪道菜？</h3>
            <p className="meta" style={{ margin: '0 0 12px' }}>
              還有 <b>{Math.max(data.summary.todo, queue.length)}</b> 張
              {guess && <>・模型猜 <b>{guess.name}</b>（{Math.round(cur.prediction!.confidence * 100)}%）</>}
            </p>
            <div className="pick">
              {dishes.map((d, i) => (
                <button key={d.id} disabled={busy} className={d.id === guess?.id ? 'guess' : ''}
                  onClick={() => save({ dishId: d.id }, d.name)}>
                  <span>{d.name}</span>{i < 9 && <kbd>{i + 1}</kbd>}
                </button>
              ))}
            </div>
            <div className="row">
              <button className="btn" disabled={busy} onClick={() => save({ usage: 'skip' }, '不使用這張')}>不使用這張</button>
              {undoBtn}
            </div>
            <p className="meta" style={{ marginBottom: 0 }}>
              照片模糊、空盤或被手擋住，選「不使用這張」。清單沒有的菜，先到 <a href="#dishes">菜品</a> 新增。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
