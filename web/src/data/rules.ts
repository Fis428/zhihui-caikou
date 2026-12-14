import type { Capture, PassMode, Usage } from './types';

/**
 * 菜口的現場規則（後端 api/app/rules.py 寫同一套）
 *
 * 1. 收資料模式：盤子放上來就拍；師傅只有「不出菜」才按。
 *    下一盤上來時，上一盤若沒按，就記為「出菜」（auto = true）。
 * 2. AI 判定模式：下一盤上來時，上一盤若師傅沒改判，就照 AI 的判定記錄；
 *    AI 判「不確定」又沒人按的，維持待判，交給團隊看。
 */
export function closePrevious(prev: Capture, mode: PassMode, now: string): void {
  if (prev.decision.verdict !== null) return;
  if (mode === 'collect') {
    prev.decision = { verdict: 'O', override: false, auto: true, decidedAt: now };
    return;
  }
  const ai = prev.prediction?.verdict;
  if (ai === 'O' || ai === 'X') {
    prev.decision = { verdict: ai, override: false, auto: true, decidedAt: now };
  }
}

/** 師傅判不出菜、團隊還沒標理由 */
export const needsReason = (c: Capture) =>
  c.decision.verdict === 'X' && c.annotation.reasons.length === 0 && !c.annotation.unknown;

/** 師傅和 AI 判得不一樣、團隊還沒處理 */
export const isDisagreement = (c: Capture) =>
  c.decision.verdict !== null &&
  !!c.prediction && c.prediction.verdict !== '?' &&
  c.prediction.verdict !== c.decision.verdict &&
  c.annotation.review === null;

/** 照片自動分組：依編號固定分成 訓練 8：測試 2；驗收組由團隊手動挑 */
export function defaultUsage(captureId: string): Usage {
  let h = 0;
  for (const ch of captureId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 5 === 0 ? 'test' : 'train';
}
