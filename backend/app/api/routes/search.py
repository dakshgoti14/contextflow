from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_auth_context
from app.db.session import get_db
from app.rag.service import RAGService

router = APIRouter()


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    doc_type: str | None = None
    document_id: str | None = None
    limit: int = Field(default=8, ge=1, le=50)


class Citation(BaseModel):
    document_id: str
    page: int | None = None
    chunk_id: str | None = None
    snippet: str


class SearchResponse(BaseModel):
    answer: str
    citations: list[Citation]


@router.post("", response_model=SearchResponse)
async def semantic_search(
    body: SearchRequest,
    ctx: AuthContext = Depends(get_auth_context),
    db: AsyncSession = Depends(get_db),
) -> SearchResponse:
    _ = db
    rag = RAGService(tenant_id=str(ctx.tenant_id))
    hits = rag.retrieve(query=body.query, limit=body.limit, doc_type=body.doc_type, document_id=body.document_id)
    answer = rag.answer(query=body.query, hits=hits) if hits else "No results found for this tenant."

    return SearchResponse(
        answer=answer,
        citations=[
            Citation(
                document_id=h.document_id,
                page=h.page,
                chunk_id=h.chunk_id,
                snippet=h.text[:240],
            )
            for h in hits
        ],
    )

