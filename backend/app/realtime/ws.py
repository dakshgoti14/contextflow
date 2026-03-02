from __future__ import annotations

import asyncio

import redis.asyncio as redis
import structlog
from fastapi import WebSocket, WebSocketDisconnect

from app.core.settings import settings
from app.realtime.pubsub import channel_name

log = structlog.get_logger(__name__)


async def websocket_progress_feed(websocket: WebSocket, *, tenant_id: str, document_id: str) -> None:
    await websocket.accept()

    channel = channel_name(tenant_id=tenant_id, document_id=document_id)
    client = redis.from_url(settings.redis_url, decode_responses=True)
    pubsub = client.pubsub()
    await pubsub.subscribe(channel)

    try:
        while True:
            message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
            if message and message.get("type") == "message":
                await websocket.send_text(message["data"])
            await asyncio.sleep(0.05)
    except WebSocketDisconnect:
        return
    finally:
        try:
            await pubsub.unsubscribe(channel)
            await pubsub.aclose()
        finally:
            await client.aclose()

