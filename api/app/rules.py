"""菜口現場規則（和前端 web/src/data/rules.ts 同一套）

1. 收資料模式：下一盤上來時，上一盤若沒按，就記為「出菜」（auto）。
2. AI 判定模式：下一盤上來時，上一盤若師傅沒改判，就照 AI 的判定記錄；
   AI 判「不確定」又沒人按的，維持待判。
"""
from datetime import datetime

from .models import Capture, ChefDecision


def close_previous(prev: Capture, mode: str, now: datetime) -> None:
    d = prev.decision
    if d is not None and d.verdict is not None:
        return
    if d is None:
        d = prev.decision = ChefDecision(capture_id=prev.id)
    if mode == "collect":
        d.verdict, d.auto, d.decided_at = "O", True, now
        return
    ai = prev.predictions[-1].verdict if prev.predictions else None
    if ai in ("O", "X"):
        d.verdict, d.auto, d.decided_at = ai, True, now


def default_usage(capture_id: str) -> str:
    """依編號固定分成 訓練 8：測試 2；驗收組由團隊手動挑"""
    h = 0
    for ch in capture_id:  # 和前端同一個算法，兩邊分組結果一致
        h = (h * 31 + ord(ch)) & 0xFFFFFFFF
    return "test" if h % 5 == 0 else "train"
