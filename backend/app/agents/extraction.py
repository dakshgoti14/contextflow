from __future__ import annotations

import io
import json
import zipfile
from typing import Any
from xml.etree import ElementTree as ET

from app.agents.base import Agent, AgentResult
from app.llm.provider import provider
from app.orchestrator.context import DocumentContext
from app.storage.factory import get_storage


def _extract_text_from_bytes(data: bytes, content_type: str, filename: str) -> str:
    """
    Extract plain text from file bytes based on content type.
    Supports: PDF, plain text, JSON, CSV, XML, HTML, and other text formats.
    """
    ct = content_type.lower()
    fn = filename.lower()

    # PDF
    if ct == "application/pdf" or fn.endswith(".pdf"):
        return _extract_pdf_text(data)

    # DOCX
    if ct in ("application/vnd.openxmlformats-officedocument.wordprocessingml.document",
              "application/msword") or fn.endswith(".docx"):
        return _extract_docx_text(data)

    # JSON
    if ct == "application/json" or fn.endswith(".json"):
        try:
            obj = json.loads(data.decode("utf-8", errors="replace"))
            return json.dumps(obj, indent=2)
        except Exception:  # noqa: BLE001
            pass

    # Any text/* type or common text extensions
    text_types = {"text/plain", "text/csv", "text/html", "text/xml", "application/xml",
                  "application/xhtml+xml", "text/markdown"}
    text_exts = {".txt", ".md", ".csv", ".xml", ".html", ".htm", ".rst", ".log"}
    if ct in text_types or any(fn.endswith(e) for e in text_exts):
        return data.decode("utf-8", errors="replace").strip()

    # Generic fallback: try UTF-8 decode; reject if it looks binary.
    # Null bytes are the strongest indicator of binary/compressed content.
    if b"\x00" in data[:512]:
        return ""
    binary_magic = [b"PK\x03\x04", b"\x1f\x8b", b"\x89PNG", b"GIF8", b"RIFF"]
    if any(data[:4].startswith(m[:4]) for m in binary_magic):
        return ""
    try:
        decoded = data.decode("utf-8", errors="replace").strip()
        non_printable = sum(1 for c in decoded[:500] if not c.isprintable() and c not in "\n\r\t ")
        if len(decoded) > 0 and non_printable / min(len(decoded), 500) < 0.10:
            return decoded
    except Exception:  # noqa: BLE001
        pass

    return ""


def _extract_docx_text(data: bytes) -> str:
    """Extract plain text from a DOCX file using stdlib zipfile + ElementTree."""
    try:
        W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            with z.open("word/document.xml") as f:
                root = ET.parse(f).getroot()
        paragraphs: list[str] = []
        for para in root.iter(f"{{{W}}}p"):
            parts = [t.text for t in para.iter(f"{{{W}}}t") if t.text]
            line = "".join(parts).strip()
            if line:
                paragraphs.append(line)
        return "\n".join(paragraphs)
    except Exception:  # noqa: BLE001
        return ""


def _extract_pdf_text(data: bytes) -> str:
    """Extract all text from a PDF using pypdf."""
    try:
        from pypdf import PdfReader  # noqa: PLC0415
        reader = PdfReader(io.BytesIO(data))
        pages: list[str] = []
        for page in reader.pages:
            text = page.extract_text() or ""
            if text.strip():
                pages.append(text.strip())
        return "\n\n".join(pages)
    except Exception:  # noqa: BLE001
        return ""


class VisionExtractionAgent(Agent):
    name = "vision_extraction"

    async def run(self, ctx: DocumentContext) -> AgentResult:
        storage = get_storage()
        data = await storage.open_bytes(storage_key=ctx.storage_key)

        is_image = ctx.content_type.startswith("image/")
        system = "You extract structured fields from enterprise documents. Output JSON."
        user = (
            "Extract key fields as JSON with per-field confidence. "
            "Return: fields: [{name,value,confidence,provenance}]."
        )

        if is_image:
            completion = provider.vision(system=system, user=user, image_bytes=data, image_mime=ctx.content_type)
            file_text = ""
        else:
            file_text = _extract_text_from_bytes(data, ctx.content_type, ctx.filename)
            content_snippet = f"\n\nContent:\n{file_text[:4000]}" if file_text else ""
            completion = provider.chat(system=system, user=f"{user}\n\nDocument: {ctx.filename}{content_snippet}")

        fields: list[dict[str, Any]] = []
        try:
            parsed = json.loads(completion.text)
            fields = list(parsed.get("fields") or [])
        except Exception:  # noqa: BLE001
            fields = []

        # Use actual file text for RAG; fall back to LLM output only if no text was extracted.
        ctx.extracted_text = file_text if file_text else completion.text

        return AgentResult(status="success", output={"fields": fields, "raw": completion.text[:2000]})
