from __future__ import annotations

import re

from app.agents.base import Agent, AgentResult
from app.orchestrator.context import DocumentContext


class PIIDetectionMaskingAgent(Agent):
    name = "pii_detection_masking"

    async def run(self, ctx: DocumentContext) -> AgentResult:
        text = ctx.extracted_text or ""

        # Lightweight baseline PII detection; production would use a dedicated model + rules by region.
        ssn = re.findall(r"\b\d{3}-\d{2}-\d{4}\b", text)
        emails = re.findall(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b", text)

        masked = text
        for v in ssn:
            masked = masked.replace(v, "***-**-****")
        for v in emails:
            masked = masked.replace(v, "[REDACTED_EMAIL]")

        ctx.extracted_text = masked
        pii_found = {"ssn": ssn[:20], "emails": emails[:20]}
        return AgentResult(status="success", output={"pii_found": pii_found, "masked": True})

