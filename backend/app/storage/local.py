from __future__ import annotations

import os
from pathlib import Path

from fastapi import UploadFile

from app.core.settings import settings
from app.storage.base import Storage


class LocalStorage(Storage):
    def __init__(self) -> None:
        self.root = Path(settings.storage_local_root).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    async def save_upload(self, *, tenant_id: str, document_id: str, upload: UploadFile) -> str:
        tenant_dir = self.root / tenant_id
        tenant_dir.mkdir(parents=True, exist_ok=True)

        safe_name = os.path.basename(upload.filename or "document.bin")
        key = f"{tenant_id}/{document_id}/{safe_name}"
        path = self.root / key
        path.parent.mkdir(parents=True, exist_ok=True)

        with path.open("wb") as f:
            while True:
                chunk = await upload.read(1024 * 1024)
                if not chunk:
                    break
                f.write(chunk)

        return key

    async def open_bytes(self, *, storage_key: str) -> bytes:
        path = self.root / storage_key
        return path.read_bytes()

    async def delete_file(self, *, storage_key: str) -> None:
        path = self.root / storage_key
        if path.exists():
            path.unlink()
        # Remove the parent directory if empty (the {document_id}/ folder)
        parent = path.parent
        if parent.exists() and not any(parent.iterdir()):
            parent.rmdir()

