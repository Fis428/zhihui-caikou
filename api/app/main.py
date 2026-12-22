"""智慧菜口 後端 API

主機在公開網路上，除了登入與 health，每個接口都要驗證身分（見 auth.py）：
  拍照站（X-Device-Token，每台一把）：上傳照片、心跳、查詢重拍指令
  模型（X-Model-Token）：拿待判照片、寫回判定
  團隊（登入 cookie）：看資料、標菜名、菜品、設定、匯出訓練資料
完整說明見 README.md。本機開發時打開 http://localhost:8000/docs 可直接試每個接口。
"""
import csv
import io
import secrets
import zipfile
from collections import Counter
from datetime import datetime, time, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse
from PIL import Image, ImageOps
from sqlalchemy import and_, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from . import auth, config
from .auth import device_auth, model_auth, photo_auth, team_auth
from .db import Base, SessionLocal, engine, get_db
from .models import Annotation, Capture, ChefDecision, Device, Dish, Prediction, Setting, Store
from .rules import close_capture, default_usage
from .schemas import (
    AnnotationPatch, CaptureOut, DaySummary, DecisionIn, DeviceOut, DishIn, DishOut, DishPatch, DishSummary,
    ExportIn, ExportOut, ExportRow, HeartbeatIn, LoginIn, PendingOut, PredictionIO, SettingsIO, StoreOut,
    SummaryOut, UserOut,
)
from .seed import seed

TZ = ZoneInfo("Asia/Taipei")
ONLINE_WITHIN = timedelta(minutes=3)
KEEP_EXPORTS = 5

config.PHOTO_DIR.mkdir(parents=True, exist_ok=True)
config.EXPORT_DIR.mkdir(parents=True, exist_ok=True)
Base.metadata.create_all(engine)   # M1 直接建表；之後改用 Alembic 做版本遷移
with SessionLocal() as _db:
    seed(_db)

_docs = {} if config.DEV else {"docs_url": None, "redoc_url": None, "openapi_url": None}
app = FastAPI(title="智慧菜口 API", version="0.2.0", **_docs)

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


# ---------- 轉成前端格式 ----------
def setting(db: Session, key: str, default: str) -> str:
    s = db.get(Setting, key)
    return s.value if s else default


def thumb_path(photo_path: str) -> str:
    return str(Path(photo_path).with_suffix("")) + "_s.jpg"


def capture_out(c: Capture) -> CaptureOut:
    p = c.predictions[-1] if c.predictions else None
    d, a = c.decision, c.annotation
    return CaptureOut(
        id=c.id, store_id=c.store_id, device_id=c.device_id, dish_id=c.dish_id or "",
        captured_at=to_local(c.captured_at), removed_at=to_local(c.removed_at), weight_g=c.weight_g,
        image_url=f"/photos/{c.photo_path}", thumb_url=f"/photos/{thumb_path(c.photo_path)}",
        dish_source=c.dish_source if c.dish_id else None, labeled_by=c.labeled_by, labeled_at=to_local(c.labeled_at),
        prediction=PredictionIO.model_validate(p) if p else None,
        decision={"verdict": d.verdict if d else None, "override": bool(d and d.override),
                  "auto": bool(d and d.auto), "decided_at": to_local(d.decided_at) if d else None},
        annotation={"reasons": a.reasons if a else [], "unknown": bool(a and a.unknown),
                    "review": a.review if a else None, "usage": a.usage if a else default_usage(c.id)},
    )


def get_device(db: Session, device_id: str, token_device: str) -> Device:
    """每把金鑰只能操作自己那台"""
    if device_id != token_device:
        raise HTTPException(403, f"這把金鑰是 {token_device} 的，不能用在 {device_id}")
    d = db.get(Device, device_id)
    if not d:
        raise HTTPException(404, "沒有這個拍照站")
    return d


def get_capture(db: Session, cid: str) -> Capture:
    c = db.get(Capture, cid)
    if not c:
        raise HTTPException(404, f"找不到 {cid}")
    return c


# ---------- 登入 ----------
@app.post("/api/auth/login", response_model=UserOut, tags=["登入"])
def login(body: LoginIn, request: Request, response: Response):
    auth.login(request, response, body.account, body.password)
    return UserOut(account=body.account)


@app.post("/api/auth/logout", status_code=204, tags=["登入"])
def logout(response: Response):
    auth.logout(response)


