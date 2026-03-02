from __future__ import annotations

from app.agents.base import Agent, AgentResult
from app.llm.provider import provider
from app.orchestrator.context import DocumentContext


def _classify_from_filename(filename: str) -> str | None:
    lower = filename.lower()
    if any(k in lower for k in ("resume", " cv ", "_cv_", "-cv-", "curriculum")):
        return "resume"
    if lower.endswith("cv.pdf") or lower.endswith("cv.docx"):
        return "resume"
    if any(k in lower for k in ("invoice", "inv_", "inv-")):
        return "invoice"
    if any(k in lower for k in ("contract", "agreement", "msa", "nda", "sow")):
        return "contract"
    if any(k in lower for k in ("certificate", "cert_", "cert-", "diploma")):
        return "certificate"
    if "statement" in lower:
        return "statement"
    if any(k in lower for k in ("report", "analysis", "summary")):
        return "report"
    return None


def _classify_from_content(text: str) -> str | None:
    """Score-based content classification — higher threshold prevents false positives."""
    lower = text.lower()
    scores: dict[str, int] = {
        "resume": sum(1 for w in [
            "experience", "education", "skills", "objective", "projects",
            "employment", "references", "linkedin", "github", "internship",
            "work history", "qualifications", "achievements",
        ] if w in lower),
        "certificate": sum(1 for w in [
            "this is to certify", "hereby certify", "certificate of",
            "awarded to", "in recognition", "successfully completed",
            "has completed", "is hereby", "conferred upon",
        ] if w in lower),
        "invoice": sum(1 for w in [
            "invoice", "bill to", "amount due", "payment due", "subtotal",
            "tax", "total amount",
        ] if w in lower),
        "contract": sum(1 for w in [
            "agreement", "whereas", "hereby agree", "terms and conditions",
            "governing law", "indemnify", "liability", "termination",
        ] if w in lower),
    }
    # Require minimum confidence per type to avoid noise
    minimums = {"resume": 4, "certificate": 2, "invoice": 3, "contract": 3}
    qualified = {t: s for t, s in scores.items() if s >= minimums.get(t, 2)}
    if not qualified:
        return None
    return max(qualified, key=lambda t: qualified[t])


class DocumentClassificationAgent(Agent):
    name = "document_classification"

    async def run(self, ctx: DocumentContext) -> AgentResult:
        system = "You are a document classification engine. Return a concise JSON-like result."
        user = f"Classify the document '{ctx.filename}' (content_type={ctx.content_type}). Return doc_type and sensitivity."
        completion = provider.chat(system=system, user=user)

        # 1. Filename-based (most reliable)
        doc_type = _classify_from_filename(ctx.filename or "")

        # 2. Content-based fallback (extracted_text may be None here — populated by extraction agent)
        if doc_type is None and ctx.extracted_text:
            doc_type = _classify_from_content(ctx.extracted_text)

        # 3. Default
        if doc_type is None:
            doc_type = "unknown"

        lower = (ctx.filename or "").lower()
        sensitivity = "standard"
        if any(k in lower for k in ("ssn", "passport", "kyc", "tax", "salary", "medical")):
            sensitivity = "pii"

        ctx.doc_type = doc_type
        ctx.sensitivity = sensitivity

        return AgentResult(
            status="success",
            output={"doc_type": doc_type, "sensitivity": sensitivity, "notes": completion.text[:500]},
        )
