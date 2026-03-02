from __future__ import annotations

from app.core.settings import settings
from app.storage.base import Storage
from app.storage.local import LocalStorage


def get_storage() -> Storage:
    if settings.storage_driver == "local":
        return LocalStorage()
    raise ValueError(f"Unsupported storage_driver: {settings.storage_driver}")

