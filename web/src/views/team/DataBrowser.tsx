import { useEffect, useState } from 'react';
import { USAGE_LABEL, source, type AnnotatePatch, type Capture, type ExportSummary, type Usage } from '../../data';
import type { AppData } from '../../lib/useAppData';
import { ChefChip, LabelChip, aiText, hhmm, localDate, useToast, ymd } from '../../lib/ui';

type Show = 'all' | 'todo' | 'done' | 'skip';
const SHOW: [Show, string][] = [['all', '全部'], ['todo', '待標'], ['done', '已標'], ['skip', '不使用']];
const stateOf = (c: Capture): Show => c.annotation.usage === 'skip' ? 'skip' : c.dishSource === 'team' ? 'done' : 'todo';

interface Props { data: AppData; date: string; setDate: (d: string) => void }

/** 資料：選日期看照片（新的在前面），可修正菜名、指定用途，並匯出訓練資料 */
export default function DataBrowser({ data, date, setDate }: Props) {
  const toast = useToast();
  const [fDish, setFDish] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [exp, setExp] = useState<ExportSummary | null>(null);
  const v = [...data.captures].reverse().filter(c => (!fDish || c.dishId === fDish) && (show === 'all' || stateOf(c) === show));
  const x = data.captures.find(c => c.id === open);
  const name = (id: string) => data.dishes.find(d => d.id === id)?.name ?? '還沒有菜名';
  const today = localDate();
  const days = data.summary.days;
  const options = [...new Set([today, date, ...days.map(d => d.date)])].sort().reverse();

  async function patch(id: string, p: AnnotatePatch, msg: string) {
    try { await source.annotate(id, p); toast(msg); } catch { toast('沒有存到，請再試一次'); }
    await data.reload();
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, []);

  return (
    <section className="wrap">
      <div className="filt">
        <select aria-label="日期" value={date} onChange={e => { setDate(e.target.value); setOpen(null); }}>
          {options.map(d => {
            const n = days.find(x => x.date === d)?.total ?? 0;
            return <option key={d} value={d}>{d.replaceAll('-', '/')}{d === today ? '（今天）' : ''}・{n} 張</option>;
          })}
        </select>
        <div className="seg">
          {SHOW.map(([k, t]) => (
            <button key={k} aria-pressed={show === k} onClick={() => setShow(k)}>
              {t} {k === 'all' ? data.captures.length : data.captures.filter(c => stateOf(c) === k).length}
            </button>
          ))}
        </div>
        <select aria-label="菜品" value={fDish} onChange={e => setFDish(e.target.value)}>
          <option value="">全部菜品</option>
          {data.dishes.map(D => <option key={D.id} value={D.id}>{D.name}</option>)}
        </select>
      </div>
      {v.length ? (
        <div className="grid">
          {v.map(c => (
            <button className="th" key={c.id} onClick={() => setOpen(c.id)}>
              <img src={c.thumbUrl} alt="" loading="lazy" />
              {name(c.dishId)}<br />{hhmm(c.capturedAt)}・{c.weightG} g<br /><LabelChip c={c} />
            </button>
          ))}
        </div>
      ) : <div className="empty">{data.captures.length ? '這個條件沒有照片' : '這一天沒有照片，可以換個日期'}</div>}

      <div className="panel exp">
        <div>
          <h3 className="ph" style={{ margin: 0 }}>匯出訓練資料</h3>
          <span className="meta">包含所有日期、已確認菜名的 {data.summary.labeled} 張。每道菜一個資料夾，附 manifest.csv，直接給 Colab 用</span>
          {exp && (
            <div className="meta" style={{ marginTop: 6 }}>
              共 <b>{exp.total}</b> 張：{exp.byDish.map(r => `${r.name} 訓練 ${r.train}／測試 ${r.test}／驗收 ${r.accept}`).join('；')}
              {source.kind === 'mock' && '（示範版只算張數，不產生檔案）'}
            </div>
          )}
        </div>
        <button className="btn dark" onClick={async () => {
          try {
            const r = await source.exportTrainingSet({ dishId: fDish || undefined });
            setExp(r);
            if (r.downloadUrl) location.assign(r.downloadUrl);
          } catch { toast('匯出失敗，請再試一次'); }
        }} disabled={!data.summary.labeled}>匯出{fDish ? name(fDish) : '全部'}</button>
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
                  <select aria-label="菜名" value={x.dishSource === 'team' ? x.dishId : ''}
                    onChange={e => patch(x.id, { dishId: e.target.value || null }, e.target.value ? '已確認菜名' : '已改回待標')}>
                    <option value="">待標{x.dishId ? `（模型猜 ${name(x.dishId)}）` : ''}</option>
                    {data.dishes.map(D => <option key={D.id} value={D.id}>{D.name}</option>)}
                  </select>
                </dd>
                <dt>標註</dt><dd>{x.labeledBy ? `${x.labeledBy}・${ymd(x.labeledAt!)} ${hhmm(x.labeledAt)}` : '—'}</dd>
                <dt>編號</dt><dd>{x.id}</dd>
                <dt>門市</dt><dd>{data.stores.find(s => s.id === x.storeId)?.name}・{x.deviceId}</dd>
                <dt>時間</dt><dd>{ymd(x.capturedAt)} {hhmm(x.capturedAt)}</dd>
                <dt>重量</dt><dd>{x.weightG} g</dd>
                <dt>出菜</dt><dd><ChefChip c={x} />{x.decision.override ? ' 改判' : ''}</dd>
                <dt>AI</dt><dd>{aiText(x)}</dd>
                <dt>理由</dt><dd>{x.annotation.reasons.length ? x.annotation.reasons.join('、') : x.annotation.unknown ? '看不出原因' : '—'}</dd>
                <dt>用途</dt>
                <dd>
                  <select aria-label="用途" value={x.annotation.usage} onChange={e => patch(x.id, { usage: e.target.value as Usage }, '已更新')}>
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
