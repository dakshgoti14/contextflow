from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import faiss
import numpy as np

from app.core.settings import settings


@dataclass(frozen=True)
class VectorHit:
    score: float
    chunk_id: str
    document_id: str
    page: int | None
    text: str
    metadata: dict[str, Any]


class FaissVectorStore:
    """
    Local FAISS index per tenant.

    We store:
    - FAISS vectors in `index.faiss`
    - sidecar metadata in `meta.jsonl` (each entry includes the embedding vector
      so we can rebuild the index after document removal)

    Production would use a real metadata store + compaction; this is a solid local baseline.
    """

    def __init__(self, *, tenant_id: str, dim: int) -> None:
        self.tenant_id = tenant_id
        self.dim = dim
        self.root = Path(settings.vector_store_root).resolve() / tenant_id
        self.root.mkdir(parents=True, exist_ok=True)
        self.index_path = self.root / "index.faiss"
        self.meta_path = self.root / "meta.jsonl"

        self._index = self._load_or_create()
        self._meta = self._load_meta()

    def _load_or_create(self) -> faiss.Index:
        if self.index_path.exists():
            index = faiss.read_index(str(self.index_path))
            if index.d != self.dim:
                # Stale index built with a different embedding model — reset it.
                import structlog
                structlog.get_logger(__name__).warning(
                    "vectorstore_dim_mismatch_reset",
                    tenant_id=self.tenant_id,
                    stored_dim=index.d,
                    expected_dim=self.dim,
                )
                self.meta_path.unlink(missing_ok=True)
                index = faiss.IndexFlatIP(self.dim)
                faiss.write_index(index, str(self.index_path))
            return index
        index = faiss.IndexFlatIP(self.dim)
        faiss.write_index(index, str(self.index_path))
        return index

    def _load_meta(self) -> list[dict[str, Any]]:
        if not self.meta_path.exists():
            return []
        lines = self.meta_path.read_text(encoding="utf-8").splitlines()
        out: list[dict[str, Any]] = []
        for ln in lines:
            if ln.strip():
                out.append(json.loads(ln))
        return out

    def _persist(self) -> None:
        faiss.write_index(self._index, str(self.index_path))

    def _rewrite_meta(self) -> None:
        """Rewrite meta.jsonl from in-memory list (used after deletions)."""
        with self.meta_path.open("w", encoding="utf-8") as f:
            for md in self._meta:
                f.write(json.dumps(md, ensure_ascii=False) + "\n")

    def _rebuild_index(self) -> None:
        """Rebuild the FAISS index from stored embeddings in _meta."""
        self._index = faiss.IndexFlatIP(self.dim)
        if not self._meta:
            self._persist()
            return
        vectors: list[list[float]] = []
        for md in self._meta:
            emb = md.get("_embedding")
            if emb:
                vectors.append(emb)
            else:
                # Fallback: zero vector for entries without stored embedding
                vectors.append([0.0] * self.dim)
        x = np.asarray(vectors, dtype=np.float32)
        # Re-normalize
        norms = np.linalg.norm(x, axis=1, keepdims=True) + 1e-9
        x = x / norms
        self._index.add(x)
        self._persist()

    def remove_document(self, *, document_id: str) -> int:
        """
        Remove all chunks for a document from the index.
        Returns the number of chunks removed.
        """
        before = len(self._meta)
        self._meta = [md for md in self._meta if str(md.get("document_id")) != document_id]
        removed = before - len(self._meta)
        if removed > 0:
            self._rebuild_index()
            self._rewrite_meta()
        return removed

    def add(self, *, embeddings: list[list[float]], metadatas: list[dict[str, Any]]) -> None:
        if not embeddings:
            return
        x = np.asarray(embeddings, dtype=np.float32)
        # Normalize for cosine similarity via inner product
        norms = np.linalg.norm(x, axis=1, keepdims=True) + 1e-9
        x = x / norms

        start = len(self._meta)
        self._index.add(x)

        with self.meta_path.open("a", encoding="utf-8") as f:
            for md, emb in zip(metadatas, embeddings):
                # Store the original (pre-normalized) embedding so we can rebuild after deletions
                entry = {**md, "_embedding": emb}
                self._meta.append(entry)
                f.write(json.dumps(entry, ensure_ascii=False) + "\n")

        self._persist()
        assert len(self._meta) == start + len(metadatas)

    def search(self, *, embedding: list[float], limit: int = 8) -> list[VectorHit]:
        if self._index.ntotal == 0:
            return []
        q = np.asarray([embedding], dtype=np.float32)
        q = q / (np.linalg.norm(q, axis=1, keepdims=True) + 1e-9)
        scores, ids = self._index.search(q, k=min(limit, int(self._index.ntotal)))
        hits: list[VectorHit] = []
        for score, idx in zip(scores[0].tolist(), ids[0].tolist(), strict=False):
            if idx < 0 or idx >= len(self._meta):
                continue
            md = self._meta[idx]
            hits.append(
                VectorHit(
                    score=float(score),
                    chunk_id=str(md.get("chunk_id")),
                    document_id=str(md.get("document_id")),
                    page=md.get("page"),
                    text=str(md.get("text") or ""),
                    metadata={k: v for k, v in md.items() if k != "_embedding"},
                )
            )
        return hits
