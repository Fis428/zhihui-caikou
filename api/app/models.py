"""資料表。欄位名稱和前端 web/src/data/types.ts 對應（這裡用 snake_case）。"""
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


class Store(Base):
    __tablename__ = "stores"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(64))


class Device(Base):
    """拍照站（樹莓派）"""
    __tablename__ = "devices"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)        # PI-01
    store_id: Mapped[str] = mapped_column(ForeignKey("stores.id"))
    active_since: Mapped[str] = mapped_column(String(10))                # YYYY-MM-DD
    last_heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_upload_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    pending: Mapped[int] = mapped_column(Integer, default=0)
    sd_used_pct: Mapped[int] = mapped_column(Integer, default=0)


class Dish(Base):
    __tablename__ = "dishes"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(64))
    plate: Mapped[str] = mapped_column(String(32))
    avg_weight_g: Mapped[int] = mapped_column(Integer, default=600)
    reasons: Mapped[list[str]] = mapped_column(JSON, default=list)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    sample_image: Mapped[str | None] = mapped_column(String(255))


class Capture(Base):
    """一盤菜＝一筆出餐紀錄"""
    __tablename__ = "captures"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)        # D-261228-001
    store_id: Mapped[str] = mapped_column(ForeignKey("stores.id"), index=True)
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id"))
    dish_id: Mapped[str | None] = mapped_column(ForeignKey("dishes.id"))  # 模型或團隊認定的菜
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # 盤子拿走的時間（拍照站有給才有）
    weight_g: Mapped[int] = mapped_column(Integer, default=0)
    photo_path: Mapped[str] = mapped_column(String(255))                 # PHOTO_DIR 底下的相對路徑
    upload_id: Mapped[str] = mapped_column(String(64), unique=True)      # 拍照站產生，補傳時避免重複
    dish_source: Mapped[str] = mapped_column(String(8), default="model") # model＝模型猜的 / team＝人確認過（不再被模型覆蓋）
    labeled_by: Mapped[str | None] = mapped_column(String(64))
    labeled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    predictions: Mapped[list["Prediction"]] = relationship(order_by="Prediction.created_at", cascade="all, delete-orphan")
    decision: Mapped["ChefDecision | None"] = relationship(uselist=False, cascade="all, delete-orphan")
    annotation: Mapped["Annotation | None"] = relationship(uselist=False, cascade="all, delete-orphan")


class Prediction(Base):
    """模型判定。同一盤可以有多個模型版本的結果，畫面用最新一筆"""
    __tablename__ = "predictions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    capture_id: Mapped[str] = mapped_column(ForeignKey("captures.id"), index=True)
    dish_id: Mapped[str] = mapped_column(String(64))
    confidence: Mapped[float] = mapped_column(Float)
    verdict: Mapped[str] = mapped_column(String(1))                      # O / X / ?
    reason: Mapped[str | None] = mapped_column(String(64))
    model_version: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class ChefDecision(Base):
    __tablename__ = "chef_decisions"
    capture_id: Mapped[str] = mapped_column(ForeignKey("captures.id"), primary_key=True)
    verdict: Mapped[str | None] = mapped_column(String(1))               # O / X / None
    override: Mapped[bool] = mapped_column(Boolean, default=False)
    auto: Mapped[bool] = mapped_column(Boolean, default=False)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # auto=True 且 verdict=None：沒人按、已端走（不代表合格）


class Annotation(Base):
    __tablename__ = "annotations"
    capture_id: Mapped[str] = mapped_column(ForeignKey("captures.id"), primary_key=True)
    reasons: Mapped[list[str]] = mapped_column(JSON, default=list)
    unknown: Mapped[bool] = mapped_column(Boolean, default=False)
    review: Mapped[str | None] = mapped_column(String(16))               # model_error / spot_check
    usage: Mapped[str] = mapped_column(String(8), default="train")      # train / test / accept / skip（不使用）
    updated_by: Mapped[str | None] = mapped_column(String(64))


class Model(Base):
    """模型版本紀錄"""
    __tablename__ = "models"
    version: Mapped[str] = mapped_column(String(64), primary_key=True)
    kind: Mapped[str] = mapped_column(String(32))                        # dish_classifier / release_judge
    trained_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    train_images: Mapped[int] = mapped_column(Integer, default=0)
    accuracy: Mapped[float | None] = mapped_column(Float)
    note: Mapped[str | None] = mapped_column(String(255))


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(32), primary_key=True)
    value: Mapped[str] = mapped_column(String(255))
