import { source } from '../../data';
import type { AppData } from '../../lib/useAppData';
import { useToast } from '../../lib/ui';

/** 設定。菜口螢幕的模式（收資料／AI 判定）到 M2 再放回來，接口還在 */
export default function SettingsView({ data }: { data: AppData }) {
  const toast = useToast();
  const storeName = (id: string) => data.stores.find(s => s.id === id)?.name ?? id;

  return (
    <section className="wrap">
      <div className="set">
        <div className="panel">
          <h3 className="ph">門市與拍照站</h3>
          <div className="scroll"><table>
            <thead><tr><th>門市</th><th>拍照站</th><th>啟用日</th></tr></thead>
            <tbody>{data.devices.map(d => (
              <tr key={d.id}><td>{storeName(d.storeId)}</td><td>{d.id}</td><td>{d.activeSince.replaceAll('-', '/')}</td></tr>
            ))}</tbody>
          </table></div>
        </div>
        {source.demo && (
          <div className="panel">
            <h3 className="ph">示範資料</h3>
            <p className="meta" style={{ marginTop: 0 }}>示範版的資料存在這台瀏覽器裡。開會前可以重設回初始狀態。</p>
            <button className="btn" onClick={async () => { await source.demo!.reset(); toast('示範資料已重設'); await data.reload(); }}>重設示範資料</button>
          </div>
        )}
      </div>
    </section>
  );
}
