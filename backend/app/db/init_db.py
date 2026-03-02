from __future__ import annotations

import structlog
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.base import Base
from app.db import models  # noqa: F401  # ensure models are imported/registered

log = structlog.get_logger(__name__)


async def init_db(engine: AsyncEngine) -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    log.info("db_initialized")