@app.get("/api/auth/me", response_model=UserOut, tags=["登入"])
def me(user: str = Depends(team_auth)):
    return UserOut(account=user)


# ---------- 門市與拍照站 ----------
@app.get("/api/stores", response_model=list[StoreOut], tags=["團隊"], dependencies=[Depends(team_auth)])
def list_stores(db: Session = Depends(get_db)):
    return db.scalars(select(Store).order_by(Store.id)).all()


@app.get("/api/devices", response_model=list[DeviceOut], tags=["團隊"], dependencies=[Depends(team_auth)])
def list_devices(db: Session = Depends(get_db)):
    out = []
    for d in db.scalars(select(Device).order_by(Device.id)):
        hb = to_local(d.last_heartbeat_at)
        out.append(DeviceOut(id=d.id, store_id=d.store_id,
                             online=bool(hb and datetime.now(TZ) - hb < ONLINE_WITHIN),
                             last_upload_at=to_local(d.last_upload_at), pending=d.pending, sd_used_pct=d.sd_used_pct,
                             active_since=d.active_since))
    return out


@app.post("/api/devices/{device_id}/heartbeat", status_code=204, tags=["拍照站"])
def heartbeat(device_id: str, body: HeartbeatIn, token: str = Depends(device_auth), db: Session = Depends(get_db)):
    d = get_device(db, device_id, token)
    d.last_heartbeat_at, d.pending, d.sd_used_pct = now(), body.pending, body.sd_used_pct
    db.commit()


@app.get("/api/devices/{device_id}/commands", tags=["拍照站"])
def device_commands(device_id: str, token: str = Depends(device_auth), db: Session = Depends(get_db)):
    d = get_device(db, device_id, token)
    return {"retake": _retake.pop(d.store_id, False)}


@app.post("/api/stores/{store_id}/retake", status_code=204, tags=["菜口螢幕"], dependencies=[Depends(team_auth)])
def request_retake(store_id: str):
    _retake[store_id] = True


# ---------- 拍照站上傳 ----------
def read_photo(raw: bytes) -> tuple[Image.Image, str]:
    """確認真的是照片，並轉正方向；回傳影像與副檔名"""
    if len(raw) > config.MAX_PHOTO_BYTES:
        raise HTTPException(413, "照片太大")
    try:
        img = Image.open(io.BytesIO(raw))
        fmt = img.format
        img.load()
    except Exception:
        raise HTTPException(422, "這不是可以讀的照片") from None
    if fmt not in ("JPEG", "PNG"):
        raise HTTPException(422, "照片只收 JPG 或 PNG")
    return ImageOps.exif_transpose(img).convert("RGB"), ".jpg" if fmt == "JPEG" else ".png"


def next_id(db: Session, local: datetime) -> str:
    prefix = f"D-{local:%y%m%d}-"
    last = db.scalars(select(Capture.id).where(Capture.id.startswith(prefix))
                      .order_by(Capture.id.desc()).limit(1)).first()
    return f"{prefix}{int(last.removeprefix(prefix)) + 1 if last else 1:04d}"


def close_neighbours(db: Session, c: Capture, mode: str) -> None:
    """後面已經有下一盤的就結案。補傳進來的舊照片也適用，不會一直停在待判"""
    same = select(Capture).where(Capture.store_id == c.store_id, Capture.id != c.id)
    prev = db.scalars(same.where(Capture.captured_at < c.captured_at)
                      .order_by(Capture.captured_at.desc()).limit(1)).first()
    if prev:
        close_capture(prev, mode, now())
    if db.scalars(same.where(Capture.captured_at > c.captured_at).limit(1)).first():
        close_capture(c, mode, now())


