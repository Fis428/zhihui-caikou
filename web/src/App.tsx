import { useEffect, useState } from 'react';
import { source } from './data';
import { useAppData } from './lib/useAppData';
import Entry from './views/Entry';
import Pass from './views/Pass';
import TeamBar, { type TeamView } from './views/team/TeamBar';
import Overview from './views/team/Overview';
import Label from './views/team/Label';
import DataBrowser from './views/team/DataBrowser';
import Dishes from './views/team/Dishes';
import SettingsView from './views/team/Settings';

/** 網址 #名稱 決定畫面：#pass 餐廳端、#overview 等為後台。說明與進度另外放在 links.ts 的網頁 */
const TEAM: TeamView[] = ['overview', 'label', 'data', 'dishes', 'settings'];
type Route = 'entry' | 'pass' | TeamView;

function readHash(): Route {
  const h = location.hash.slice(1);
  return (['pass', ...TEAM] as string[]).includes(h) ? (h as Route) : 'entry';
}

export default function App() {
  const [route, setRoute] = useState<Route>(readHash);
  const [storeId, setStoreId] = useState('fxb');
  const [user, setUser] = useState('');
  const [labelTab, setLabelTab] = useState<'reason' | 'diff'>('reason');
  // 正式版每 5 秒向後端拿新照片；示範版不用輪詢
  const data = useAppData(source.kind === 'http' && route === 'pass' ? 5000 : 0);

  useEffect(() => {
    const on = () => { setRoute(readHash()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const go = (r: Route) => { location.hash = r === 'entry' ? '' : r; };

  if (data.error) {
    return <div className="wrap"><div className="empty">連不到資料來源：{data.error}</div></div>;
  }
  if (!data.ready) return null;

  if (route === 'pass') {
    return <Pass data={data} storeId={storeId} onExit={() => go('entry')} />;
  }
  if (TEAM.includes(route as TeamView) && user) {
    const view = route as TeamView;
    return (
      <>
        <TeamBar view={view} user={user} data={data} onNav={go} onLogout={() => { setUser(''); go('entry'); }} />
        {view === 'overview' && <Overview data={data} onOpenQueue={t => { setLabelTab(t); go('label'); }} />}
        {view === 'label' && <Label data={data} tab={labelTab} setTab={setLabelTab} />}
        {view === 'data' && <DataBrowser data={data} />}
        {view === 'dishes' && <Dishes data={data} />}
        {view === 'settings' && <SettingsView data={data} />}
      </>
    );
  }
  return (
    <Entry
      stores={data.stores}
      onRestaurant={id => { setStoreId(id); go('pass'); }}
      onTeam={async (acct, pw) => { const r = await source.login(acct, pw); setUser(r.account); go('overview'); }}
    />
  );
}
