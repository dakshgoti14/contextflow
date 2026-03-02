from __future__ import annotations

from datetime import datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import Float, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_auth_context
from app.db.models import AgentRun, AgentStatus, Document, DocumentStatus, ProcessingRun
from app.db.session import get_db

router = APIRouter()


@router.get("/summary")
async def analytics_summary(
    ctx: AuthContext = Depends(get_auth_context),
    db: AsyncSession = Depends(get_db),
) -> dict:
    tid = ctx.tenant_id

    total_docs = (
        await db.execute(select(func.count(Document.id)).where(Document.tenant_id == tid))
    ).scalar_one()

    status_rows = (
        await db.execute(
            select(Document.status, func.count(Document.id))
            .where(Document.tenant_id == tid)
            .group_by(Document.status)
        )
    ).all()
    by_status = {row[0].value: int(row[1]) for row in status_rows}

    type_rows = (
        await db.execute(
            select(Document.doc_type, func.count(Document.id))
            .where(Document.tenant_id == tid, Document.doc_type.isnot(None))
            .group_by(Document.doc_type)
        )
    ).all()
    by_doc_type = {str(row[0]): int(row[1]) for row in type_rows}

    total_runs = (
        await db.execute(
            select(func.count(ProcessingRun.id))
            .join(Document, ProcessingRun.document_id == Document.id)
            .where(Document.tenant_id == tid)
        )
    ).scalar_one()

    latency_row = (
        await db.execute(
            select(
                func.avg(
                    func.extract("epoch", ProcessingRun.finished_at)
                    - func.extract("epoch", ProcessingRun.started_at)
                ) * 1000
            )
            .join(Document, ProcessingRun.document_id == Document.id)
            .where(
                Document.tenant_id == tid,
                ProcessingRun.status == DocumentStatus.completed,
                ProcessingRun.started_at.isnot(None),
                ProcessingRun.finished_at.isnot(None),
            )
        )
    ).scalar_one()
    avg_latency_ms = round(float(latency_row or 0), 1)

    agent_rows = (
        await db.execute(
            select(
                AgentRun.agent_name,
                AgentRun.status,
                func.count(AgentRun.id),
                func.avg(cast(AgentRun.latency_ms, Float)),
                func.sum(AgentRun.cost_usd),
            )
            .join(ProcessingRun, AgentRun.run_id == ProcessingRun.id)
            .join(Document, ProcessingRun.document_id == Document.id)
            .where(Document.tenant_id == tid)
            .group_by(AgentRun.agent_name, AgentRun.status)
        )
    ).all()

    agents: dict[str, dict] = {}
    for row in agent_rows:
        name, status, count, avg_lat, cost = row
        if name not in agents:
            agents[name] = {"success": 0, "failed": 0, "skipped": 0, "avg_latency_ms": None, "cost_usd": 0.0}
        agents[name][status.value] = int(count)
        if status == AgentStatus.success and avg_lat:
            agents[name]["avg_latency_ms"] = round(float(avg_lat), 1)
        if cost:
            agents[name]["cost_usd"] = round(float(cost), 6)

    total_cost = (
        await db.execute(
            select(func.sum(AgentRun.cost_usd))
            .join(ProcessingRun, AgentRun.run_id == ProcessingRun.id)
            .join(Document, ProcessingRun.document_id == Document.id)
            .where(Document.tenant_id == tid, AgentRun.cost_usd.isnot(None))
        )
    ).scalar_one()

    since = datetime.utcnow() - timedelta(days=7)
    daily_rows = (
        await db.execute(
            select(
                func.date_trunc("day", Document.created_at).label("day"),
                func.count(Document.id),
            )
            .where(Document.tenant_id == tid, Document.created_at >= since)
            .group_by("day")
            .order_by("day")
        )
    ).all()
    throughput_7d = [{"date": str(row[0])[:10], "count": int(row[1])} for row in daily_rows]

    return {
        "documents": {
            "total": int(total_docs),
            "by_status": by_status,
            "by_doc_type": by_doc_type,
            "needs_review": by_status.get("needs_review", 0),
        },
        "processing": {
            "total_runs": int(total_runs),
            "avg_latency_ms": avg_latency_ms,
            "throughput_7d": throughput_7d,
        },
        "agents": agents,
        "cost": {
            "total_usd": round(float(total_cost or 0), 6),
        },
    }
