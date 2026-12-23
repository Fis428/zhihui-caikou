import { isDisagreement, needsReason } from '../../data';
import type { AppData } from '../../lib/useAppData';
import { dishName, hhmm, minutesAgo } from '../../lib/ui';
import type { LabelTab } from './Label';

/** 總覽：收了多少、標了多少、拍照站有沒有正常 */
export default function Overview({ data, onOpenLabel }: { data: AppData; onOpenLabel: (t: LabelTab) => void }) {
  const { summary: s } = data;
  const reasons = data.captures.filter(needsReason).length;
  const diffs = data.captures.filter(isDisagreement).length;
  const max = Math.max(1, ...s.byDish.map(d => d.labeled));
  const labeled = (id: string) => s.byDish.find(d => d.dishId === id)?.labeled ?? 0;
  const today = [...data.captures].reverse();     // 新的在前面
  const last = today[0];

  return (
    <section className="wrap">
      <div className="kpis">
        <div className="kpi"><b>{today.length}</b><span>今天收到</span></div>
        <div className="kpi"><b>{s.total}</b><span>累計照片</span></div>
        <button className={`kpi${s.todo ? ' alert' : ''}`} onClick={() => onOpenLabel('dish')}><b>{s.todo}</b><span>待標菜名 →</span></button>
        <div className="kpi"><b>{s.labeled}</b><span>已標，可訓練</span></div>
      </div>
      {(reasons > 0 || diffs > 0) && (
        <div className="row" style={{ marginBottom: 18 }}>
          {reasons > 0 && <button className="btn" onClick={() => onOpenLabel('reason')}>不出菜還沒填理由 {reasons} →</button>}
          {diffs > 0 && <button className="btn" onClick={() => onOpenLabel('diff')}>判定不一致 {diffs} →</button>}
        </div>
      )}
      <div className="panel live" aria-live="polite">
        {last ? (
          <>
            <img key={last.id} src={last.imageUrl} alt="最新一盤的照片" />
            <div>
              <h3 className="ph">最新一盤</h3>
              <p className="big">{hhmm(last.capturedAt)}<span>{last.weightG} g</span></p>
              <p className="meta">{dishName(data.dishes, last.dishId)}・{last.id}</p>
              <div className="recent">
                {today.slice(1, 7).map(c => (
                  <figure key={c.id}><img src={c.thumbUrl} alt="" /><figcaption>{hhmm(c.capturedAt)}<br />{c.weightG} g</figcaption></figure>
                ))}
              </div>
            </div>
          </>
        ) : <div className="empty">今天還沒有照片，拍照站上傳後幾秒內會出現在這裡</div>}
      </div>
      <div className="cols">
        <div className="panel">
          <h3 className="ph">拍照站</h3>
          <div className="scroll"><table>
            <thead><tr><th>門市</th><th>狀態</th><th>最後上傳</th><th className="n">未傳</th><th className="n">SD 卡</th></tr></thead>
            <tbody>{data.devices.map(d => (
              <tr key={d.id}>
                <td>{data.stores.find(x => x.id === d.storeId)?.name}<br /><span className="meta">{d.id}</span></td>
                <td>{d.online ? <span className="chip ok">在線</span> : <span className="chip ng">離線</span>}</td>
                <td>{minutesAgo(d.lastUploadAt)}</td>
                <td className="n">{d.pending}</td>
                <td className="n">{d.sdUsedPct}%</td>
              </tr>
            ))}</tbody>
          </table></div>
        </div>
        <div className="panel">
          <h3 className="ph">各菜已標張數</h3>
          <div className="scroll"><table>
            <thead><tr><th>菜品</th><th className="n">張數</th><th></th></tr></thead>
            <tbody>{data.dishes.filter(d => d.active || labeled(d.id)).map(d => (
              <tr key={d.id}>
                <td>{d.name}</td><td className="n">{labeled(d.id)}</td>
                <td><div className="mbar ok"><i style={{ width: `${(labeled(d.id) / max) * 100}%` }} /></div></td>
              </tr>
            ))}</tbody>
          </table></div>
        </div>
      </div>
    </section>
  );
}
