import { isDisagreement, needsReason } from '../../data';
import type { AppData } from '../../lib/useAppData';
import { minutesAgo } from '../../lib/ui';

export default function Overview({ data, onOpenQueue }: { data: AppData; onOpenQueue: (t: 'reason' | 'diff') => void }) {
  const v = data.captures;
  const xs = v.filter(c => c.decision.verdict === 'X').length;
  const a = v.filter(needsReason).length;
  const b = v.filter(isDisagreement).length;
  const storeName = (id: string) => data.stores.find(s => s.id === id)?.name ?? id;

  return (
    <section className="wrap">
      <h2 className="t">今日 {v.length} 盤・不出菜 {xs} 盤</h2>
      <div className="kpis">
        <div className="kpi"><b>{v.length}</b><span>出餐</span></div>
        <div className="kpi"><b>{xs}</b><span>不出菜</span></div>
        <button className={`kpi${a ? ' alert' : ''}`} onClick={() => onOpenQueue('reason')}><b>{a}</b><span>待標理由 →</span></button>
        <button className={`kpi${b ? ' alert' : ''}`} onClick={() => onOpenQueue('diff')}><b>{b}</b><span>判定不一致 →</span></button>
      </div>
      <div className="cols">
        <div className="panel">
          <h3 className="ph">拍照站</h3>
          <div className="scroll"><table>
            <thead><tr><th>門市</th><th>狀態</th><th>最後上傳</th><th className="n">未傳</th><th className="n">SD 卡</th></tr></thead>
            <tbody>{data.devices.map(d => (
              <tr key={d.id}>
                <td>{storeName(d.storeId)}<br /><span className="meta">{d.id}</span></td>
                <td>{d.online ? <span className="chip ok">在線</span> : <span className="chip ng">離線</span>}</td>
                <td>{minutesAgo(d.lastUploadAt)}</td>
                <td className="n">{d.pending}</td>
                <td className="n">{d.sdUsedPct}%</td>
              </tr>
            ))}</tbody>
          </table></div>
        </div>
        <div className="panel">
          <h3 className="ph">各菜品今日</h3>
          <div className="scroll"><table>
            <thead><tr><th>菜品</th><th className="n">盤數</th><th className="n">不出菜</th><th>比例</th></tr></thead>
            <tbody>{data.dishes.map(D => {
              const s = v.filter(c => c.dishId === D.id);
              const n = s.filter(c => c.decision.verdict === 'X').length;
              return (
                <tr key={D.id}>
                  <td>{D.name}</td><td className="n">{s.length}</td><td className="n">{n}</td>
                  <td><div className="mbar"><i style={{ width: `${s.length ? (n / s.length) * 100 : 0}%` }} /></div></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </div>
      </div>
    </section>
  );
}
