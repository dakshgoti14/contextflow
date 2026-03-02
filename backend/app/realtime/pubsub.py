from __future__ import annotations

import redis.asyncio as redis

from app.core.settings import settings


def channel_name(*, tenant_id: str, document_id: str) -> str:
    return f"contextflow:progress:{tenant_id}:{document_id}"


async def publish(channel: str, payload: str) -> None:
    client = redis.from_url(settings.redis_url, decode_responses=True)
    try:
        await client.publish(channel, payload)
    finally:
        await client.aclose()