@app.post("/api/captures", response_model=CaptureOut, tags=["拍照站"])
def upload_capture(
    device_id: str = Form(...),
    captured_at: datetime = Form(..., description="拍攝時間，請帶時區；沒帶就當台北時間"),
    weight_g: int = Form(0),
    upload_id: str = Form(..., max_length=64, description="拍照站產生的唯一編號；重送同一個不會重複建立"),
    removed_at: datetime | None = Form(None, description="盤子拿走的時間（選填）"),
    image: UploadFile = File(...),
    token: str = Depends(device_auth),
    db: Session = Depends(get_db),
):
    dev = get_device(db, device_id, token)
    exist = db.scalar(select(Capture).where(Capture.upload_id == upload_id))
    if exist:
        return capture_out(exist)
    raw = image.file.read(config.MAX_PHOTO_BYTES + 1)
    img, ext = read_photo(raw)
    if captured_at.tzinfo is None:
        captured_at = captured_at.replace(tzinfo=TZ)
    local = captured_at.astimezone(TZ)
    store_id, dev_id = dev.store_id, dev.id

    # 兩筆同時進來可能搶到同一個編號，撞到就換下一個
    for _ in range(5):
        cid = next_id(db, local)
        rel = Path(store_id) / f"{local:%Y-%m-%d}" / f"{cid}{ext}"
        c = Capture(id=cid, store_id=store_id, device_id=dev_id, captured_at=to_db(captured_at),
                    removed_at=to_db(removed_at) if removed_at else None, weight_g=weight_g,
                    photo_path=rel.as_posix(), upload_id=upload_id, dish_source="model")
        c.decision = ChefDecision(capture_id=cid, verdict=None)
        c.annotation = Annotation(capture_id=cid, reasons=[], usage=default_usage(cid))
        db.add(c)
        try:
            db.flush()
            break
        except IntegrityError:
            db.rollback()
            exist = db.scalar(select(Capture).where(Capture.upload_id == upload_id))
            if exist:
                return capture_out(exist)
    else:
        raise HTTPException(503, "編號忙碌，請稍後重送")

    (config.PHOTO_DIR / rel.parent).mkdir(parents=True, exist_ok=True)
    (config.PHOTO_DIR / rel).write_bytes(raw)
    img.thumbnail((640, 640))
    img.save(config.PHOTO_DIR / thumb_path(rel.as_posix()), quality=80)

    close_neighbours(db, c, setting(db, "pass_mode", "collect"))
    db.get(Device, dev_id).last_upload_at = now()
    db.commit()
    return capture_out(c)


@app.get("/photos/{path:path}", tags=["共用"], dependencies=[Depends(photo_auth)])
def photo(path: str):
    root = config.PHOTO_DIR.resolve()
    f = (root / path).resolve()
    if not f.is_relative_to(root) or not f.is_file():
        raise HTTPException(404, "找不到照片")
    return FileResponse(f, headers={"Cache-Control": "private, max-age=86400"})


# ---------- 模型 ----------
@app.get("/api/model/pending", response_model=list[PendingOut], tags=["模型"], dependencies=[Depends(model_auth)])
def model_pending(model_version: str, limit: int = 20, db: Session = Depends(get_db)):
    """這個模型版本還沒判過的照片，新的先給。換新版本時舊照片會重新出現，可以重判"""
    done = select(Prediction.capture_id).where(Prediction.model_version == model_version)
    q = (select(Capture).where(Capture.id.not_in(done))
         .order_by(Capture.captured_at.desc()).limit(max(1, min(limit, 200))))
    return [PendingOut(id=c.id, image_url=f"/photos/{c.photo_path}", weight_g=c.weight_g,
                       captured_at=to_local(c.captured_at)) for c in db.scalars(q)]


@app.post("/api/captures/{cid}/prediction", response_model=CaptureOut, tags=["模型"], dependencies=[Depends(model_auth)])
def write_prediction(cid: str, body: PredictionIO, db: Session = Depends(get_db)):
    """模型放哪裡都呼叫這個接口寫回結果。人確認過的菜名不會被覆蓋"""
    c = get_capture(db, cid)
    if not db.get(Dish, body.dish_id):
        raise HTTPException(422, f"沒有這道菜：{body.dish_id}")
    c.predictions.append(Prediction(capture_id=cid, created_at=now(), **body.model_dump()))
    if c.dish_source != "team":
        c.dish_id = body.dish_id
    db.commit()
    return capture_out(c)


# ---------- 看資料 ----------
def _day_range(date: str) -> tuple[datetime, datetime]:
    d = datetime.fromisoformat(date).date()
    start = datetime.combine(d, time(0), TZ)
    return to_db(start), to_db(start + timedelta(days=1))


_SKIPPED = Capture.id.in_(select(Annotation.capture_id).where(Annotation.usage == "skip"))
_LABEL = {
    "todo": and_(Capture.dish_source != "team", ~_SKIPPED),
    "done": and_(Capture.dish_source == "team", ~_SKIPPED),
    "skip": _SKIPPED,
}


