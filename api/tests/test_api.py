"""跑法：cd api && python -m pytest。用暫存資料夾與 SQLite，不碰正式資料。"""
import io
import os
import tempfile
import zipfile
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

_tmp = tempfile.mkdtemp()
os.environ.update(DATABASE_URL=f"sqlite:///{_tmp}/t.db", PHOTO_DIR=f"{_tmp}/p", EXPORT_DIR=f"{_tmp}/e",
                  DEVICE_TOKENS="PI-01:dev1,PI-09:dev9", MODEL_TOKEN="m1", TEAM_ACCOUNTS="liang:pw", SESSION_SECRET="s")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

from app import auth  # noqa: E402
from app.main import app  # noqa: E402

TZ = ZoneInfo("Asia/Taipei")
NOON = datetime.now(TZ).replace(hour=12, minute=0, second=0, microsecond=0)
DEV, MODEL = {"X-Device-Token": "dev1"}, {"X-Model-Token": "m1"}
anon = TestClient(app)


def photo() -> bytes:
    b = io.BytesIO()
    Image.new("RGB", (1200, 900), "brown").save(b, "JPEG")
    return b.getvalue()


def upload(uid, at, headers=DEV, device="PI-01", data=None, **extra):
    return anon.post("/api/captures", headers=headers,
                     data={"device_id": device, "captured_at": at.isoformat(), "weight_g": 600, "upload_id": uid, **extra},
                     files={"image": ("a.jpg", data or photo(), "image/jpeg")})


@pytest.fixture(scope="module")
def team():
    c = TestClient(app)
    assert c.post("/api/auth/login", json={"account": "liang", "password": "pw"}).status_code == 200
    return c


def test_everything_needs_auth():
    skip = {"/api/auth/login", "/api/auth/logout", "/api/health"}
    seen = 0
    for r in app.routes:
        path = getattr(r, "path", "")
        if not path.startswith(("/api", "/photos")) or path in skip:
            continue
        url = path.replace("{path:path}", "x.jpg").replace("{", "").replace("}", "")
        for m in r.methods - {"HEAD", "OPTIONS"}:
            seen += 1
            assert anon.request(m, url).status_code == 401, f"{m} {path} 沒有擋"
    assert seen >= 18


def test_tokens_are_separate(team):
    assert upload("x1", NOON, headers=MODEL).status_code == 401
    assert upload("x1", NOON, headers={"X-Device-Token": "dev9"}).status_code == 403      # 別台的金鑰
    assert anon.get("/api/model/pending?model_version=v", headers=DEV).status_code == 401
    assert anon.get("/api/captures", headers=DEV).status_code == 401


def test_flow(team):
    y = NOON - timedelta(days=1)
    a, b = upload("a", NOON).json(), upload("b", NOON + timedelta(minutes=5)).json()
    late = upload("late", NOON - timedelta(hours=1)).json()      # 補傳今天較早的
    old = upload("old", y, removed_at=(y + timedelta(minutes=1)).isoformat()).json()
    assert upload("a", NOON).json()["id"] == a["id"]             # 重送不重複
    assert len({x["id"] for x in (a, b, late, old)}) == 4
    assert old["removedAt"]

    today = {x["id"]: x for x in team.get("/api/captures").json()}
    assert set(today) == {a["id"], b["id"], late["id"]}
    for i in (a["id"], late["id"]):                              # 沒人按＝已端走，不是合格
        assert today[i]["decision"]["auto"] and today[i]["decision"]["verdict"] is None
    assert not today[b["id"]]["decision"]["auto"]                # 最後一盤還在台上

    s = team.get("/api/summary").json()
    assert (s["total"], s["todo"], len(s["days"])) == (4, 4, 2)
    assert len(team.get("/api/captures?label=todo").json()) == 4  # 跨日期

    # 照片：登入或模型金鑰才看得到
    assert anon.get(a["imageUrl"]).status_code == 401
    assert team.get(a["imageUrl"]).status_code == 200
    assert anon.get(a["imageUrl"], headers=MODEL).status_code == 200
    assert Image.open(io.BytesIO(team.get(a["thumbUrl"]).content)).width == 640
    assert team.get("/photos/%2e%2e/t.db").status_code == 404

    # 模型：拿待判 → 寫回 → 不再出現
    assert len(anon.get("/api/model/pending?model_version=v0", headers=MODEL).json()) == 4
    body = {"dishId": "clam", "confidence": 0.8, "verdict": "?", "modelVersion": "v0"}
    for x in (a, b):
        assert anon.post(f"/api/captures/{x['id']}/prediction", headers=MODEL, json=body).json()["dishSource"] == "model"
    assert len(anon.get("/api/model/pending?model_version=v0", headers=MODEL).json()) == 2
    assert anon.post(f"/api/captures/{a['id']}/prediction", headers=MODEL, json={**body, "dishId": "nope"}).status_code == 422

    # 標菜名
    r = team.patch(f"/api/captures/{a['id']}/annotation", json={"dishId": "gongbao"}).json()
    assert (r["dishId"], r["dishSource"], r["labeledBy"]) == ("gongbao", "team", "liang")
    anon.post(f"/api/captures/{a['id']}/prediction", headers=MODEL, json={**body, "modelVersion": "v1"})
    assert team.get("/api/captures?label=done").json()[0]["dishId"] == "gongbao"   # 不被模型蓋掉
    team.patch(f"/api/captures/{old['id']}/annotation", json={"dishId": "trio"})
    team.patch(f"/api/captures/{late['id']}/annotation", json={"usage": "skip"})
    s = team.get("/api/summary").json()
    assert (s["todo"], s["labeled"], s["skipped"]) == (1, 2, 1)

    # 匯出：只有人確認過的，補傳的也要在
    e = team.post("/api/exports", json={}).json()
    assert e["total"] == 2
    z = zipfile.ZipFile(io.BytesIO(team.get(e["downloadUrl"]).content))
    assert set(z.namelist()) == {f"gongbao/{a['id']}.jpg", f"trio/{old['id']}.jpg", "manifest.csv"}

    # 復原：回到模型猜的；不使用也能拿回來
    r = team.patch(f"/api/captures/{a['id']}/annotation", json={"dishId": None}).json()
    assert (r["dishId"], r["dishSource"], r["labeledBy"]) == ("clam", "model", None)
    assert team.patch(f"/api/captures/{late['id']}/annotation", json={"usage": None}).json()["annotation"]["usage"] != "skip"


def test_bad_photo():
    assert upload("bad", NOON, data=b"not a photo").status_code == 422


def test_login_lockout_and_logout():
    auth._fails.clear()
    c = TestClient(app)
    codes = [c.post("/api/auth/login", json={"account": "liang", "password": "no"}).status_code for _ in range(9)]
    assert codes == [401] * 8 + [429]
    auth._fails.clear()
    c.post("/api/auth/login", json={"account": "liang", "password": "pw"})
    assert c.get("/api/auth/me").status_code == 200
    c.cookies.set(auth.COOKIE, "liang|9999999999|bad")
    assert TestClient(app, cookies={auth.COOKIE: "liang|9999999999|bad"}).get("/api/auth/me").status_code == 401
