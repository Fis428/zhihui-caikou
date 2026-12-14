import { isDisagreement, needsReason } from '../../data';
import type { AppData } from '../../lib/useAppData';
import { GUIDE_URL } from '../../lib/links';

export type TeamView = 'overview' | 'label' | 'data' | 'dishes' | 'settings';

const NAV: [TeamView, string][] = [
  ['overview', '總覽'], ['label', '標註'], ['data', '資料'], ['dishes', '菜品'], ['settings', '設定'],
];

interface Props {
  view: TeamView;
  user: string;
  data: AppData;
  onNav: (v: TeamView) => void;
  onLogout: () => void;
}

export default function TeamBar({ view, user, data, onNav, onLogout }: Props) {
  const badge = data.captures.filter(needsReason).length + data.captures.filter(isDisagreement).length;
  return (
    <header className="tbar">
      <strong>智慧菜口 後台</strong>
      <nav className="tnav" aria-label="後台頁面">
        {NAV.map(([k, label]) => (
          <button key={k} aria-current={view === k ? 'page' : 'false'} onClick={() => onNav(k)}>
            {label}{k === 'label' && badge > 0 && <i>{badge}</i>}
          </button>
        ))}
        <a href={GUIDE_URL} target="_blank" rel="noreferrer">說明</a>
      </nav>
      <div className="tme"><span>{user}</span><button className="ghost" onClick={onLogout}>登出</button></div>
    </header>
  );
}