@app.get("/api/captures", response_model=list[CaptureOut], tags=["團隊"], dependencies=[Depends(team_auth)])
def list_captures(storeId: str | None = None, dishId: str | None = None, date: str | None = None,
                  label: str | None = None, limit: int = 1000, db: Session = Depends(get_db)):
    """某天的紀錄（預設今天）。label=todo／done／skip 且沒給日期時，跨所有日期"""
    q = select(Capture).options(selectinload(Capture.predictions), selectinload(Capture.decision),
                                selectinload(Capture.annotation))
    if label is not None and label not in _LABEL:
        raise HTTPException(422, "label 只能是 todo、done、skip")
    if label:
        q = q.where(_LABEL[label])
    if date or not label:
        try:
            start, end = _day_range(date or datetime.now(TZ).date().isoformat())
        except ValueError:
            raise HTTPException(422, "日期格式是 YYYY-MM-DD") from None
        q = q.where(Capture.captured_at >= start, Capture.captured_at < end)
    if storeId:
        q = q.where(Capture.store_id == storeId)
    if dishId:
        q = q.where(Capture.dish_id == dishId)
    q = q.order_by(Capture.captured_at, Capture.id).limit(max(1, min(limit, 2000)))
    return [capture_out(c) for c in db.scalars(q)]


@app.get("/api/summary", response_model=SummaryOut, tags=["團隊"], dependencies=[Depends(team_auth)])
def summary(db: Session = Depends(get_db)):
    rows = db.execute(select(Capture.captured_at, Capture.dish_source, Capture.dish_id, Annotation.usage)
                      .outerjoin(Annotation, Annotation.capture_id == Capture.id)).all()
    total, todo, dishes, skipped = Counter(), Counter(), Counter(), 0
    for at, source, dish_id, usage in rows:
        day = to_local(at).date().isoformat()
        total[day] += 1
        if usage == "skip":
            skipped += 1
        elif source == "team":
            dishes[dish_id] += 1
        else:
            todo[day] += 1
    return SummaryOut(
        total=len(rows), todo=todo.total(), labeled=dishes.total(), skipped=skipped,
        days=[DaySummary(date=d, total=total[d], todo=todo[d]) for d in sorted(total, reverse=True)],
        by_dish=[DishSummary(dish_id=d, labeled=n) for d, n in dishes.items()],
    )


@app.post("/api/captures/{cid}/decision", response_model=CaptureOut, tags=["菜口螢幕"], dependencies=[Depends(team_auth)])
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
@app.patch("/api/captures/{cid}/annotation", response_model=CaptureOut, tags=["團隊"])
def annotate(cid: str, body: AnnotationPatch, user: str = Depends(team_auth), db: Session = Depends(get_db)):
    c = get_capture(db, cid)
    if c.annotation is None:
        c.annotation = Annotation(capture_id=cid, reasons=[], usage=default_usage(cid))
    a = c.annotation
    patch = body.model_dump(exclude_unset=True)
    if "dish_id" in patch:
        dish_id = patch.pop("dish_id")
        if dish_id is None:      # 取消確認：回到模型猜的
            c.dish_id = c.predictions[-1].dish_id if c.predictions else None
            c.dish_source, c.labeled_by, c.labeled_at = "model", None, None
        elif db.get(Dish, dish_id):
            c.dish_id, c.dish_source, c.labeled_by, c.labeled_at = dish_id, "team", user, now()
        else:
            raise HTTPException(404, "沒有這道菜")
    if "usage" in patch and patch["usage"] is None:
        patch["usage"] = default_usage(cid)
    for k, v in patch.items():
        if v is not None or k == "review":
            setattr(a, k, v)
    a.updated_by = user
    db.commit()
    return capture_out(c)


@app.get("/api/dishes", response_model=list[DishOut], tags=["團隊"], dependencies=[Depends(team_auth)])
def list_dishes(db: Session = Depends(get_db)):
    return db.scalars(select(Dish).order_by(Dish.name)).all()


@app.post("/api/dishes", response_model=DishOut, tags=["團隊"], dependencies=[Depends(team_auth)])
def create_dish(body: DishIn, db: Session = Depends(get_db)):
    d = Dish(id=f"dish-{secrets.token_hex(4)}", name=body.name, plate=body.plate, avg_weight_g=600,
             reasons=["份量不足", "盤緣髒"], active=True, sample_image=None)
    db.add(d)
    db.commit()
    return d


