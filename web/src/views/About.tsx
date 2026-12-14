import { source } from '../data';
import type { AppData } from '../lib/useAppData';

/**
 * 說明頁：開會時用來講系統架構、資料接口、部署、模型規劃與訓練進度。
 * 訓練數字還沒有的地方標「待填」，拿到後改 PROGRESS 這一段即可。
 */

const PENDING = <span className="todo">待填</span>;

/** 訓練進度。status：done 已完成、now 進行中、next 還沒開始、ms 查核點 */
const PROGRESS: { date: string; title: string; note: string; status: 'done' | 'now' | 'next' | 'ms' | 'check' }[] = [
  { date: '12/4', title: '三道菜實拍', note: '宮保雞丁、三杯花蛤、三杯三兄弟，俯拍。照片也用在這個系統裡', status: 'done' },
  { date: '12/7–12/13', title: 'Teachable Machine 基準模型', note: '用 12/4 照片做三道菜的第一版分類，確認流程可行', status: 'check' },
  { date: '12/14 前', title: '現場量測完成、學姊同意加秤', note: '學姊的資料集拿不到，訓練資料全部由團隊自己收', status: 'done' },
  { date: '12/14–12/20', title: 'Python / Colab 上手；拍照站組裝', note: '亮璇：Colab 訓練流程。孟筑：樹莓派相機與秤', status: 'now' },
  { date: '12/20', title: '拍照站與層架安裝完成', note: '安裝後開始每天自動收照片（收資料模式）', status: 'next' },
  { date: '12/21–1/3', title: '遷移學習＋自動上傳', note: '用現場收到的照片在 Colab 做遷移學習；拍照站接上傳接口', status: 'next' },
  { date: '12/28', title: 'M1 查核', note: '拍照站裝好、系統框架可操作、三道菜辨識基本版', status: 'ms' },
  { date: '1/4–1/17', title: 'YOLO 分類模型與測試報告', note: '比較速度與準確率，決定模型放樹莓派還是主機', status: 'next' },
  { date: '1/25（暫定）', title: 'M2 查核', note: '第二階段：出菜判定與師傅加註', status: 'ms' },
  { date: '2027/3', title: '原型完成', note: '', status: 'ms' },
];

const STATUS_TEXT = { done: '已完成', now: '進行中', next: '未開始', ms: '查核點', check: '結果待填' };

const APIS: [string, string, string, string][] = [
  ['POST /api/captures', '拍照站', '上傳一盤：照片、門市、站號、拍攝時間、重量', '斷網時先存 SD 卡，恢復後依序補傳'],
  ['POST /api/devices/{id}/heartbeat', '拍照站', '每分鐘回報：在線、SD 卡用量、未傳張數', '後台「總覽」的拍照站狀態'],
  ['POST /api/captures/{id}/prediction', '模型', '寫回判定：菜名、信心、出菜判定、理由、模型版本', '模型放樹莓派或主機都用同一個接口'],
  ['POST /api/captures/{id}/decision', '菜口平板', '師傅決定：不出菜、改判、撤銷', '沒按就端走的盤子，系統自動記為出菜'],
  ['PATCH /api/captures/{id}/annotation', '團隊後台', '理由、看不出原因、菜名修正、用途（訓練/測試/驗收）', '標註頁、資料頁'],
  ['POST /api/exports', '團隊後台', '匯出訓練資料：每道菜一個資料夾＋manifest.csv', '下載後直接丟進 Colab'],
  ['GET /api/stores/{id}/hint（預留）', '炒菜機或點餐系統', '這盤應該是哪道菜', '有了就能提高辨識準確度，M2 之後再接'],
];

const TABLES: [string, string][] = [
  ['stores', '門市'], ['devices', '拍照站（站號、門市、啟用日、最後心跳）'],
  ['dishes', '菜品（盛裝、標準重量、不出菜理由、啟用）'],
  ['captures', '每一盤（照片路徑、拍攝時間、重量）'], ['predictions', '模型判定（可留多個版本）'],
  ['chef_decisions', '師傅決定（含自動記為出菜、改判）'], ['annotations', '團隊標註（理由、用途）'],
  ['models', '模型版本（訓練日期、資料量、準確率）'],
];

