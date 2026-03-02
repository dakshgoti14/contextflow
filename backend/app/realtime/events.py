from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from datetime import datetime
from typing import Any


@dataclass(frozen=True)
class ProgressEvent:
    tenant_id: str
    document_id: str
    run_id: str
    step: str
    status: str
    message: str | None
    progress: float | None
    timestamp: str
    meta: dict[str, Any]

    @staticmethod
    def now_iso() -> str:
        return datetime.utcnow().isoformat() + "Z"

    def to_json(self) -> str:
        return json.dumps(asdict(self), ensure_ascii=False)

