"""智慧菜口 後端 API

接口分三群：
  拍照站 / 模型（需 X-Device-Token）：上傳照片、心跳、寫回判定、查詢重拍指令
  菜口平板（公司內網直接使用）：看今天的盤、師傅決定、請求重拍
  團隊後台（需登入）：菜品、標註、設定、匯出訓練資料
完整說明見 README.md。開發時打開 http://localhost:8000/docs 可直接試每個接口。
"""
import csv
import io
import secrets
import zipfile
from datetime import datetime, time, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import config
from .db import Base, SessionLocal, engine, get_db
from .models import Annotation, Capture, ChefDecision, Device, Dish, Prediction, Setting, Store
from .rules import close_previous, default_usage
from .schemas import (
    AnnotationPatch, CaptureOut, DecisionIn, DeviceOut, DishIn, DishOut, DishPatch, ExportIn, ExportOut,
    ExportRow, HeartbeatIn, LoginIn, LoginOut, PredictionIO, SettingsIO, StoreOut,
)
from .seed import seed

TZ = ZoneInfo("Asia/Taipei")
ONLINE_WITHIN = timedelta(minutes=3)

config.PHOTO_DIR.mkdir(parents=True, exist_ok=True)
config.EXPORT_DIR.mkdir(parents=True, exist_ok=True)
Base.metadata.create_all(engine)   # M1 直接建表；之後改用 Alembic 做版本遷移
with SessionLocal() as _db:
    seed(_db)

app = FastAPI(title="智慧菜口 API", version="0.1.0")
app.mount("/photos", StaticFiles(directory=config.PHOTO_DIR), name="photos")

_sessions: dict[str, str] = {}          # token → 帳號（重啟後要重新登入）
_retake: dict[str, bool] = {}           # 門市 → 是否要重拍


_SQLITE = config.DATABASE_URL.startswith("sqlite")


def to_db(dt: datetime) -> datetime:
    """存進資料庫一律用 UTC（SQLite 開發時不帶時區）"""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=TZ)
    dt = dt.astimezone(timezone.utc)
    return dt.replace(tzinfo=None) if _SQLITE else dt


def to_local(dt: datetime | None) -> datetime | None:
    """回給前端一律用台北時間（+08:00）"""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(TZ)


def now() -> datetime:
    return to_db(datetime.now(timezone.utc))


# ---------- 權限 ----------
def device_auth(x_device_token: str = Header(default="")) -> None:
    if not secrets.compare_digest(x_device_token, config.DEVICE_TOKEN):
        raise HTTPException(401, "拍照站金鑰不對")


def team_auth(authorization: str = Header(default="")) -> str:
    token = authorization.removeprefix("Bearer ").strip()
    if token not in _sessions:
        raise HTTPException(401, "請先登入")
    return _sessions[token]


# ---------- 轉成前端格式 ----------
def setting(db: Session, key: str, default: str) -> str:
    s = db.get(Setting, key)
    return s.value if s else default


def capture_out(c: Capture) -> CaptureOut:
    p = c.predictions[-1] if c.predictions else None
    d, a = c.decision, c.annotation
    return CaptureOut(
        id=c.id, store_id=c.store_id, device_id=c.device_id, dish_id=c.dish_id or "",
        captured_at=to_local(c.captured_at), weight_g=c.weight_g, image_url=f"/photos/{c.photo_path}",
        prediction=PredictionIO.model_validate(p) if p else None,
        decision={"verdict": d.verdict if d else None, "override": bool(d and d.override),
                  "auto": bool(d and d.auto), "decided_at": to_local(d.decided_at) if d else None},
        annotation={"reasons": a.reasons if a else [], "unknown": bool(a and a.unknown),
                    "review": a.review if a else None, "usage": a.usage if a else default_usage(c.id)},
    )


def get_capture(db: Session, cid: str) -> Capture:
    c = db.get(Capture, cid)
    if not c:
        raise HTTPException(404, f"找不到 {cid}")
    return c


