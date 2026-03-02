from __future__ import annotations

import asyncio

import structlog
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.queue.celery_app import celery_app
from app.core.settings import settings
from app.orchestrator.orchestrator import Orchestrator

log = structlog.get_logger(__name__)


def enqueue_document_processing(*, document_id: str, run_id: str, tenant_id: str) -> None:
    celery_app.send_task(
        "app.queue.tasks.process_document",
        kwargs={"document_id": document_id, "run_id": run_id, "tenant_id": tenant_id},
    )


@celery_app.task(name="app.queue.tasks.process_document")
def process_document(*, document_id: str, run_id: str, tenant_id: str) -> None:
    async def _run() -> None:
        # Use NullPool so no connections are inherited from the forked parent process.
        # Each Celery task gets its own fresh engine bound to the current event loop.
        engine = create_async_engine(settings.database_url, poolclass=NullPool)
        SessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
        try:
            orch = Orchestrator()
            async with SessionLocal() as db:
                await orch.run_document(db=db, tenant_id=tenant_id, document_id=document_id, run_id=run_id)
        finally:
            await engine.dispose()

    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    try:
        loop.run_until_complete(_run())
    except Exception:  # noqa: BLE001
        log.exception("task_failed", document_id=document_id, run_id=run_id, tenant_id=tenant_id)
        raise
    finally:
        loop.close()

