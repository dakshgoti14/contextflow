from __future__ import annotations

from fastapi import APIRouter

from app.api.routes import analytics, auth, documents, health, review, runs, schemas, search

api_router = APIRouter()

api_router.include_router(health.router, tags=["health"])
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(documents.router, prefix="/documents", tags=["documents"])
api_router.include_router(runs.router, tags=["runs"])
api_router.include_router(search.router, prefix="/search", tags=["search"])
api_router.include_router(review.router, prefix="/review", tags=["review"])
api_router.include_router(schemas.router, prefix="/schemas", tags=["schemas"])
api_router.include_router(analytics.router, prefix="/analytics", tags=["analytics"])

