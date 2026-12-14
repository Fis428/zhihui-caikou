import { useEffect, useState } from 'react';
import { USAGE_LABEL, source, type Capture, type ExportSummary, type Usage } from '../../data';
import type { AppData } from '../../lib/useAppData';
import { ChefChip, aiText, hhmm, useToast, ymd } from '../../lib/ui';

/** 資料：依出菜／不出菜分兩欄看照片，可修正菜名、指定用途，並匯出訓練資料 */
export default function DataBrowser({ data }: { data: AppData }) {
  const toast = useToast();
  const [fDish, setFDish] = useState('');
  const [fStore, setFStore] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [exp, setExp] = useState<ExportSummary | null>(null);
  const v = data.captures.filter(c => (!fDish || c.dishId === fDish) && (!fStore || c.storeId === fStore));
  const x = data.captures.find(c => c.id === open);
  const name = (id: string) => data.dishes.find(d => d.id === id)?.name ?? id;

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);

  const card = (c: Capture) => (
    <button className="th" key={c.id} onClick={() => setOpen(c.id)}>
      <img src={c.imageUrl} alt={name(c.dishId)} />{hhmm(c.capturedAt)}・{c.weightG} g
      {c.annotation.reasons.length > 0 && <><br /><span className="chip ng">{c.annotation.reasons.join('、')}</span></>}
    </button>
  );
  const col = (k: 'O' | 'X', t: string, cls: string) => {
    const a = v.filter(c => c.decision.verdict === k);
    return (
      <div>
        <h3 className={cls}>{t} {a.length}</h3>
        {a.length ? <div className="grid">{a.map(card)}</div> : <div className="empty">沒有資料</div>}
      </div>
    );
  };

  return (
    <section className="wrap">
      <div className="filt">
        <div className="seg">
          <button aria-pressed={!fDish} onClick={() => setFDish('')}>全部</button>
          {data.dishes.map(D => <button key={D.id} aria-pressed={fDish === D.id} onClick={() => setFDish(D.id)}>{D.name}</button>)}
        </div>
        <select aria-label="門市" value={fStore} onChange={e => setFStore(e.target.value)}>
          <option value="">全部門市</option>
          {data.stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <div className="vs">{col('O', '出菜', 'ok')}{col('X', '不出菜', 'ng')}</div>

      <div className="panel exp">
        <div>
          <h3 className="ph" style={{ margin: 0 }}>匯出訓練資料</h3>
          <span className="meta">每道菜一個資料夾，附 manifest.csv（照片、菜名、師傅判定、理由、用途），直接給 Colab 用</span>
          {exp && (
            <div className="meta" style={{ marginTop: 6 }}>
              共 <b>{exp.total}</b> 張：{exp.byDish.map(r => `${r.name} 訓練 ${r.train}／測試 ${r.test}／驗收 ${r.accept}`).join('；')}
              {source.kind === 'mock' && '（示範版只算張數，不產生檔案）'}
            </div>
          )}
        </div>
        <button className="btn dark" onClick={async () => {
          const r = await source.exportTrainingSet({ dishId: fDish || undefined });
          setExp(r);
          if (r.downloadUrl) window.open(r.downloadUrl, '_blank');
        }}>匯出{fDish ? name(fDish) : '全部'}</button>
      </div>

      {x && (
        <div className="ov" onClick={e => { if (e.target === e.currentTarget) setOpen(null); }}>
          <div className="mdl" role="dialog" aria-modal="true" aria-label="出餐紀錄">
            <img src={x.imageUrl} alt={name(x.dishId)} />
            <div>
              <h3 style={{ margin: '0 0 12px', fontSize: 22 }}>{name(x.dishId)}</h3>
              <dl className="kv">
                <dt>菜名</dt>
                <dd>
                  <select aria-label="菜名" value={x.dishId} onChange={async e => {
                    await source.annotate(x.id, { dishId: e.target.value }); toast('已修正菜名'); await data.reload();
                  }}>
                    {data.dishes.map(D => <option key={D.id} value={D.id}>{D.name}</option>)}
                  </select>
                </dd>
                <dt>編號</dt><dd>{x.id}</dd>
                <dt>門市</dt><dd>{data.stores.find(s => s.id === x.storeId)?.name}・{x.deviceId}</dd>
                <dt>時間</dt><dd>{ymd(x.capturedAt)} {hhmm(x.capturedAt)}</dd>
                <dt>重量</dt><dd>{x.weightG} g</dd>
                <dt>師傅</dt><dd><ChefChip c={x} />{x.decision.override ? ' 改判' : x.decision.auto ? ' 自動（沒按）' : ''}</dd>
                <dt>AI</dt><dd>{aiText(x)}</dd>
                <dt>理由</dt><dd>{x.annotation.reasons.length ? x.annotation.reasons.join('、') : x.annotation.unknown ? '看不出原因' : '—'}</dd>
                <dt>用途</dt>
                <dd>
                  <select aria-label="用途" value={x.annotation.usage} onChange={async e => {
                    await source.annotate(x.id, { usage: e.target.value as Usage }); toast('已更新'); await data.reload();
                  }}>
                    {(Object.keys(USAGE_LABEL) as Usage[]).map(u => <option key={u} value={u}>{USAGE_LABEL[u]}</option>)}
                  </select>
                </dd>
              </dl>
              <button className="btn dark" style={{ marginTop: 16 }} autoFocus onClick={() => setOpen(null)}>關閉</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
