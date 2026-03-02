from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Chunk:
    chunk_id: str
    text: str
    page: int | None = None


def simple_chunk(text: str, *, max_chars: int = 4000, overlap: int = 200) -> list[Chunk]:
    """
    Paragraph-aware chunker that keeps semantically related content together.

    Strategy:
    1. Split on paragraph boundaries (blank lines or section headers).
    2. Merge consecutive paragraphs into chunks up to max_chars.
    3. If a single paragraph exceeds max_chars, split at sentence boundaries
       with overlap carried forward.
    """
    text = (text or "").strip()
    if not text:
        return []

    # Split into paragraphs on blank lines or before ALL-CAPS section headers
    # (common in resumes: EXPERIENCE, EDUCATION, SKILLS, etc.)
    paragraphs = _split_paragraphs(text)

    chunks: list[Chunk] = []
    current_parts: list[str] = []
    current_len = 0
    k = 0

    for para in paragraphs:
        para = para.strip()
        if not para:
            continue

        if len(para) > max_chars:
            # Flush current buffer first
            if current_parts:
                chunk_text = "\n\n".join(current_parts).strip()
                if chunk_text:
                    chunks.append(Chunk(chunk_id=f"c{k}", text=chunk_text))
                    k += 1
                current_parts = []
                current_len = 0
            # Split the large paragraph at sentence boundaries
            sub_chunks = _split_long_para(para, max_chars=max_chars, overlap=overlap)
            for sc in sub_chunks:
                chunks.append(Chunk(chunk_id=f"c{k}", text=sc))
                k += 1
        elif current_len + len(para) + 2 > max_chars:
            # Flush and start new chunk, carrying overlap text
            chunk_text = "\n\n".join(current_parts).strip()
            if chunk_text:
                chunks.append(Chunk(chunk_id=f"c{k}", text=chunk_text))
                k += 1
            # Carry last paragraph as overlap context
            overlap_para = current_parts[-1] if current_parts else ""
            current_parts = ([overlap_para] if overlap_para else []) + [para]
            current_len = len(overlap_para) + len(para) + 2
        else:
            current_parts.append(para)
            current_len += len(para) + 2

    # Flush remaining
    if current_parts:
        chunk_text = "\n\n".join(current_parts).strip()
        if chunk_text:
            chunks.append(Chunk(chunk_id=f"c{k}", text=chunk_text))

    return chunks


def _split_paragraphs(text: str) -> list[str]:
    """Split text on blank lines, preserving section headers as their own paragraph."""
    # Normalize line endings
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    # Split on 2+ newlines (blank lines between paragraphs)
    raw = re.split(r"\n{2,}", text)
    result: list[str] = []
    for block in raw:
        block = block.strip()
        if not block:
            continue
        # Check if the block starts with a section header (ALL CAPS line or common resume headers)
        lines = block.split("\n")
        header_re = re.compile(r"^[A-Z][A-Z\s\-&/]{3,}$")
        split_points: list[int] = [0]
        for i, line in enumerate(lines[1:], 1):
            if header_re.match(line.strip()):
                split_points.append(i)
        split_points.append(len(lines))
        for a, b in zip(split_points, split_points[1:]):
            segment = "\n".join(lines[a:b]).strip()
            if segment:
                result.append(segment)
    return result


def _split_long_para(text: str, *, max_chars: int, overlap: int) -> list[str]:
    """Split a long block at sentence boundaries with overlap."""
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]
    if not sentences:
        # No sentence boundaries found — hard split with overlap
        chunks: list[str] = []
        i = 0
        n = len(text)
        while i < n:
            j = min(n, i + max_chars)
            chunk = text[i:j].strip()
            if chunk:
                chunks.append(chunk)
            i = max(i + 1, j - overlap)
        return chunks

    chunks = []
    current: list[str] = []
    current_len = 0
    for sent in sentences:
        if current_len + len(sent) + 1 > max_chars and current:
            chunks.append(" ".join(current))
            # Carry last sentence as overlap
            last = current[-1]
            current = [last, sent]
            current_len = len(last) + len(sent) + 1
        else:
            current.append(sent)
            current_len += len(sent) + 1
    if current:
        chunks.append(" ".join(current))
    return chunks
