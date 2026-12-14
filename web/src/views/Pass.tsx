import { useEffect, useState } from 'react';
import { source, type Capture } from '../data';
import type { AppData } from '../lib/useAppData';
import { ChefChip, SAY, dishName, hhmm, useToast } from '../lib/ui';

interface Props { data: AppData; storeId: string; onExit: () => void }

/** 菜口平板：一次一盤，照片在左、動作在右 */
export default function Pass({ data, storeId, onExit }: Props) {
  const toast = useToast();
  const [undo, setUndo] = useState<{ id: string; prev: Capture['decision']['verdict']; label: string }[]>([]);
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => { const t = window.setInterval(() => setClock(new Date()), 20000); return () => window.clearInterval(t); }, []);

  const store = data.stores.find(s => s.id === storeId);
  const mine = data.captures.filter(c => c.storeId === storeId);
  const cur = mine[mine.length - 1];
  const live = data.settings.passMode === 'ai';
  const rejected = mine.filter(c => c.decision.verdict === 'X').length;

  async function setVerdict(c: Capture, v: 'O' | 'X' | null, override = false) {
    setUndo(u => [...u, { id: c.id, prev: c.decision.verdict, label: `${dishName(data.dishes, c.dishId)} ${hhmm(c.capturedAt)}` }]);
    await source.decide(c.id, v, { override });
    await data.reload();
  }

  async function doUndo() {
    const a = undo[undo.length - 1];
    if (!a) return;
    setUndo(u => u.slice(0, -1));
    await source.decide(a.id, a.prev);
    await data.reload();
    toast(`已撤銷 ${a.label}`);
  }

  let action = null;
  if (cur && !live) {
    const on = cur.decision.verdict === 'X';
    action = (
      <>
        <button className="stop" aria-pressed={on} onClick={() => setVerdict(cur, on ? null : 'X')}>
          {on ? '不出菜 ✓' : '不出菜'}<small>{on ? '再按一次取消' : ' '}</small>
        </button>
        <div className="two">
          <button className="btn" disabled={!undo.length} onClick={doUndo}>撤銷上一筆</button>
          <button className="btn" onClick={async () => { await source.requestRetake(storeId); toast('重拍中'); }}>重拍</button>
        </div>
      </>
    );
  } else if (cur && cur.prediction?.verdict === '?' && !cur.decision.verdict) {
    action = (
      <>
        <div className="verdict amb"><span className="big">請確認</span><span className="why">{dishName(data.dishes, cur.dishId)}</span></div>
        <div className="two">
          <button className="btn okb" onClick={() => setVerdict(cur, 'O')}>出菜</button>
          <button className="btn ngb" onClick={() => setVerdict(cur, 'X')}>不出菜</button>
        </div>
      </>
    );
  } else if (cur) {
    const eff = cur.decision.verdict ?? cur.prediction?.verdict ?? 'O';
    const ok = eff === 'O';
    const over = cur.decision.override;
    const why = over ? '師傅改判' : ok ? ' ' : (SAY[cur.prediction?.reason ?? ''] ?? cur.prediction?.reason ?? '');
    action = (
      <>
        <div className={`verdict ${ok ? 'ok' : 'ng'}`}><span className="big">{ok ? '可出菜' : '不出菜'}</span><span className="why">{why}</span></div>
        <button className="btn wide" onClick={() => over ? setVerdict(cur, null) : setVerdict(cur, ok ? 'X' : 'O', true)}>
          {over ? '撤銷改判' : ok ? '改判：不出菜' : '改判：出菜'}
        </button>
      </>
    );
  }

  const ring = live && cur?.prediction?.verdict === 'X' && !cur.decision.override;

  return (
    <section>
      <div className="pbar">
        <strong>{store?.name}</strong>
        <span className="md">{live ? 'AI 判定' : '收資料'}</span>
        <span className="cnt">今日 {mine.length} 盤・不出菜 {rejected}</span>
        <span className="clk">{String(clock.getHours()).padStart(2, '0')}:{String(clock.getMinutes()).padStart(2, '0')}</span>
        <button className="ghost" onClick={onExit}>離開</button>
      </div>
      <div className="pw">
        <div className="pass">
          <div className="dish">
            {cur ? (
              <>
                <img src={cur.imageUrl} alt={dishName(data.dishes, cur.dishId)} />
                {ring && <div className="ring" />}
                <div className="lab">
                  <span><b>{dishName(data.dishes, cur.dishId)}</b></span>
                  <span>{hhmm(cur.capturedAt)}・{cur.weightG} g</span>
                </div>
              </>
            ) : <div className="wait">等待拍照站送來第一盤</div>}
          </div>
          <div className="act">{action}</div>
        </div>
        <div className="rail">
          {mine.slice(0, -1).slice(-6).reverse().map(t => (
            <div className="tk" key={t.id}>
              <img src={t.imageUrl} alt="" />{dishName(data.dishes, t.dishId)}<br />{hhmm(t.capturedAt)} <ChefChip c={t} />
            </div>
          ))}
        </div>
      </div>
      {source.demo && (
        <button className="demo" onClick={async () => { await source.demo!.nextPlate(storeId); await data.reload(); }}>
          示範：下一盤 ▸
        </button>
      )}
    </section>
  );
}