export default function About({ data }: { data: AppData }) {
  const dishCount = data.dishes.filter(d => d.active).length;
  return (
    <div className="wrap ab">
      <nav className="anav" aria-label="說明目錄">
        <a href="#about" onClick={e => { e.preventDefault(); document.getElementById('s-flow')?.scrollIntoView({ behavior: 'smooth' }); }}>現場流程</a>
        {[['s-m1', 'M1 對照'], ['s-arch', '架構與部署'], ['s-api', '資料接口'], ['s-model', '模型規劃'], ['s-progress', '訓練進度'], ['s-open', '待決定']].map(([id, t]) => (
          <a key={id} href="#about" onClick={e => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); }}>{t}</a>
        ))}
      </nav>

      <section id="s-flow">
        <h2>一盤菜在菜口的流程</h2>
        <p className="lead">師傅不用多做事：盤子放上來就拍照秤重，只有不出菜時才按一下；直接端走就記為出菜。</p>
        <div className="flow">
          <div className="fbox"><b>1 放盤</b><span>師傅把菜放到菜口層架</span><span className="where">門市</span></div>
          <div className="fbox"><b>2 拍照秤重</b><span>俯拍一張，記下時間與重量</span><span className="where">拍照站（樹莓派）</span></div>
          <div className="fbox"><b>3 上傳</b><span>送到公司主機；斷網先存 SD 卡</span><span className="where">公司主機</span></div>
          <div className="fbox"><b>4 模型判定</b><span>認菜名，之後再判能不能出</span><span className="where">主機或樹莓派</span></div>
          <div className="fbox hl"><b>5 平板顯示</b><span>師傅看結果，必要時按不出菜或改判</span><span className="where">菜口平板</span></div>
        </div>
        <p className="meta" style={{ marginTop: 12 }}>
          餐廳端有兩種模式：<b>收資料</b>（現在用，只按不出菜，累積訓練資料）和 <b>AI 判定</b>（模型夠準後切換，AI 先判、師傅可改判）。兩種模式在後台「設定」切換。
        </p>
      </section>

      <section id="s-m1">
        <h2>這一版對應 M1 查核</h2>
        <p className="lead">M1（12/28）三項：拍照站裝好、系統框架可操作、三道菜辨識基本版。</p>
        <div className="cards3">
          <div className="card"><h3>系統框架 <span className="chip ok">本版</span></h3>
            <ul><li>餐廳端：兩種模式都能操作</li><li>團隊後台：總覽、標註、資料、菜品、設定</li>
              <li>{source.kind === 'mock' ? '目前用示範資料，改一個設定就接正式後端' : '已接公司主機後端'}</li><li>已預留 7 個資料接口</li></ul></div>
          <div className="card"><h3>拍照站 <span className="chip amb">孟筑</span></h3>
            <ul><li>12/20 層架與相機安裝完成</li><li>加秤，照片附重量</li><li>上傳程式範例已放在專案 device/ 資料夾</li></ul></div>
          <div className="card"><h3>辨識基本版 <span className="chip amb">兩人</span></h3>
            <ul><li>三道菜分類（目前 {dishCount} 道啟用）</li><li>準確率：{PENDING}</li><li>判定結果寫回接口 3</li></ul></div>
        </div>
      </section>

      <section id="s-arch">
        <h2>架構與部署</h2>
        <p className="lead">整套放在公司自己的主機，不用 Supabase 或其他雲端服務。一個指令就能整組啟動。</p>
        <div className="cards2">
          <div className="card">
            <h3>公司主機（一台）</h3>
            <ul>
              <li><b>網頁</b>：這個介面（React），由 nginx 提供</li>
              <li><b>後端 API</b>：Python FastAPI，接收照片與判定</li>
              <li><b>資料庫</b>：PostgreSQL</li>
              <li><b>照片</b>：存在主機硬碟資料夾，依門市與日期分類</li>
            </ul>
            <p className="meta">四個部分用 Docker 包好，<span className="code">docker compose up -d</span> 啟動，搬主機時整組帶走。</p>
          </div>
          <div className="card">
            <h3>門市（每家店）</h3>
            <ul>
              <li><b>拍照站</b>：樹莓派＋相機＋秤，照片上傳到公司主機</li>
              <li><b>菜口平板</b>：用瀏覽器開公司主機的網址，不用裝 App</li>
              <li><b>斷網</b>：拍照站照片先存 SD 卡，網路恢復後補傳</li>
            </ul>
            <p className="meta">門市要能連到公司主機（公司內網或 VPN），這點要和公司 IT 確認。</p>
          </div>
        </div>
        <div className="card" style={{ marginTop: 14 }}>
          <h3>資料表</h3>
          <div className="scroll"><table><tbody>
            {TABLES.map(([t, d]) => <tr key={t}><td><span className="code">{t}</span></td><td>{d}</td></tr>)}
          </tbody></table></div>
        </div>
      </section>

      <section id="s-api">
        <h2>預留的資料接口</h2>
        <p className="lead">介面只透過這些接口拿資料。現在接的是示範資料，拍照站和模型做好後照這份規格接上即可，畫面不用改。</p>
        <div className="panel scroll"><table>
          <thead><tr><th>接口</th><th>誰呼叫</th><th>送什麼</th><th>說明</th></tr></thead>
          <tbody>{APIS.map(([p, who, what, note]) => (
            <tr key={p}><td><span className="code">{p}</span></td><td>{who}</td><td>{what}</td><td className="meta">{note}</td></tr>
          ))}</tbody>
        </table></div>
      </section>

      <section id="s-model">
        <h2>模型規劃</h2>
        <p className="lead">分兩個階段：先認出是哪道菜，再判斷能不能出。兩階段都把結果寫回同一個接口，系統不用跟著改。</p>
        <div className="cards2">
          <div className="card stage">
            <h3>第一階段：菜名辨識（M1）</h3>
            <ul>
              <li>輸入一張俯拍照，輸出菜名和信心分數</li>
              <li>先做三道菜，設計上要能涵蓋所有菜：新菜在「菜品」頁新增、收照片、重新訓練、換上新版本</li>
              <li>做法：先用 Teachable Machine 做基準，再到 Colab 做遷移學習，最後試 YOLO 分類，比較速度和準確率</li>
              <li>白盤紅花邊和黑砂鍋外觀差很多，盛裝方式本身就是線索</li>
            </ul>
          </div>
          <div className="card stage s2">
            <h3>第二階段：出菜判定（M2 起）</h3>
            <ul>
              <li><b>吻合度</b>：和這道菜的標準樣子比相似度，不需要壞菜照片</li>
              <li><b>重量</b>：秤的重量對照標準重量範圍（學姊已同意加秤）</li>
              <li><b>理由模組</b>：團隊在後台標的理由（太油、焦、份量不足⋯）累積後，學著指出哪裡不對</li>
              <li>三者合併：都在範圍內就可出菜，有一項偏離就標出理由，不確定就請師傅確認</li>
            </ul>
          </div>
        </div>
        <div className="cards3" style={{ marginTop: 14 }}>
          <div className="card"><h3>為什麼要合併</h3><p className="meta" style={{ margin: 0 }}>師傅很少退菜，壞菜照片會很少。只靠「合格/不合格」分類學不起來；吻合度和重量不需要壞菜照片，可以先撐起判定。</p></div>
          <div className="card"><h3>訓練資料怎麼來</h3><p className="meta" style={{ margin: 0 }}>收資料模式下，沒按的盤子自動記為出菜，按了的記為不出菜；團隊在後台補理由。照片自動分成訓練 8、測試 2，驗收組由團隊挑。</p></div>
          <div className="card"><h3>模型放哪裡</h3><p className="meta" style={{ margin: 0 }}>放樹莓派（快、不怕斷網）或放主機（好更新）還沒定，1 月用 YOLO 測速後決定。接口一樣，兩種都能接。</p></div>
        </div>
      </section>

      <section id="s-progress">
        <h2>訓練進度</h2>
        <p className="lead">依團隊內部規劃排列。實際數字還沒填的標「待填」。</p>
        <div className="cols">
          <ol className="tl">
            {PROGRESS.map(p => (
              <li key={p.date + p.title} className={p.status === 'check' ? '' : p.status}>
                <span className="d">{p.date}</span><b>{p.title}</b>{' '}
                <span className={`chip${p.status === 'done' ? ' ok' : p.status === 'now' || p.status === 'check' ? ' amb' : p.status === 'ms' ? ' ng' : ''}`}>{STATUS_TEXT[p.status]}</span>
                {p.note && <span className="s">{p.note}</span>}
              </li>
            ))}
          </ol>
          <div className="card" style={{ alignSelf: 'start' }}>
            <h3>目前數字</h3>
            <div className="scroll"><table><tbody>
              <tr><td>12/4 實拍照片數（每道菜）</td><td className="n">{PENDING}</td></tr>
              <tr><td>基準模型準確率（三道菜）</td><td className="n">{PENDING}</td></tr>
              <tr><td>Colab 訓練流程</td><td className="n">{PENDING}</td></tr>
              <tr><td>現場自動收集照片</td><td className="n">12/20 後開始</td></tr>
              <tr><td>外部資料集</td><td className="n">無（學姊的拿不到）</td></tr>
            </tbody></table></div>
          </div>
        </div>
      </section>

      <section id="s-open">
        <h2>還要一起決定的事</h2>
        <div className="cards2">
          <div className="card"><ul>
            <li>系統放哪台主機、誰負責維護；門市怎麼連到主機（內網或 VPN）</li>
            <li>模型放樹莓派或主機（1 月測速後決定）</li>
            <li>秤的型號與接法，標準重量範圍由誰訂</li>
          </ul></div>
          <div className="card"><ul>
            <li>吻合度和合格/不合格怎麼合併，門檻由誰決定</li>
            <li>本店和外婆家盤子大小不同，是否分開訓練</li>
            <li>什麼時候從收資料切到 AI 判定（準確率達多少）</li>
          </ul></div>
        </div>
      </section>
    </div>
  );
}
