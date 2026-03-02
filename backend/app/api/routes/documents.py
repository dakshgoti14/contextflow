from __future__ import annotations

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_auth_context
from app.db.models import AgentRun, Document, DocumentStatus, ExtractedField, ProcessingRun
from app.db.session import get_db
from app.queue.tasks import enqueue_document_processing
from app.rag.service import RAGService
from app.storage.factory import get_storage
from app.utils.ids import new_uuid

router = APIRouter()


class DocumentOut(BaseModel):
    id: uuid.UUID
    filename: str
    content_type: str
    status: str
    created_at: datetime
    doc_type: str | None = None
    sensitivity: str | None = None


class UploadResponse(BaseModel):
    document: DocumentOut
    run_id: uuid.UUID


class FieldOut(BaseModel):
    id: uuid.UUID
    name: str
    value: str | None
    confidence: float
    status: str
    provenance: dict


class AgentRunOut(BaseModel):
    agent_name: str
    status: str
    latency_ms: int | None
    cost_usd: float | None
    error: str | None
    created_at: str


class ProcessingRunSummary(BaseModel):
    id: uuid.UUID
    status: str
    pipeline_version: str
    started_at: str | None
    finished_at: str | None
    agent_runs: list[AgentRunOut]


class DocumentDetailOut(BaseModel):
    id: uuid.UUID
    filename: str
    content_type: str
    status: str
    doc_type: str | None
    sensitivity: str | None
    created_at: datetime
    updated_at: datetime
    fields: list[FieldOut]
    latest_run: ProcessingRunSummary | None
    summary: str | None


@router.post("/upload", response_model=UploadResponse)
async def upload_document(
    file: UploadFile = File(...),
    ctx: AuthContext = Depends(get_auth_context),
    db: AsyncSession = Depends(get_db),
) -> UploadResponse:
    if not file.filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing filename")

    storage = get_storage()
    doc_id = new_uuid()
    storage_key = await storage.save_upload(tenant_id=str(ctx.tenant_id), document_id=str(doc_id), upload=file)

    doc = Document(
        id=doc_id,
        tenant_id=ctx.tenant_id,
        uploaded_by_user_id=ctx.user_id,
        filename=file.filename,
        content_type=file.content_type or "application/octet-stream",
        storage_key=storage_key,
        status=DocumentStatus.queued,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    run = ProcessingRun(
        id=new_uuid(),
        document_id=doc.id,
        status=DocumentStatus.queued,
        pipeline_version="v1",
        created_at=datetime.utcnow(),
    )
    db.add(doc)
    db.add(run)
    await db.commit()

    enqueue_document_processing(document_id=str(doc.id), run_id=str(run.id), tenant_id=str(ctx.tenant_id))

    return UploadResponse(
        document=DocumentOut(
            id=doc.id,
            filename=doc.filename,
            content_type=doc.content_type,
            status=doc.status.value,
            created_at=doc.created_at,
            doc_type=doc.doc_type,
            sensitivity=doc.sensitivity,
        ),
        run_id=run.id,
    )


@router.get("", response_model=list[DocumentOut])
async def list_documents(
    ctx: AuthContext = Depends(get_auth_context),
    db: AsyncSession = Depends(get_db),
) -> list[DocumentOut]:
    docs = (
        await db.execute(
            select(Document)
            .where(Document.tenant_id == ctx.tenant_id)
            .order_by(Document.created_at.desc())
            .limit(100)
        )
    ).scalars().all()
    return [
        DocumentOut(
            id=d.id,
            filename=d.filename,
            content_type=d.content_type,
            status=d.status.value,
            created_at=d.created_at,
            doc_type=d.doc_type,
            sensitivity=d.sensitivity,
        )
        for d in docs
    ]


@router.get("/{document_id}", response_model=DocumentDetailOut)
async def get_document(
    document_id: uuid.UUID,
    ctx: AuthContext = Depends(get_auth_context),
    db: AsyncSession = Depends(get_db),
) -> DocumentDetailOut:
    doc = (
        await db.execute(
            select(Document).where(Document.id == document_id, Document.tenant_id == ctx.tenant_id)
        )
    ).scalar_one_or_none()
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    fields = (
        await db.execute(
            select(ExtractedField)
            .where(ExtractedField.document_id == doc.id)
            .order_by(ExtractedField.name)
        )
    ).scalars().all()

    # Latest run
    latest_run_row = (
        await db.execute(
            select(ProcessingRun)
            .where(ProcessingRun.document_id == doc.id)
            .order_by(ProcessingRun.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()

    latest_run: ProcessingRunSummary | None = None
    summary: str | None = None

    if latest_run_row:
        agent_runs = (
            await db.execute(
                select(AgentRun)
                .where(AgentRun.run_id == latest_run_row.id)
                .order_by(AgentRun.created_at.asc())
            )
        ).scalars().all()

        # Extract summary from summarization agent output
        for ar in agent_runs:
            if ar.agent_name == "summarization" and ar.output_metadata:
                summary = ar.output_metadata.get("summary")
                break

        latest_run = ProcessingRunSummary(
            id=latest_run_row.id,
            status=latest_run_row.status.value,
            pipeline_version=latest_run_row.pipeline_version,
            started_at=latest_run_row.started_at.isoformat() + "Z" if latest_run_row.started_at else None,
            finished_at=latest_run_row.finished_at.isoformat() + "Z" if latest_run_row.finished_at else None,
            agent_runs=[
                AgentRunOut(
                    agent_name=ar.agent_name,
                    status=ar.status.value,
                    latency_ms=ar.latency_ms,
                    cost_usd=ar.cost_usd,
                    error=ar.error,
                    created_at=ar.created_at.isoformat() + "Z",
                )
                for ar in agent_runs
            ],
        )

    return DocumentDetailOut(
        id=doc.id,
        filename=doc.filename,
        content_type=doc.content_type,
        status=doc.status.value,
        doc_type=doc.doc_type,
        sensitivity=doc.sensitivity,
        created_at=doc.created_at,
        updated_at=doc.updated_at,
        fields=[
            FieldOut(
                id=f.id,
                name=f.name,
                value=f.value,
                confidence=float(f.confidence),
                status=f.status,
                provenance=f.provenance or {},
            )
            for f in fields
        ],
        latest_run=latest_run,
        summary=summary,
    )


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    document_id: uuid.UUID,
    ctx: AuthContext = Depends(get_auth_context),
    db: AsyncSession = Depends(get_db),
) -> Response:
    doc = (
        await db.execute(
            select(Document).where(Document.id == document_id, Document.tenant_id == ctx.tenant_id)
        )
    ).scalar_one_or_none()
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    storage_key = doc.storage_key

    # Remove from DB (cascades to processing_runs, agent_runs, extracted_fields)
    await db.delete(doc)
    await db.commit()

    # Remove stored file
    try:
        storage = get_storage()
        await storage.delete_file(storage_key=storage_key)
    except Exception:
        pass  # File already gone or storage error — non-fatal

    # Remove from vector index
    try:
        rag = RAGService(tenant_id=str(ctx.tenant_id))
        rag.store.remove_document(document_id=str(document_id))
    except Exception:
        pass  # Non-fatal if index doesn't have this document

    return Response(status_code=status.HTTP_204_NO_CONTENT)
