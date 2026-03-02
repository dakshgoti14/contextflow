from __future__ import annotations

import time
import uuid
from datetime import datetime
from typing import Any

import structlog
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from tenacity import retry, stop_after_attempt, wait_exponential

from app.agents.base import Agent
from app.agents.classification import DocumentClassificationAgent
from app.agents.compliance import ComplianceAnalysisAgent
from app.agents.extraction import VisionExtractionAgent
from app.agents.pii import PIIDetectionMaskingAgent
from app.agents.summarization import SummarizationAgent
from app.agents.validation import ValidationAgent
from app.core.metrics import AGENT_RUNS_TOTAL, AGENT_RUN_LATENCY_SECONDS
from app.db.models import AgentRun, AgentStatus, Document, DocumentStatus, ExtractedField, ProcessingRun
from app.orchestrator.context import DocumentContext
from app.rag.service import RAGService
from app.realtime.events import ProgressEvent
from app.realtime.pubsub import channel_name, publish
from app.utils.ids import new_uuid

log = structlog.get_logger(__name__)


class Orchestrator:
    def __init__(self) -> None:
        self.agents: list[Agent] = [
            DocumentClassificationAgent(),
            VisionExtractionAgent(),
            ValidationAgent(),
            PIIDetectionMaskingAgent(),
            ComplianceAnalysisAgent(),
            SummarizationAgent(),
        ]

    async def _emit(
        self,
        *,
        tenant_id: str,
        document_id: str,
        run_id: str,
        step: str,
        status: str,
        message: str | None = None,
        progress: float | None = None,
        meta: dict[str, Any] | None = None,
    ) -> None:
        ev = ProgressEvent(
            tenant_id=tenant_id,
            document_id=document_id,
            run_id=run_id,
            step=step,
            status=status,
            message=message,
            progress=progress,
            timestamp=ProgressEvent.now_iso(),
            meta=meta or {},
        )
        await publish(channel_name(tenant_id=tenant_id, document_id=document_id), ev.to_json())

    @retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=0.5, min=0.5, max=6))
    async def _run_agent(self, agent: Agent, ctx: DocumentContext) -> dict[str, Any]:
        t0 = time.perf_counter()
        result = await agent.run(ctx)
        elapsed = time.perf_counter() - t0
        AGENT_RUN_LATENCY_SECONDS.labels(agent=agent.name).observe(elapsed)
        AGENT_RUNS_TOTAL.labels(agent=agent.name, status=result.status).inc()
        return {"result": result, "elapsed_ms": int(elapsed * 1000)}

    async def run_document(self, *, db: AsyncSession, tenant_id: str, document_id: str, run_id: str) -> None:
        tenant_uuid = uuid.UUID(str(tenant_id))
        document_uuid = uuid.UUID(str(document_id))
        run_uuid = uuid.UUID(str(run_id))

        doc = (
            await db.execute(select(Document).where(Document.id == document_uuid, Document.tenant_id == tenant_uuid))
        ).scalar_one()
        run = (await db.execute(select(ProcessingRun).where(ProcessingRun.id == run_uuid))).scalar_one()

        now = datetime.utcnow()
        await db.execute(update(ProcessingRun).where(ProcessingRun.id == run.id).values(status=DocumentStatus.processing, started_at=now))
        await db.execute(update(Document).where(Document.id == doc.id).values(status=DocumentStatus.processing, updated_at=now))
        await db.commit()

        ctx = DocumentContext(
            tenant_id=str(tenant_uuid),
            document_id=str(document_uuid),
            run_id=str(run_uuid),
            filename=doc.filename,
            content_type=doc.content_type,
            storage_key=doc.storage_key,
            meta={},
        )

        await self._emit(tenant_id=str(tenant_uuid), document_id=str(document_uuid), run_id=str(run_uuid), step="pipeline", status="started", progress=0.0)

        try:
            for idx, agent in enumerate(self.agents):
                step_progress = (idx / max(1, len(self.agents))) * 0.95
                await self._emit(
                    tenant_id=str(tenant_uuid),
                    document_id=str(document_uuid),
                    run_id=str(run_uuid),
                    step=agent.name,
                    status="started",
                    progress=step_progress,
                )

                try:
                    out = await self._run_agent(agent, ctx)
                    result = out["result"]
                    elapsed_ms = out["elapsed_ms"]

                    ctx.meta = ctx.meta or {}
                    ctx.meta[agent.name] = result.output

                    db.add(
                        AgentRun(
                            id=new_uuid(),
                            run_id=run.id,
                            agent_name=agent.name,
                            status=AgentStatus.success,
                            latency_ms=elapsed_ms,
                            cost_usd=result.cost_usd,
                            input_metadata={"doc_type": ctx.doc_type, "content_type": ctx.content_type},
                            output_metadata=result.output,
                            created_at=datetime.utcnow(),
                        )
                    )

                    # Persist special outputs
                    if agent.name == "document_classification":
                        await db.execute(
                            update(Document)
                            .where(Document.id == doc.id)
                            .values(doc_type=ctx.doc_type, sensitivity=ctx.sensitivity, updated_at=datetime.utcnow())
                        )
                    if agent.name == "vision_extraction":
                        fields = (result.output.get("fields") or [])
                        ctx.meta["fields"] = fields
                        for f in fields:
                            db.add(
                                ExtractedField(
                                    id=new_uuid(),
                                    document_id=doc.id,
                                    name=str(f.get("name") or "unknown"),
                                    value=(None if f.get("value") is None else str(f.get("value"))),
                                    confidence=float(f.get("confidence") or 0.0),
                                    status="extracted",
                                    provenance=dict(f.get("provenance") or {}),
                                    created_at=datetime.utcnow(),
                                    updated_at=datetime.utcnow(),
                                )
                            )

                    if agent.name == "validation":
                        needs_review = bool(result.output.get("needs_review"))
                        if needs_review:
                            await db.execute(
                                update(Document)
                                .where(Document.id == doc.id)
                                .values(status=DocumentStatus.needs_review, updated_at=datetime.utcnow())
                            )

                    await db.commit()

                    await self._emit(
                        tenant_id=str(tenant_uuid),
                        document_id=str(document_uuid),
                        run_id=str(run_uuid),
                        step=agent.name,
                        status="completed",
                        progress=min(0.95, step_progress + 0.95 / len(self.agents)),
                        meta={"latency_ms": elapsed_ms},
                    )
                except Exception as e:  # noqa: BLE001
                    db.add(
                        AgentRun(
                            id=new_uuid(),
                            run_id=run.id,
                            agent_name=agent.name,
                            status=AgentStatus.failed,
                            latency_ms=None,
                            cost_usd=None,
                            input_metadata={"doc_type": ctx.doc_type, "content_type": ctx.content_type},
                            output_metadata={},
                            error=str(e),
                            created_at=datetime.utcnow(),
                        )
                    )
                    await db.execute(update(Document).where(Document.id == doc.id).values(status=DocumentStatus.failed, updated_at=datetime.utcnow()))
                    await db.execute(update(ProcessingRun).where(ProcessingRun.id == run.id).values(status=DocumentStatus.failed, error=str(e), finished_at=datetime.utcnow()))
                    await db.commit()

                    await self._emit(
                        tenant_id=str(tenant_uuid),
                        document_id=str(document_uuid),
                        run_id=str(run_uuid),
                        step=agent.name,
                        status="failed",
                        message=str(e),
                        progress=step_progress,
                    )
                    raise

            # Final status: completed unless flagged for review
            latest_doc = (
                await db.execute(select(Document).where(Document.id == doc.id))
            ).scalar_one()
            final_status = latest_doc.status
            if final_status not in {DocumentStatus.needs_review, DocumentStatus.failed}:
                final_status = DocumentStatus.completed
                await db.execute(update(Document).where(Document.id == doc.id).values(status=final_status, updated_at=datetime.utcnow()))

            # RAG indexing (post-processing). Index masked extracted text + key fields.
            await self._emit(
                tenant_id=str(tenant_uuid),
                document_id=str(document_uuid),
                run_id=str(run_uuid),
                step="rag_index",
                status="started",
                progress=0.97,
            )
            text_blob = (ctx.extracted_text or "").strip()
            if text_blob:
                rag = RAGService(tenant_id=str(tenant_uuid))
                rag.index_text(document_id=str(document_uuid), doc_type=ctx.doc_type, text=text_blob)

            await self._emit(
                tenant_id=str(tenant_uuid),
                document_id=str(document_uuid),
                run_id=str(run_uuid),
                step="rag_index",
                status="completed",
                progress=0.99,
            )

            await db.execute(
                update(ProcessingRun).where(ProcessingRun.id == run.id).values(status=final_status, finished_at=datetime.utcnow())
            )
            await db.commit()

            await self._emit(tenant_id=str(tenant_uuid), document_id=str(document_uuid), run_id=str(run_uuid), step="pipeline", status="completed", progress=1.0, meta={"final_status": final_status.value})
        except Exception:
            log.exception("pipeline_failed", tenant_id=tenant_id, document_id=document_id, run_id=run_id)
            raise

