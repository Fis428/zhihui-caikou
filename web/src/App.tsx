import { useEffect, useState } from 'react';
import { source } from './data';
import { useAppData } from './lib/useAppData';
import { localDate } from './lib/ui';
import Entry from './views/Entry';
import Pass from './views/Pass';
import TeamBar, { type TeamView } from './views/team/TeamBar';
import Overview from './views/team/Overview';
import Label, { type LabelTab } from './views/team/Label';
import DataBrowser from './views/team/DataBrowser';
import Dishes from './views/team/Dishes';
import SettingsView from './views/team/Settings';

/** 網址 #名稱 決定畫面。#pass 是菜口螢幕，M2 前先不放入口，只能直接輸入網址 */
const VIEWS: TeamView[] = ['overview', 'label', 'data', 'dishes', 'settings'];
type Route = 'pass' | TeamView;

function readHash(): Route {
  const h = location.hash.slice(1);
  return (['pass', ...VIEWS] as string[]).includes(h) ? (h as Route) : 'overview';
}

export default function App() {
  const [route, setRoute] = useState<Route>(readHash);
  const [user, setUser] = useState<string | null | undefined>(undefined);   // undefined＝還在確認
  const [date, setDate] = useState(localDate);
  const [labelTab, setLabelTab] = useState<LabelTab>('dish');
  // 正式版每 3 秒拿新照片，現場放上盤子就看得到；示範版不用
  const poll = source.kind === 'http' ? 3000 : 0;
  const live = route === 'pass' || route === 'overview';   // 這兩頁永遠看今天
  const data = useAppData(!!user, live ? localDate() : date, poll, () => setUser(null));

  useEffect(() => { source.me().then(u => setUser(u?.account ?? null), () => setUser(null)); }, []);
  useEffect(() => {
    const on = () => { setRoute(readHash()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const go = (r: Route) => { location.hash = r; };

  if (user === undefined) return null;
  if (!user) return <Entry onLogin={async (a, p) => setUser((await source.login(a, p)).account)} />;
  if (!data.ready) return null;
  if (route === 'pass') return <Pass data={data} storeId={data.stores[0]?.id ?? ''} onExit={() => go('overview')} />;

  return (
    <>
      <TeamBar view={route} user={user} data={data} onNav={go}
        onLogout={async () => { await source.logout().catch(() => {}); setUser(null); }} />
      {data.error && <div className="wrap"><div className="empty">連不到主機：{data.error}</div></div>}
      {route === 'overview' && <Overview data={data} onOpenLabel={t => { setLabelTab(t); go('label'); }} />}
      {route === 'label' && <Label data={data} tab={labelTab} setTab={setLabelTab} />}
      {route === 'data' && <DataBrowser data={data} date={date} setDate={setDate} />}
      {route === 'dishes' && <Dishes data={data} />}
      {route === 'settings' && <SettingsView data={data} />}
    </>
  );
}
