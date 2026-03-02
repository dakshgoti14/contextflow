from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_auth_context
from app.db.models import AgentRun, Document, ProcessingRun
from app.db.session import get_db

router = APIRouter()


class AgentRunOut(BaseModel):
    agent_name: str
    status: str
    latency_ms: int | None
    created_at: str
    error: str | None


class ProcessingRunOut(BaseModel):
    id: uuid.UUID
    status: str
    pipeline_version: str
    started_at: str | None
    finished_at: str | None
    agent_runs: list[AgentRunOut]


@router.get("/documents/{document_id}/runs/{run_id}", response_model=ProcessingRunOut)
async def get_run(
    document_id: uuid.UUID,
    run_id: uuid.UUID,
    ctx: AuthContext = Depends(get_auth_context),
    db: AsyncSession = Depends(get_db),
) -> ProcessingRunOut:
    doc = (
        await db.execute(select(Document).where(Document.id == document_id, Document.tenant_id == ctx.tenant_id))
    ).scalar_one()
    run = (await db.execute(select(ProcessingRun).where(ProcessingRun.id == run_id, ProcessingRun.document_id == doc.id))).scalar_one()
    agent_runs = (
        await db.execute(select(AgentRun).where(AgentRun.run_id == run.id).order_by(AgentRun.created_at.asc()))
    ).scalars().all()
    return ProcessingRunOut(
        id=run.id,
        status=run.status.value,
        pipeline_version=run.pipeline_version,
        started_at=run.started_at.isoformat() + "Z" if run.started_at else None,
        finished_at=run.finished_at.isoformat() + "Z" if run.finished_at else None,
        agent_runs=[
            AgentRunOut(
                agent_name=ar.agent_name,
                status=ar.status.value,
                latency_ms=ar.latency_ms,
                created_at=ar.created_at.isoformat() + "Z",
                error=ar.error,
            )
            for ar in agent_runs
        ],
    )

