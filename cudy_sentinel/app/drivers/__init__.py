"""Router drivers."""

from __future__ import annotations

from typing import Any

from .base import RouterDriver


def build_driver(cfg: dict[str, Any], demo: bool = False) -> RouterDriver:
    if demo:
        from .demo import DemoDriver
        return DemoDriver(cfg)
    kind = cfg.get("type", "cudy_stock")
    if kind == "openwrt_ssh":
        from .openwrt_ssh import OpenWrtSSHDriver
        return OpenWrtSSHDriver(cfg)
    from .cudy_stock import CudyStockDriver
    return CudyStockDriver(cfg)
