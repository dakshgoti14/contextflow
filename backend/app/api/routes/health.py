from __future__ import annotations

import time

import redis.asyncio as aioredis
from fastapi import APIRouter
from sqlalchemy import text

from app.core.settings import settings
from app.db.session import engine

router = APIRouter()


@router.get("/healthz")
async def healthz() -> dict:
    checks: dict[str, dict] = {}

    # --- Database ---
    t0 = time.perf_counter()
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        checks["database"] = {"status": "ok", "latency_ms": round((time.perf_counter() - t0) * 1000, 1)}
    except Exception as e:  # noqa: BLE001
        checks["database"] = {"status": "error", "detail": str(e)[:200]}

    # --- Redis ---
    t0 = time.perf_counter()
    try:
        client = aioredis.from_url(settings.redis_url, socket_connect_timeout=2)
        await client.ping()
        await client.aclose()
        checks["redis"] = {"status": "ok", "latency_ms": round((time.perf_counter() - t0) * 1000, 1)}
    except Exception as e:  # noqa: BLE001
        checks["redis"] = {"status": "error", "detail": str(e)[:200]}

    overall = "ok" if all(v["status"] == "ok" for v in checks.values()) else "degraded"
    return {"status": overall, "checks": checks}
