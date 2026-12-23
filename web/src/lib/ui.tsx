import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import type { Capture, Dish } from '../data';

/* 小提示（畫面下方的黑色提示條） */
const ToastCtx = createContext<(t: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState('');
  const [on, setOn] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((t: string) => {
    setText(t); setOn(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOn(false), 1800);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className={`toast${on ? ' on' : ''}`} role="status">{text}</div>
    </ToastCtx.Provider>
  );
}

export const hhmm = (iso: string | null) => (iso ? iso.slice(11, 16) : '—');
export const ymd = (iso: string) => iso.slice(0, 10).replaceAll('-', '/');

export function minutesAgo(iso: string | null): string {
  if (!iso) return '—';
  const diff = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (diff < 0 || diff >= 12 * 60) return `${ymd(iso).slice(5)} ${hhmm(iso)}`;
  return diff < 2 ? '剛剛' : diff < 60 ? `${diff} 分鐘前` : `${Math.floor(diff / 60)} 小時前`;
}

/** AI 理由的白話說法 */
export const SAY: Record<string, string> = {
  太油: '油光偏多', 焦: '深色區域偏多', 份量不足: '重量偏輕', 盤緣髒: '盤緣有醬汁',
  缺料: '配料偏少', 湯汁太多: '湯汁偏多', 九層塔不足: '九層塔偏少',
};

export function ChefChip({ c }: { c: Capture }) {
  const v = c.decision.verdict;
  if (v === 'X') return <span className="chip ng">不出菜</span>;
  if (v === 'O') return <span className="chip ok">出菜</span>;
  if (c.decision.auto) return <span className="chip">已端走</span>;
  return <span className="chip amb">待判</span>;
}

/** 菜名的確認狀態 */
export function LabelChip({ c }: { c: Capture }) {
  if (c.annotation.usage === 'skip') return <span className="chip">不使用</span>;
  if (c.dishSource === 'team') return <span className="chip ok">已確認</span>;
  return <span className="chip amb">{c.dishId ? '模型猜的' : '待標'}</span>;
}

export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function aiText(c: Capture): string {
  const p = c.prediction;
  if (!p) return '尚未判定';
  if (p.verdict === 'X') return `不出菜・${p.reason ?? ''}`;
  if (p.verdict === 'O') return '可出菜';
  return '不確定';
}

export const dishName = (dishes: Dish[], id: string) => dishes.find(d => d.id === id)?.name ?? (id || '還沒有菜名');
