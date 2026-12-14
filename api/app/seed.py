"""第一次啟動時放入門市、拍照站、菜品。之後在後台管理，不會被覆蓋。"""
from sqlalchemy.orm import Session

from .models import Device, Dish, Setting, Store

STORES = [("fxb", "復興北外婆家"), ("yc", "裕誠店")]
DEVICES = [("PI-01", "fxb", "2026-12-22"), ("PI-02", "yc", "2026-12-22")]
DISHES = [
    ("gongbao", "宮保雞丁", "白盤紅花邊", 600, ["太油", "焦", "份量不足", "盤緣髒", "缺料"], "img/gb1.jpg"),
    ("clam", "三杯花蛤", "白盤紅花邊", 700, ["湯汁太多", "份量不足", "九層塔不足", "盤緣髒"], "img/hg1.jpg"),
    ("trio", "三杯三兄弟", "黑砂鍋", 640, ["太油", "焦", "份量不足", "九層塔不足"], "img/sb1.jpg"),
]


def seed(db: Session) -> None:
    if db.query(Store).count():
        return
    db.add_all(Store(id=i, name=n) for i, n in STORES)
    db.add_all(Device(id=i, store_id=s, active_since=d) for i, s, d in DEVICES)
    db.add_all(
        Dish(id=i, name=n, plate=p, avg_weight_g=w, reasons=r, active=True, sample_image=img)
        for i, n, p, w, r, img in DISHES
    )
    db.add(Setting(key="pass_mode", value="collect"))
    db.commit()
