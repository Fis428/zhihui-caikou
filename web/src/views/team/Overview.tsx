import { isDisagreement, needsReason } from '../../data';
import type { AppData } from '../../lib/useAppData';
import { minutesAgo } from '../../lib/ui';
import type { LabelTab } from './Label';

/** 總覽：收了多少、標了多少、拍照站有沒有正常 */
export default function Overview({ data, onOpenLabel }: { data: AppData; onOpenLabel: (t: LabelTab) => void }) {
  const { summary: s } = data;
  const reasons = data.captures.filter(needsReason).length;
  const diffs = data.captures.filter(isDisagreement).length;
  const max = Math.max(1, ...s.byDish.map(d => d.labeled));
  const labeled = (id: string) => s.byDish.find(d => d.dishId === id)?.labeled ?? 0;
  const day = s.days[0];

  return (
    <section className="wrap">
      <div className="kpis">
        <div className="kpi"><b>{day?.total ?? 0}</b><span>{day ? `最近一天收到（${day.date.slice(5).replace('-', '/')}）` : '還沒收到照片'}</span></div>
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
