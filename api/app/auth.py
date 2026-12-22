"""誰能呼叫哪些接口：拍照站（每台一把金鑰）、模型（一把金鑰）、團隊（登入 cookie）。

登入後發一個簽章過的 HttpOnly cookie，瀏覽器載入照片時也會自動帶上，
所以照片網址同樣受保護；伺服器重啟不用重新登入。
"""
import hashlib
import hmac
import secrets
import time

from fastapi import Header, HTTPException, Request, Response

from . import config

COOKIE = "caikou_session"
_FAIL_WINDOW, _FAIL_MAX = 300, 8
_fails: dict[str, list[float]] = {}      # 來源 IP → 最近登入失敗的時間


def _same(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())


def _sign(account: str, exp: str) -> str:
    # 把密碼一起簽進去：改密碼後舊的登入就失效
    msg = f"{account}|{exp}|{config.TEAM_ACCOUNTS.get(account, '')}"
    return hmac.new(config.SESSION_SECRET.encode(), msg.encode(), hashlib.sha256).hexdigest()


def login(request: Request, response: Response, account: str, password: str) -> None:
    ip, now = request.client.host if request.client else "?", time.time()
    recent = [t for t in _fails.get(ip, []) if now - t < _FAIL_WINDOW]
    if len(recent) >= _FAIL_MAX:
        raise HTTPException(429, "試太多次了，請 5 分鐘後再試")
    pw = config.TEAM_ACCOUNTS.get(account)
    if not _same(pw or secrets.token_hex(8), password) or pw is None:
        _fails[ip] = [*recent, now]
        raise HTTPException(401, "帳號或密碼不對")
    _fails.pop(ip, None)
    exp = str(int(now) + config.SESSION_DAYS * 86400)
    response.set_cookie(COOKIE, f"{account}|{exp}|{_sign(account, exp)}", max_age=config.SESSION_DAYS * 86400,
                        httponly=True, secure=not config.DEV, samesite="lax", path="/")


def logout(response: Response) -> None:
    response.delete_cookie(COOKIE, path="/")


def current_user(request: Request) -> str | None:
    parts = request.cookies.get(COOKIE, "").split("|")
    if len(parts) != 3:
        return None
    account, exp, sig = parts
    if account not in config.TEAM_ACCOUNTS or not exp.isdigit() or int(exp) < time.time():
        return None
    return account if _same(sig, _sign(account, exp)) else None


# ---------- 接口用的檢查 ----------
def team_auth(request: Request) -> str:
    user = current_user(request)
    if not user:
        raise HTTPException(401, "請先登入")
    return user


def device_auth(x_device_token: str = Header(default="")) -> str:
    """回傳這把金鑰屬於哪一台拍照站"""
    for device_id, token in config.DEVICE_TOKENS.items():
        if _same(token, x_device_token):
            return device_id
    raise HTTPException(401, "拍照站金鑰不對")


def is_model(token: str) -> bool:
    return bool(config.MODEL_TOKEN) and _same(config.MODEL_TOKEN, token)


def model_auth(x_model_token: str = Header(default="")) -> None:
    if not is_model(x_model_token):
        raise HTTPException(401, "模型金鑰不對")


def photo_auth(request: Request, x_model_token: str = Header(default="")) -> None:
    if not is_model(x_model_token) and not current_user(request):
        raise HTTPException(401, "請先登入")
