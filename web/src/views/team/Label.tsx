import { useState } from 'react';
import { isDisagreement, needsReason, source, type Capture } from '../../data';
import type { AppData } from '../../lib/useAppData';
import { SAY, aiText, hhmm, useToast } from '../../lib/ui';
import LabelDish from './LabelDish';

export type LabelTab = 'dish' | 'reason' | 'diff';
interface Props { data: AppData; tab: LabelTab; setTab: (t: LabelTab) => void }

/** 標註：標菜名（主要）；另有不出菜補理由、判定不一致，只在有資料時才需要處理 */
export default function Label({ data, tab, setTab }: Props) {
  const toast = useToast();
  const a = data.captures.filter(needsReason);
  const b = data.captures.filter(isDisagreement);
  const q = tab === 'reason' ? a : b;
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<string[]>([]);
  const x: Capture | undefined = q.find(c => c.id === sel) ?? q[0];
  const D = x ? data.dishes.find(d => d.id === x.dishId) : undefined;
  const storeName = (id: string) => data.stores.find(s => s.id === id)?.name ?? id;

  const pick = (id: string | null) => { setSel(id); setDraft([]); };
  async function save(patch: Parameters<typeof source.annotate>[1], msg: string) {
    if (!x) return;
    await source.annotate(x.id, patch);
    toast(msg); pick(null);
    await data.reload();
  }

  return (
    <section className="wrap">
      <div className="filt">
        <div className="seg">
          <button aria-pressed={tab === 'dish'} onClick={() => { setTab('dish'); pick(null); }}>標菜名 {data.summary.todo}</button>
          <button aria-pressed={tab === 'reason'} onClick={() => { setTab('reason'); pick(null); }}>不出菜理由 {a.length}</button>
          <button aria-pressed={tab === 'diff'} onClick={() => { setTab('diff'); pick(null); }}>判定不一致 {b.length}</button>
        </div>
      </div>
      {tab === 'dish' ? <LabelDish data={data} /> : <div className="rv">
        <div className={`ql${q.length ? '' : ' hidden'}`}>
          {q.map(c => (
            <button className="qi" key={c.id} aria-current={c.id === x?.id} onClick={() => pick(c.id)}>
              <img src={c.thumbUrl} alt="" />
              <span>{data.dishes.find(d => d.id === c.dishId)?.name}<br />{hhmm(c.capturedAt)}・{storeName(c.storeId)}</span>
            </button>
          ))}
        </div>
        <div className="panel">
          {!x || !D ? <div className="empty">都處理完了</div> : (
            <div className="work">
              <div>
                <img src={x.imageUrl} alt={D.name} />
                <p className="meta" style={{ margin: '8px 0 0' }}>
                  <b>{x.id}</b>・{storeName(x.storeId)}・{hhmm(x.capturedAt)}・<b>{x.weightG} g</b>（標準 {D.avgWeightG} g）
                </p>
              </div>
              {tab === 'reason' ? (
                <div>
                  <h3>{D.name}</h3><span className="chip ng">師傅：不出菜</span>
                  <div className="ai"><small>AI 觀察</small>
                    {x.prediction?.verdict === 'X' ? (SAY[x.prediction.reason ?? ''] ?? x.prediction.reason) : '無明顯偏離'}
                  </div>
                  <h3 className="ph">理由（可複選）</h3>
                  <div className="rs">
                    {D.reasons.map(t => (
                      <button key={t} aria-pressed={draft.includes(t)}
                        onClick={() => setDraft(d => d.includes(t) ? d.filter(y => y !== t) : [...d, t])}>{t}</button>
                    ))}
                  </div>
                  <div className="row">
                    <button className="btn dark" disabled={!draft.length}
                      onClick={() => save({ reasons: draft }, `已儲存：${draft.join('、')}`)}>儲存並下一張</button>
                    <button className="btn" onClick={() => save({ unknown: true }, '已記為看不出原因')}>看不出原因</button>
                  </div>
                </div>
              ) : (
                <div>
                  {(() => {
                    const miss = x.decision.verdict === 'X';
                    return (
                      <>
                        <h3>{D.name}</h3>
                        <span className={`chip ${miss ? 'ng' : 'amb'}`}>{miss ? 'AI 漏抓' : 'AI 誤攔'}</span>
                        {x.decision.override && <> <span className="chip">師傅改判</span></>}
                        <div className="cmp">
                          <div><small>師傅</small><b style={{ color: miss ? 'var(--red)' : 'var(--ok)' }}>{miss ? '不出菜' : '出菜'}</b></div>
                          <div><small>AI（{x.prediction?.modelVersion}・信心 {Math.round((x.prediction?.confidence ?? 0) * 100)}%）</small><b>{aiText(x)}</b></div>
                        </div>
                        <div className="row">
                          <button className="btn dark" onClick={() => save({ review: 'model_error' }, '已記為模型錯誤')}>記為模型錯誤</button>
                          <button className="btn" onClick={() => save({ review: 'spot_check' }, '已排入師傅抽查')}>排入師傅抽查</button>
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          )}
        </div>
      </div>}
    </section>
  );
}
