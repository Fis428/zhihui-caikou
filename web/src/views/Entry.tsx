import { useState } from 'react';
import { source } from '../data';

/** 登入：所有人同一個入口 */
export default function Entry({ onLogin }: { onLogin: (account: string, password: string) => Promise<void> }) {
  // 只有示範版預填帳密；正式版留空
  const demo = source.kind === 'mock';
  const [acct, setAcct] = useState(demo ? 'liang' : '');
  const [pw, setPw] = useState(demo ? '1234' : '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <section className="entry">
      <div className="ehead">
        <div>
          <h1>鄧師傅 智慧菜口</h1>
          <p>{demo ? '示範版・照片為 12/4 實拍，其餘為示範資料' : '出菜紀錄與菜名標註'}</p>
        </div>
      </div>
      <div className="doors one">
        <div className="door">
          <div className="ph"><img src="img/gb2.jpg" alt="" /><img src="img/hg2.jpg" alt="" /><img src="img/sb2.jpg" alt="" /></div>
          <form onSubmit={async e => {
            e.preventDefault();
            setBusy(true); setErr('');
            try { await onLogin(acct.trim(), pw); }
            catch (x) { setErr(x instanceof Error ? x.message : '登入失敗'); setBusy(false); }
          }}>
            <h2>登入</h2>
            <label>帳號<input value={acct} onChange={e => setAcct(e.target.value)} autoComplete="username" autoCapitalize="none" required /></label>
            <label>密碼<input type="password" value={pw} onChange={e => setPw(e.target.value)} autoComplete="current-password" required /></label>
            {err && <p className="meta" role="alert" style={{ color: 'var(--red)', margin: 0 }}>{err}</p>}
            <button className="go t" type="submit" disabled={busy}>登入</button>
          </form>
        </div>
      </div>
    </section>
  );
}
