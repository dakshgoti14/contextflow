from __future__ import annotations

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext, get_auth_context, require_roles
from app.db.models import Document, ExtractedField, FeedbackEvent, Role
from app.db.session import get_db
from app.utils.ids import new_uuid

router = APIRouter()


class FieldOut(BaseModel):
    id: uuid.UUID
    name: str
    value: str | None
    confidence: float
    status: str
    provenance: dict


class FieldCorrectionRequest(BaseModel):
    field_id: uuid.UUID
    corrected_value: str | None = Field(default=None, max_length=10_000)


@router.get("/documents/{document_id}/fields", response_model=list[FieldOut])
async def get_document_fields(
    document_id: uuid.UUID,
    ctx: AuthContext = Depends(get_auth_context),
    db: AsyncSession = Depends(get_db),
) -> list[FieldOut]:
    doc = (
        await db.execute(select(Document).where(Document.id == document_id, Document.tenant_id == ctx.tenant_id))
    ).scalar_one_or_none()
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    fields = (
        await db.execute(select(ExtractedField).where(ExtractedField.document_id == doc.id).order_by(ExtractedField.name))
    ).scalars().all()
    return [
        FieldOut(id=f.id, name=f.name, value=f.value, confidence=float(f.confidence), status=f.status, provenance=f.provenance)
        for f in fields
    ]


@router.post("/fields/correct", response_model=dict)
async def correct_field(
    body: FieldCorrectionRequest,
    ctx: AuthContext = Depends(require_roles(Role.admin, Role.reviewer)),
    db: AsyncSession = Depends(get_db),
) -> dict:
    field = (await db.execute(select(ExtractedField).where(ExtractedField.id == body.field_id))).scalar_one_or_none()
    if field is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Field not found")

    doc = (await db.execute(select(Document).where(Document.id == field.document_id))).scalar_one()
    if doc.tenant_id != ctx.tenant_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")

    await db.execute(
        update(ExtractedField)
        .where(ExtractedField.id == field.id)
        .values(value=body.corrected_value, status="corrected", updated_at=datetime.utcnow())
    )
    db.add(
        FeedbackEvent(
            id=new_uuid(),
            tenant_id=ctx.tenant_id,
            document_id=doc.id,
            user_id=ctx.user_id,
            event_type="field_correction",
            payload={"field_id": str(field.id), "name": field.name, "corrected_value": body.corrected_value},
            created_at=datetime.utcnow(),
        )
    )
    await db.commit()
    return {"status": "ok"}