@app.patch("/api/dishes/{dish_id}", response_model=DishOut, tags=["團隊"], dependencies=[Depends(team_auth)])
def update_dish(dish_id: str, body: DishPatch, db: Session = Depends(get_db)):
    d = db.get(Dish, dish_id)
    if not d:
        raise HTTPException(404, "沒有這道菜")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(d, k, v)
    db.commit()
    return d


@app.get("/api/settings", response_model=SettingsIO, tags=["團隊"], dependencies=[Depends(team_auth)])
def get_settings(db: Session = Depends(get_db)):
    return SettingsIO(pass_mode=setting(db, "pass_mode", "collect"))


@app.put("/api/settings", response_model=SettingsIO, tags=["團隊"], dependencies=[Depends(team_auth)])
def save_settings(body: SettingsIO, db: Session = Depends(get_db)):
    s = db.get(Setting, "pass_mode") or Setting(key="pass_mode", value="collect")
    s.value = body.pass_mode
    db.merge(s)
    db.commit()
    return body


@app.post("/api/exports", response_model=ExportOut, tags=["團隊"], dependencies=[Depends(team_auth)])
def export_training_set(body: ExportIn, db: Session = Depends(get_db)):
    """打包人工確認過菜名的照片：每道菜一個資料夾＋manifest.csv，給 Colab 用。

    只有模型猜的、標為不使用的都不放，避免模型拿自己的答案訓練自己。
    """
    q = select(Capture).where(_LABEL["done"])
    if body.dish_id:
        q = q.where(Capture.dish_id == body.dish_id)
    caps = db.scalars(q.order_by(Capture.captured_at)).all()
    dishes = {d.id: d for d in db.scalars(select(Dish))}
    name = f"caikou-{datetime.now(TZ):%Y%m%d-%H%M%S}.zip"
    buf, counts = io.StringIO(), {}
    w = csv.writer(buf)
    w.writerow(["file", "capture_id", "dish_id", "dish", "labeled_by", "labeled_at", "usage", "store_id", "captured_at",
                "removed_at", "weight_g", "verdict", "reasons", "model_version", "model_dish_id", "model_confidence"])
    with zipfile.ZipFile(config.EXPORT_DIR / name, "w", zipfile.ZIP_STORED) as z:   # 照片已壓縮過，不用再壓
        for c in caps:
            src = config.PHOTO_DIR / c.photo_path
            if not src.exists():
                continue
            usage = c.annotation.usage if c.annotation else default_usage(c.id)
            f = f"{c.dish_id}/{c.id}{src.suffix}"
            z.write(src, f)
            p = c.predictions[-1] if c.predictions else None
            iso = lambda t: to_local(t).isoformat() if t else ""   # noqa: E731
            w.writerow([f, c.id, c.dish_id, dishes[c.dish_id].name, c.labeled_by, iso(c.labeled_at), usage, c.store_id,
                        iso(c.captured_at), iso(c.removed_at), c.weight_g, (c.decision and c.decision.verdict) or "",
                        "|".join(c.annotation.reasons) if c.annotation else "",
                        p.model_version if p else "", p.dish_id if p else "", p.confidence if p else ""])
            counts.setdefault(c.dish_id, {"train": 0, "test": 0, "accept": 0})[usage] += 1
        z.writestr("manifest.csv", "\ufeff" + buf.getvalue())
    for old in sorted(config.EXPORT_DIR.glob("caikou-*.zip"))[:-KEEP_EXPORTS]:
        old.unlink(missing_ok=True)
    rows = [ExportRow(dish_id=d, name=dishes[d].name, **n) for d, n in counts.items()]
    return ExportOut(total=sum(r.train + r.test + r.accept for r in rows), by_dish=rows,
                     download_url=f"/api/exports/{name}")


@app.get("/api/exports/{name}", tags=["團隊"], dependencies=[Depends(team_auth)])
def download_export(name: str):
    path = (config.EXPORT_DIR / name).resolve()
    if path.parent != config.EXPORT_DIR.resolve() or not path.exists():
        raise HTTPException(404, "找不到檔案")
    return FileResponse(path, filename=name, media_type="application/zip")


@app.get("/api/health", tags=["共用"])
def health():
    return {"ok": True}
