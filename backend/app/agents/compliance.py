from __future__ import annotations

from app.agents.base import Agent, AgentResult
from app.orchestrator.context import DocumentContext


class ComplianceAnalysisAgent(Agent):
    name = "compliance_analysis"

    async def run(self, ctx: DocumentContext) -> AgentResult:
        text = (ctx.extracted_text or "").lower()
        signals: list[dict] = []

        # Minimal baseline checks; production is policy-pack driven per tenant.
        if ctx.doc_type == "contract":
            if "limitation of liability" not in text:
                signals.append({"type": "missing_clause", "clause": "limitation_of_liability", "severity": "medium"})
            if "termination" not in text:
                signals.append({"type": "missing_clause", "clause": "termination", "severity": "low"})

        return AgentResult(status="success", output={"signals": signals, "risk_score": min(1.0, 0.2 * len(signals))})

