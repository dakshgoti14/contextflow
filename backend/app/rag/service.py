from __future__ import annotations

import re
from typing import Any

from app.llm.provider import provider
from app.rag.chunking import simple_chunk
from app.rag.vectorstore import FaissVectorStore, VectorHit


class RAGService:
    def __init__(self, *, tenant_id: str) -> None:
        self.tenant_id = tenant_id
        self.dim = provider.embedding_dim
        self.store = FaissVectorStore(tenant_id=tenant_id, dim=self.dim)

    @staticmethod
    def _is_readable(text: str) -> bool:
        """Return False if text looks like binary/garbled content."""
        if not text or len(text) < 10:
            return False
        sample = text[:200]
        non_printable = sum(1 for c in sample if not c.isprintable() and c not in "\n\r\t")
        return non_printable / len(sample) < 0.15

    def index_text(
        self,
        *,
        document_id: str,
        doc_type: str | None,
        text: str,
        extra_meta: dict[str, Any] | None = None,
    ) -> int:
        if not self._is_readable(text):
            return 0
        # Remove any previously indexed chunks for this document so re-processing
        # is idempotent and won't accumulate duplicate/stale chunks.
        self.store.remove_document(document_id=document_id)
        chunks = simple_chunk(text, max_chars=4000, overlap=200)
        embeddings: list[list[float]] = []
        metadatas: list[dict[str, Any]] = []
        for ch in chunks:
            emb = provider.embed(text=ch.text)
            embeddings.append(emb)
            metadatas.append(
                {
                    "tenant_id": self.tenant_id,
                    "document_id": document_id,
                    "doc_type": doc_type,
                    "chunk_id": ch.chunk_id,
                    "page": ch.page,
                    "text": ch.text,
                    **(extra_meta or {}),
                }
            )
        self.store.add(embeddings=embeddings, metadatas=metadatas)
        return len(chunks)

    def retrieve(self, *, query: str, limit: int = 8, doc_type: str | None = None, document_id: str | None = None) -> list[VectorHit]:
        if provider.is_mock:
            # In mock mode, embeddings are random — use keyword scoring for meaningful results.
            return self._keyword_retrieve(query=query, limit=limit, doc_type=doc_type, document_id=document_id)
        q_emb = provider.embed(text=query)
        hits = self.store.search(embedding=q_emb, limit=limit * 3)
        if doc_type:
            hits = [h for h in hits if h.metadata.get("doc_type") == doc_type]
        if document_id:
            hits = [h for h in hits if h.document_id == document_id]
        return hits[:limit]

    def _keyword_retrieve(self, *, query: str, limit: int, doc_type: str | None, document_id: str | None = None) -> list[VectorHit]:
        """Simple keyword overlap scoring used when no real embeddings are available."""
        all_hits = self.store.search(embedding=provider.embed(text=query), limit=self.store._index.ntotal or 1)
        if doc_type:
            all_hits = [h for h in all_hits if h.metadata.get("doc_type") == doc_type]
        if document_id:
            all_hits = [h for h in all_hits if h.document_id == document_id]
        terms = [t.lower().strip(".,!?") for t in query.split() if len(t) > 2]
        if not terms:
            return all_hits[:limit]

        def score(hit: VectorHit) -> int:
            text_lower = hit.text.lower()
            return sum(1 for t in terms if t in text_lower)

        ranked = sorted(all_hits, key=score, reverse=True)
        # Return best keyword matches first; pad with remaining if needed.
        top = [h for h in ranked if score(h) > 0]
        rest = [h for h in ranked if score(h) == 0]
        return (top + rest)[:limit]

    def _extract_answer_from_chunks(self, *, query: str, hits: list[VectorHit]) -> str:
        """
        Query-aware answer extraction from retrieved chunks — no LLM required.
        Splits each chunk into sentences, scores them by query keyword overlap,
        and returns the most relevant sentences as a direct answer.
        """
        query_terms = {t.lower().strip(".,!?'\"()") for t in query.split() if len(t) > 2}

        # Collect (score, sentence, chunk_index) across all chunks
        scored_sentences: list[tuple[int, str, int]] = []
        for chunk_idx, hit in enumerate(hits[:6]):
            text = hit.text.replace("\n", " ")
            # Split into sentences on punctuation boundaries
            sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if len(s.strip()) > 15]
            if not sentences:
                sentences = [text.strip()]
            for sentence in sentences:
                s_score = sum(1 for t in query_terms if t in sentence.lower())
                scored_sentences.append((s_score, sentence, chunk_idx))

        # Sort by score descending, deduplicate
        scored_sentences.sort(key=lambda x: x[0], reverse=True)
        seen: set[str] = set()
        answer_lines: list[str] = []
        for score, sentence, _ in scored_sentences:
            if score == 0:
                break
            key = sentence[:80]  # use prefix as dedup key
            if key not in seen:
                seen.add(key)
                answer_lines.append(sentence)
            if len(answer_lines) >= 8:
                break

        if answer_lines:
            return "\n\n".join(answer_lines)

        # No keyword matches — return the top chunk verbatim
        if hits:
            return hits[0].text[:800]
        return "No relevant information found for this query."

    def answer(self, *, query: str, hits: list[VectorHit]) -> str:
        # Include up to 3000 chars per chunk so large sections aren't truncated
        context = "\n\n---\n\n".join(
            [f"[{i+1}]\n{h.text[:3000]}" for i, h in enumerate(hits)]
        )

        if provider.is_mock:
            return self._extract_answer_from_chunks(query=query, hits=hits)

        system = (
            "You are a precise document assistant. "
            "Answer the user's question using ONLY the provided context sections. "
            "Give a complete, well-structured answer. "
            "If the question is about experience, education, or skills, list all relevant entries you find. "
            "Cite sources as [1], [2], etc. "
            "If the answer is not in the context, say so."
        )
        user = f"Question: {query}\n\nContext sections:\n{context}\n\nProvide a thorough answer:"
        completion = provider.chat(system=system, user=user)

        # If the LLM call failed and returned a mock placeholder, fall back to extraction
        if completion.text.startswith("[mock:"):
            return self._extract_answer_from_chunks(query=query, hits=hits)

        return completion.text