# ---------- 登入 ----------
@app.post("/api/auth/login", response_model=LoginOut, tags=["團隊後台"])
def login(body: LoginIn):
    pw = config.TEAM_ACCOUNTS.get(body.account)
    if pw is None or not secrets.compare_digest(pw, body.password):
        raise HTTPException(401, "帳號或密碼不對")
    token = secrets.token_urlsafe(24)
    _sessions[token] = body.account
    return LoginOut(account=body.account, token=token)


# ---------- 門市與拍照站 ----------
@app.get("/api/stores", response_model=list[StoreOut], tags=["共用"])
def list_stores(db: Session = Depends(get_db)):
    return db.scalars(select(Store).order_by(Store.id)).all()


@app.get("/api/devices", response_model=list[DeviceOut], tags=["共用"])
def list_devices(db: Session = Depends(get_db)):
    out = []
    for d in db.scalars(select(Device).order_by(Device.id)):
        hb = to_local(d.last_heartbeat_at)
        out.append(DeviceOut(id=d.id, store_id=d.store_id,
                             online=bool(hb and datetime.now(TZ) - hb < ONLINE_WITHIN),
                             last_upload_at=to_local(d.last_upload_at), pending=d.pending, sd_used_pct=d.sd_used_pct,
                             active_since=d.active_since))
    return out


@app.post("/api/devices/{device_id}/heartbeat", status_code=204, tags=["拍照站"], dependencies=[Depends(device_auth)])
def heartbeat(device_id: str, body: HeartbeatIn, db: Session = Depends(get_db)):
    d = db.get(Device, device_id)
    if not d:
        raise HTTPException(404, "沒有這個拍照站")
    d.last_heartbeat_at, d.pending, d.sd_used_pct = now(), body.pending, body.sd_used_pct
    db.commit()


@app.get("/api/devices/{device_id}/commands", tags=["拍照站"], dependencies=[Depends(device_auth)])
def device_commands(device_id: str, db: Session = Depends(get_db)):
    d = db.get(Device, device_id)
    if not d:
        raise HTTPException(404, "沒有這個拍照站")
    return {"retake": _retake.pop(d.store_id, False)}


@app.post("/api/stores/{store_id}/retake", status_code=204, tags=["菜口平板"])
def request_retake(store_id: str):
    _retake[store_id] = True


