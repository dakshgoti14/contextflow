from __future__ import annotations

import re
from app.agents.base import Agent, AgentResult
from app.llm.provider import provider
from app.orchestrator.context import DocumentContext


def _extract_fields(text: str) -> dict[str, str]:
    """Extract key: value pairs from document text."""
    fields: dict[str, str] = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or len(line) > 200:
            continue
        if ":" in line:
            key, _, val = line.partition(":")
            key = key.strip(" -•*#")
            val = val.strip()
            if 2 < len(key) < 50 and val and not key.startswith("http"):
                fields[key] = val[:150]
    return fields


def _rule_based_summary(text: str, doc_type: str | None, filename: str) -> str:
    """Generate a structured summary from document content without an LLM."""
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    fields = _extract_fields(text)
    word_count = len(text.split())
    parts: list[str] = []

    doc_type_lower = (doc_type or "").lower()

    # Resume is checked FIRST — resumes commonly mention certifications/achievements
    # which would otherwise trigger the certificate branch incorrectly.
    if "resume" in doc_type_lower or "cv" in doc_type_lower or _looks_like_resume(text):
        parts.append("Document Type: Resume / CV")
        # Name — usually first non-empty line
        if lines:
            parts.append(f"Candidate: {lines[0][:80]}")
        # Contact
        for k, v in fields.items():
            if any(w in k.lower() for w in ["email", "phone", "linkedin", "contact", "mobile"]):
                parts.append(f"Contact: {v}")
                break
        # Skills
        skills_text = _find_section(text, ["skills", "technologies", "expertise", "tech stack"])
        if skills_text:
            parts.append(f"Key Skills: {skills_text[:120]}")
        # Experience
        exp_text = _find_section(text, ["experience", "employment", "work history", "positions"])
        if exp_text:
            parts.append(f"Experience: {exp_text[:120]}")
        # Education
        edu_text = _find_section(text, ["education", "academic", "qualification", "degree"])
        if edu_text:
            parts.append(f"Education: {edu_text[:100]}")
        # Projects
        proj_text = _find_section(text, ["projects", "project", "portfolio"])
        if proj_text:
            parts.append(f"Projects: {proj_text[:100]}")

    elif "certificate" in doc_type_lower or "cert" in doc_type_lower or _looks_like_certificate(text):
        parts.append("Document Type: Certificate")
        for k, v in fields.items():
            if any(w in k.lower() for w in ["awarded", "presented", "certif", "recipient", "name", "student", "employee"]):
                parts.append(f"Awarded To: {v}")
                break
        for k, v in fields.items():
            if any(w in k.lower() for w in ["issued", "by", "authority", "organization", "institute", "company", "from"]):
                parts.append(f"Issued By: {v}")
                break
        for k, v in fields.items():
            if any(w in k.lower() for w in ["for", "course", "program", "subject", "title", "achievement", "completion"]):
                parts.append(f"For: {v}")
                break
        for k, v in fields.items():
            if any(w in k.lower() for w in ["date", "issued", "valid", "expiry", "expire"]):
                parts.append(f"Date: {v}")
                break
        if lines and len(parts) < 3:
            parts.append(f"Title: {lines[0][:100]}")

    elif "invoice" in doc_type_lower or _looks_like_invoice(text):
        parts.append("Document Type: Invoice")
        for k, v in fields.items():
            if any(w in k.lower() for w in ["invoice", "inv #", "invoice #", "number", "no."]):
                parts.append(f"Invoice #: {v}")
                break
        for k, v in fields.items():
            if any(w in k.lower() for w in ["date", "issued"]):
                parts.append(f"Date: {v}")
                break
        for k, v in fields.items():
            if any(w in k.lower() for w in ["bill to", "client", "customer", "buyer"]):
                parts.append(f"Bill To: {v}")
                break
        for k, v in fields.items():
            if any(w in k.lower() for w in ["from", "vendor", "supplier", "seller"]):
                parts.append(f"From: {v}")
                break
        for k, v in fields.items():
            if any(w in k.lower() for w in ["total", "amount due", "grand total", "balance"]):
                parts.append(f"Total Amount: {v}")
                break
        for k, v in fields.items():
            if any(w in k.lower() for w in ["due date", "payment due"]):
                parts.append(f"Due Date: {v}")
                break

    elif "contract" in doc_type_lower or "agreement" in doc_type_lower:
        parts.append("Document Type: Contract / Agreement")
        for k, v in fields.items():
            if any(w in k.lower() for w in ["contract", "agreement", "id", "number"]):
                parts.append(f"Reference: {v}")
                break
        for k, v in fields.items():
            if any(w in k.lower() for w in ["party", "parties", "between", "client", "vendor"]):
                parts.append(f"Parties: {v}")
                break
        for k, v in fields.items():
            if any(w in k.lower() for w in ["value", "amount", "total", "fee"]):
                parts.append(f"Value: {v}")
                break
        for k, v in fields.items():
            if any(w in k.lower() for w in ["date", "effective", "start"]):
                parts.append(f"Date: {v}")
                break
        for k, v in fields.items():
            if any(w in k.lower() for w in ["duration", "term", "period", "expiry"]):
                parts.append(f"Duration: {v}")
                break

    else:
        # Generic document
        if doc_type:
            parts.append(f"Document Type: {doc_type.replace('_', ' ').title()}")
        if lines:
            parts.append(f"Title / Header: {lines[0][:100]}")
        # Top key-value pairs
        for k, v in list(fields.items())[:5]:
            parts.append(f"{k}: {v}")

    parts.append(f"Document Length: {word_count} words, {len(lines)} lines")
    if not parts:
        parts = [f"File: {filename}", f"Content: {text[:200]}"]

    return "\n".join(f"• {p}" for p in parts)


