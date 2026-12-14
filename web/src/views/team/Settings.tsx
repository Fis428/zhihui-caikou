import { source, type PassMode } from '../../data';
import type { AppData } from '../../lib/useAppData';
import { useToast } from '../../lib/ui';

export default function SettingsView({ data }: { data: AppData }) {
  const toast = useToast();
  const setMode = async (m: PassMode) => {
    await source.saveSettings({ ...data.settings, passMode: m });
    toast(m === 'ai' ? '餐廳端已切到 AI 判定' : '餐廳端已切到收資料');
    await data.reload();
  };
  const storeName = (id: string) => data.stores.find(s => s.id === id)?.name ?? id;

  return (
    <section className="wrap">
      <div className="set">
        <div className="panel">
          <h3 className="ph">餐廳端模式</h3>
          <div className="set" style={{ gap: 10 }}>
            <label className="opt"><input type="radio" name="mode" checked={data.settings.passMode === 'collect'} onChange={() => setMode('collect')} />
              <b>收資料</b><span>師傅只在不出菜時按；沒按的盤子被端走就記為出菜</span></label>
            <label className="opt"><input type="radio" name="mode" checked={data.settings.passMode === 'ai'} onChange={() => setMode('ai')} />
              <b>AI 判定</b><span>AI 先判，師傅可改判；模型準確率夠了才切過來</span></label>
          </div>
        </div>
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
