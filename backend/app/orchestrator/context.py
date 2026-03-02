from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass
class DocumentContext:
    tenant_id: str
    document_id: str
    run_id: str
    filename: str
    content_type: str
    storage_key: str

    doc_type: str | None = None
    sensitivity: str | None = None
    extracted_text: str | None = None

    meta: dict[str, Any] | None = None

