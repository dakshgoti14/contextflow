from __future__ import annotations

import re
from typing import Any

from app.agents.base import Agent, AgentResult
from app.orchestrator.context import DocumentContext


class ValidationAgent(Agent):
    name = "validation"

    async def run(self, ctx: DocumentContext) -> AgentResult:
        fields: list[dict[str, Any]] = (ctx.meta or {}).get("fields") or []

        flagged: list[dict[str, Any]] = []
        for f in fields:
            conf = float(f.get("confidence") or 0.0)
            name = str(f.get("name") or "")
            value = f.get("value")

            if conf < 0.65:
                flagged.append({"name": name, "reason": "low_confidence", "confidence": conf})

            if name.lower().endswith("email") and isinstance(value, str):
                if not re.search(r"[^@]+@[^@]+\.[^@]+", value):
                    flagged.append({"name": name, "reason": "invalid_email_format", "confidence": conf})

        needs_review = len(flagged) > 0
        return AgentResult(status="success", output={"flagged": flagged, "needs_review": needs_review})