def _looks_like_certificate(text: str) -> bool:
    hits = sum(1 for w in ["certificate", "certify", "awarded", "completion", "hereby", "conferred"]
               if w in text.lower())
    return hits >= 3  # raised from 2 to avoid false positives on resumes with certifications


def _looks_like_resume(text: str) -> bool:
    hits = sum(1 for w in ["experience", "education", "skills", "objective", "summary", "projects",
                            "employment", "references", "linkedin"]
               if w in text.lower())
    return hits >= 3


def _looks_like_invoice(text: str) -> bool:
    hits = sum(1 for w in ["invoice", "bill to", "total", "amount due", "payment", "tax"]
               if w in text.lower())
    return hits >= 2


def _find_section(text: str, keywords: list[str]) -> str:
    """Find the line(s) following a section heading."""
    lines = text.splitlines()
    for i, line in enumerate(lines):
        line_lower = line.lower().strip()
        if any(kw in line_lower for kw in keywords):
            # Collect up to 3 non-empty lines after the heading
            content_lines = []
            for j in range(i + 1, min(i + 5, len(lines))):
                l = lines[j].strip()
                if l and not any(kw in l.lower() for kw in ["experience", "education", "skills", "projects", "employment"]):
                    content_lines.append(l)
                if len(content_lines) >= 2:
                    break
            if content_lines:
                return " | ".join(content_lines)
    return ""


class SummarizationAgent(Agent):
    name = "summarization"

    async def run(self, ctx: DocumentContext) -> AgentResult:
        text = (ctx.extracted_text or "").strip()
        if not text:
            return AgentResult(status="success", output={"summary": "No text content available for summarization."})

        if provider.is_mock:
            # Generate structured summary from actual document content without LLM
            summary = _rule_based_summary(text=text, doc_type=ctx.doc_type, filename=ctx.filename)
        else:
            system = (
                "You are an enterprise document analyst. Produce a concise, structured summary. "
                "Include: document type, key parties/entities, dates, amounts, and purpose. "
                "Format as bullet points. Be specific — use actual values from the document."
            )
            user = (
                f"Document type: {ctx.doc_type or 'unknown'}\n"
                f"Filename: {ctx.filename}\n\n"
                f"Content:\n{text[:8000]}\n\n"
                "Provide a structured summary with 6-8 bullet points covering the key facts."
            )
            completion = provider.chat(system=system, user=user)
            # If LLM fell back to mock, use rule-based instead
            if completion.text.startswith("[mock:"):
                summary = _rule_based_summary(text=text, doc_type=ctx.doc_type, filename=ctx.filename)
            else:
                summary = completion.text

        return AgentResult(status="success", output={"summary": summary})
