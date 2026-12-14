import { useState } from 'react';
import { source, type Store } from '../data';
import { GUIDE_URL, PROGRESS_URL } from '../lib/links';

interface Props {
  stores: Store[];
  onRestaurant: (storeId: string) => void;
  onTeam: (account: string, password: string) => Promise<void>;
}

export default function Entry({ stores, onRestaurant, onTeam }: Props) {
  const [store, setStore] = useState(stores[0]?.id ?? '');
  // 只有示範版預填帳密；正式版留空
  const demo = source.kind === 'mock';
  const [acct, setAcct] = useState(demo ? 'liang' : '');
  const [pw, setPw] = useState(demo ? '1234' : '');
  const [err, setErr] = useState('');

  return (
    <section className="entry">
      <div className="ehead">
        <div>
          <h1>鄧師傅 智慧菜口</h1>
          <p>出菜品管系統・M1 版本{source.kind === 'mock' ? '（照片為 12/4 實拍，其餘為示範資料）' : ''}</p>
        </div>
        <a className="ghost" href={GUIDE_URL} target="_blank" rel="noreferrer">系統說明</a>
      </div>
      <div className="doors">
        <div className="door">
          <div className="ph"><img src="img/gb1.jpg" alt="" /><img src="img/hg1.jpg" alt="" /><img src="img/sb1.jpg" alt="" /></div>
          <form onSubmit={e => { e.preventDefault(); onRestaurant(store); }}>
            <h2>餐廳</h2><p className="who">菜口平板・師傅使用</p>
            <label>門市
              <select value={store} onChange={e => setStore(e.target.value)}>
                {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <button className="go r" type="submit">進入菜口</button>
          </form>
        </div>
        <div className="door">
          <div className="ph"><img src="img/gb2.jpg" alt="" /><img src="img/hg2.jpg" alt="" /><img src="img/sb2.jpg" alt="" /></div>
          <form onSubmit={async e => {
            e.preventDefault();
            try { await onTeam(acct.trim(), pw); } catch { setErr('帳號或密碼不對'); }
          }}>
            <h2>團隊</h2><p className="who">後台・標註與管理</p>
            <label>帳號<input value={acct} onChange={e => setAcct(e.target.value)} autoComplete="off" /></label>
            <label>密碼<input type="password" value={pw} onChange={e => setPw(e.target.value)} /></label>
            {err && <p className="meta" style={{ color: 'var(--red)', margin: 0 }}>{err}</p>}
            <button className="go t" type="submit">登入</button>
          </form>
        </div>
        <a className="aboutlink" href={GUIDE_URL} target="_blank" rel="noreferrer">
          <b>系統說明</b>
          <span>架構、資料接口、部署方式、模型規劃 →</span>
        </a>
        <a className="aboutlink" href={PROGRESS_URL} target="_blank" rel="noreferrer">
          <b>進度規劃</b>
          <span>查核點、時程、卡點 →</span>
        </a>
      </div>
    </section>
  );
}
