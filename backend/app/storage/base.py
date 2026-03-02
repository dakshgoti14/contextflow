from __future__ import annotations

from abc import ABC, abstractmethod

from fastapi import UploadFile


class Storage(ABC):
    @abstractmethod
    async def save_upload(self, *, tenant_id: str, document_id: str, upload: UploadFile) -> str: ...

    @abstractmethod
    async def open_bytes(self, *, storage_key: str) -> bytes: ...

    @abstractmethod
    async def delete_file(self, *, storage_key: str) -> None: ...