# ---------- 拍照站上傳 ----------
@app.post("/api/captures", response_model=CaptureOut, tags=["拍照站"], dependencies=[Depends(device_auth)])
async def upload_capture(
    device_id: str = Form(...),
    captured_at: datetime = Form(...),
    weight_g: int = Form(0),
    upload_id: str = Form(..., description="拍照站產生的唯一編號；補傳時重送同一個不會重複建立"),
    image: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    exist = db.scalar(select(Capture).where(Capture.upload_id == upload_id))
    if exist:
        return capture_out(exist)
    dev = db.get(Device, device_id)
    if not dev:
        raise HTTPException(404, "沒有這個拍照站")
    if captured_at.tzinfo is None:
        captured_at = captured_at.replace(tzinfo=TZ)
    local = captured_at.astimezone(TZ)
    captured_at = to_db(captured_at)

    # 上一盤沒按的，依模式自動結案（見 rules.py）
    prev = db.scalars(select(Capture).where(Capture.store_id == dev.store_id)
                      .order_by(Capture.captured_at.desc()).limit(1)).first()
    if prev:
        close_previous(prev, setting(db, "pass_mode", "collect"), now())

    day_start, day_end = _day_range(local.date().isoformat())
    n = len(db.scalars(select(Capture.id).where(Capture.captured_at >= day_start, Capture.captured_at < day_end)).all())
    cid = f"D-{local:%m%d}-{n + 1:03d}"
    rel = Path(dev.store_id) / f"{local:%Y-%m-%d}" / f"{cid}.jpg"
    (config.PHOTO_DIR / rel.parent).mkdir(parents=True, exist_ok=True)
    (config.PHOTO_DIR / rel).write_bytes(await image.read())

    c = Capture(id=cid, store_id=dev.store_id, device_id=dev.id, captured_at=captured_at, weight_g=weight_g,
                photo_path=rel.as_posix(), upload_id=upload_id, dish_source="model")
    c.decision = ChefDecision(capture_id=cid, verdict=None)
    c.annotation = Annotation(capture_id=cid, reasons=[], usage=default_usage(cid))
    db.add(c)
    dev.last_upload_at = now()
    db.commit()
    return capture_out(c)


@app.post("/api/captures/{cid}/prediction", response_model=CaptureOut, tags=["模型"], dependencies=[Depends(device_auth)])
def write_prediction(cid: str, body: PredictionIO, db: Session = Depends(get_db)):
    """模型放樹莓派或主機都呼叫這個接口寫回結果"""
    c = get_capture(db, cid)
    c.predictions.append(Prediction(capture_id=cid, created_at=now(), **body.model_dump()))
    if c.dish_source != "team":
        c.dish_id = body.dish_id
    db.commit()
    return capture_out(c)


# ---------- 菜口平板 ----------
def _day_range(date: str) -> tuple[datetime, datetime]:
    d = datetime.fromisoformat(date).date()
    start = datetime.combine(d, time(0), TZ)
    return to_db(start), to_db(start + timedelta(days=1))


@app.get("/api/captures", response_model=list[CaptureOut], tags=["共用"])
def list_captures(storeId: str | None = None, dishId: str | None = None, date: str | None = None,
                  db: Session = Depends(get_db)):
    start, end = _day_range(date or datetime.now(TZ).date().isoformat())
    q = select(Capture).where(Capture.captured_at >= start, Capture.captured_at < end)
    if storeId:
        q = q.where(Capture.store_id == storeId)
    if dishId:
        q = q.where(Capture.dish_id == dishId)
    return [capture_out(c) for c in db.scalars(q.order_by(Capture.captured_at))]


@app.post("/api/captures/{cid}/decision", response_model=CaptureOut, tags=["菜口平板"])
def decide(cid: str, body: DecisionIn, db: Session = Depends(get_db)):
    c = get_capture(db, cid)
    if c.decision is None:
        c.decision = ChefDecision(capture_id=cid)
    d = c.decision
    d.verdict, d.override, d.auto = body.verdict, body.override, False
    d.decided_at = now() if body.verdict else None
    db.commit()
    return capture_out(c)


# ---------- 團隊後台 ----------
@app.patch("/api/captures/{cid}/annotation", response_model=CaptureOut, tags=["團隊後台"])
def annotate(cid: str, body: AnnotationPatch, user: str = Depends(team_auth), db: Session = Depends(get_db)):
    c = get_capture(db, cid)
    if c.annotation is None:
        c.annotation = Annotation(capture_id=cid, reasons=[], usage=default_usage(cid))
    a = c.annotation
    patch = body.model_dump(exclude_unset=True)
    if "dish_id" in patch:
        if not db.get(Dish, patch["dish_id"]):
            raise HTTPException(404, "沒有這道菜")
        c.dish_id, c.dish_source = patch.pop("dish_id"), "team"
    for k, v in patch.items():
        setattr(a, k, v)
    a.updated_by = user
    db.commit()
    return capture_out(c)


@app.get("/api/dishes", response_model=list[DishOut], tags=["共用"])
def list_dishes(db: Session = Depends(get_db)):
    return db.scalars(select(Dish).order_by(Dish.name)).all()


@app.post("/api/dishes", response_model=DishOut, tags=["團隊後台"], dependencies=[Depends(team_auth)])
def create_dish(body: DishIn, db: Session = Depends(get_db)):
    d = Dish(id=f"dish-{secrets.token_hex(4)}", name=body.name, plate=body.plate, avg_weight_g=600,
             reasons=["份量不足", "盤緣髒"], active=True, sample_image=None)
    db.add(d)
    db.commit()
    return d


@app.patch("/api/dishes/{dish_id}", response_model=DishOut, tags=["團隊後台"], dependencies=[Depends(team_auth)])
def update_dish(dish_id: str, body: DishPatch, db: Session = Depends(get_db)):
    d = db.get(Dish, dish_id)
    if not d:
        raise HTTPException(404, "沒有這道菜")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(d, k, v)
    db.commit()
    return d


@app.get("/api/settings", response_model=SettingsIO, tags=["共用"])
def get_settings(db: Session = Depends(get_db)):
    return SettingsIO(pass_mode=setting(db, "pass_mode", "collect"))


@app.put("/api/settings", response_model=SettingsIO, tags=["團隊後台"], dependencies=[Depends(team_auth)])
def save_settings(body: SettingsIO, db: Session = Depends(get_db)):
    s = db.get(Setting, "pass_mode") or Setting(key="pass_mode", value="collect")
    s.value = body.pass_mode
    db.merge(s)
    db.commit()
    return body


@app.post("/api/exports", response_model=ExportOut, tags=["團隊後台"], dependencies=[Depends(team_auth)])
def export_training_set(body: ExportIn, db: Session = Depends(get_db)):
    """打包已決定的照片：每道菜一個資料夾＋manifest.csv，給 Colab 用"""
    q = select(Capture).join(ChefDecision).where(ChefDecision.verdict.is_not(None), Capture.dish_id.is_not(None))
    if body.dish_id:
        q = q.where(Capture.dish_id == body.dish_id)
    caps = db.scalars(q.order_by(Capture.captured_at)).all()
    dishes = {d.id: d for d in db.scalars(select(Dish))}
    name = f"caikou-{datetime.now(TZ):%Y%m%d-%H%M%S}.zip"
    buf, rows, counts = io.StringIO(), [], {}
    w = csv.writer(buf)
    w.writerow(["file", "capture_id", "dish_id", "dish", "store_id", "captured_at", "weight_g",
                "chef_verdict", "auto", "reasons", "usage", "model_version", "ai_verdict"])
    with zipfile.ZipFile(config.EXPORT_DIR / name, "w", zipfile.ZIP_DEFLATED) as z:
        for c in caps:
            a = c.annotation
            usage = a.usage if a else default_usage(c.id)
            f = f"{c.dish_id}/{c.id}.jpg"
            src = config.PHOTO_DIR / c.photo_path
            if src.exists():
                z.write(src, f)
            p = c.predictions[-1] if c.predictions else None
            w.writerow([f, c.id, c.dish_id, dishes[c.dish_id].name if c.dish_id in dishes else "", c.store_id,
                        to_local(c.captured_at).isoformat(), c.weight_g, c.decision.verdict, c.decision.auto,
                        "|".join(a.reasons) if a else "", usage, p.model_version if p else "", p.verdict if p else ""])
            counts.setdefault(c.dish_id, {"train": 0, "test": 0, "accept": 0})[usage] += 1
        z.writestr("manifest.csv", "﻿" + buf.getvalue())
    for did, n in counts.items():
        rows.append(ExportRow(dish_id=did, name=dishes[did].name if did in dishes else did, **n))
    return ExportOut(total=len(caps), by_dish=rows, download_url=f"/api/exports/{name}")


@app.get("/api/exports/{name}", tags=["團隊後台"])
def download_export(name: str):
    path = (config.EXPORT_DIR / name).resolve()
    if path.parent != config.EXPORT_DIR.resolve() or not path.exists():
        raise HTTPException(404, "找不到檔案")
    return FileResponse(path, filename=name, media_type="application/zip")


@app.get("/api/health", tags=["共用"])
def health():
    return {"ok": True}
