from __future__ import annotations

import time
from pathlib import Path

import structlog
from fastapi import FastAPI, Request, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from starlette.responses import Response

from app.api.router import api_router
from app.core.logging import configure_logging
from app.core.metrics import HTTP_REQUEST_LATENCY_SECONDS, HTTP_REQUESTS_TOTAL
from app.core.settings import settings
from app.db.init_db import init_db
from app.db.session import engine
from app.realtime.ws import websocket_progress_feed

log = structlog.get_logger(__name__)


def create_app() -> FastAPI:
    configure_logging(settings.env)

    app = FastAPI(title="ContextFlow API", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def metrics_middleware(request: Request, call_next):
        start = time.perf_counter()
        response = await call_next(request)
        elapsed = time.perf_counter() - start

        path = request.url.path
        method = request.method
        status_code = str(response.status_code)

        HTTP_REQUESTS_TOTAL.labels(method=method, path=path, status=status_code).inc()
        HTTP_REQUEST_LATENCY_SECONDS.labels(method=method, path=path).observe(elapsed)
        return response

    @app.get("/")
    async def root() -> RedirectResponse:
        return RedirectResponse(url="/docs")

    @app.get("/metrics")
    async def metrics() -> Response:
        return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

    @app.websocket("/ws/progress/{tenant_id}/{document_id}")
    async def ws_progress(websocket: WebSocket, tenant_id: str, document_id: str):
        # Auth will be added (token param or cookie) once frontend login is wired.
        await websocket_progress_feed(websocket, tenant_id=tenant_id, document_id=document_id)

    app.include_router(api_router, prefix="/api")

    @app.on_event("startup")
    async def _startup() -> None:
        Path(settings.storage_local_root).mkdir(parents=True, exist_ok=True)
        Path(settings.vector_store_root).mkdir(parents=True, exist_ok=True)
        if settings.env in {"local", "dev"}:
            await init_db(engine)
        log.info("startup_complete", env=settings.env)

    return app


app = create_app()

