import { useState } from 'react';
import { source, type Dish } from '../../data';
import type { AppData } from '../../lib/useAppData';
import { useToast } from '../../lib/ui';

/** 菜品：新增菜、管理不出菜理由、啟用或停用 */
export default function Dishes({ data }: { data: AppData }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [plate, setPlate] = useState('白盤紅花邊');
  const upd = async (d: Dish, patch: Partial<Dish>) => { await source.updateDish(d.id, patch); await data.reload(); };

  return (
    <section className="wrap">
      <form className="panel nf" onSubmit={async e => {
        e.preventDefault();
        const n = name.trim(); if (!n) return;
        await source.createDish({ name: n, plate }); setName(''); toast(`已新增 ${n}`); await data.reload();
      }}>
        <label>新增菜品<input value={name} onChange={e => setName(e.target.value)} placeholder="菜名" required maxLength={12} /></label>
        <label>盛裝
          <select value={plate} onChange={e => setPlate(e.target.value)}>
            <option>白盤紅花邊</option><option>黑砂鍋</option><option>其他</option>
          </select>
        </label>
        <button className="btn dark" type="submit">新增</button>
      </form>
      <div className="dl">
        {data.dishes.map(D => {
          const a = data.captures.filter(c => c.dishId === D.id);
          const b = a.filter(c => c.decision.verdict === 'X').length;
          return (
            <div className={`dc${D.active ? '' : ' off'}`} key={D.id}>
              <div className="pic">{D.sampleImage ? <img src={D.sampleImage} alt={D.name} /> : '尚無照片'}</div>
              <div className="bd">
                <h3>{D.name}<span className={`chip${D.active ? ' ok' : ''}`}>{D.active ? '啟用中' : '已停用'}</span></h3>
                <div className="meta">{D.plate}・標準 <b>{D.avgWeightG} g</b>・今日 <b>{a.length}</b> 盤・不出菜 <b>{b}</b></div>
                <div className="tags">
                  {D.reasons.map(t => (
                    <span className="tag" key={t}>{t}
                      <button aria-label={`移除 ${t}`} onClick={() => upd(D, { reasons: D.reasons.filter(r => r !== t) })}>×</button>
                    </span>
                  ))}
                </div>
                <form className="add" onSubmit={async e => {
                  e.preventDefault();
                  const input = e.currentTarget.querySelector('input')!;
                  const t = input.value.trim();
                  if (t && !D.reasons.includes(t)) await upd(D, { reasons: [...D.reasons, t] });
                  input.value = '';
                }}>
                  <input placeholder="新增理由" aria-label="新增理由" maxLength={12} />
                  <button className="btn" type="submit">加入</button>
                </form>
                <label className="tog">
                  <input type="checkbox" checked={D.active} onChange={e => upd(D, { active: e.target.checked })} />啟用
                </label>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
