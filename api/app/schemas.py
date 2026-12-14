"""API 的輸入輸出格式。JSON 一律用 camelCase，和前端 types.ts 一樣。"""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class Out(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class StoreOut(Out):
    id: str
    name: str


class DeviceOut(Out):
    id: str
    store_id: str
    online: bool
    last_upload_at: datetime | None
    pending: int
    sd_used_pct: int
    active_since: str


class DishOut(Out):
    id: str
    name: str
    plate: str
    avg_weight_g: int
    reasons: list[str]
    active: bool
    sample_image: str | None


class DishIn(Out):
    name: str
    plate: str


class DishPatch(Out):
    name: str | None = None
    plate: str | None = None
    avg_weight_g: int | None = None
    reasons: list[str] | None = None
    active: bool | None = None


class PredictionIO(Out):
    dish_id: str
    confidence: float
    verdict: Literal["O", "X", "?"]
    reason: str | None = None
    model_version: str


class DecisionOut(Out):
    verdict: Literal["O", "X"] | None
    override: bool
    auto: bool
    decided_at: datetime | None


class DecisionIn(Out):
    verdict: Literal["O", "X"] | None
    override: bool = False


class AnnotationOut(Out):
    reasons: list[str]
    unknown: bool
    review: Literal["model_error", "spot_check"] | None
    usage: Literal["train", "test", "accept"]


class AnnotationPatch(Out):
    reasons: list[str] | None = None
    unknown: bool | None = None
    review: Literal["model_error", "spot_check"] | None = None
    usage: Literal["train", "test", "accept"] | None = None
    dish_id: str | None = None


class CaptureOut(Out):
    id: str
    store_id: str
    device_id: str
    dish_id: str
    captured_at: datetime
    weight_g: int
    image_url: str
    prediction: PredictionIO | None
    decision: DecisionOut
    annotation: AnnotationOut


class HeartbeatIn(Out):
    pending: int = 0
    sd_used_pct: int = 0


class SettingsIO(Out):
    pass_mode: Literal["collect", "ai"]


class LoginIn(Out):
    account: str
    password: str


class LoginOut(Out):
    account: str
    token: str


class ExportIn(Out):
    dish_id: str | None = None


class ExportRow(Out):
    dish_id: str
    name: str
    train: int
    test: int
    accept: int


class ExportOut(Out):
    total: int
    by_dish: list[ExportRow]
    download_url: str | None
